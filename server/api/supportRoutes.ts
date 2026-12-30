import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import {
  isAdminAuthUser,
  isWorkspaceStoreUser,
  requireAuthOrDemo,
} from '../security/authMiddleware';
import { getAdminUserProfile } from '../security/adminAuth';
import {
  ensureDemoDatasetLoaded,
  getEffectiveDemoUserProfile,
  persistDemoStore,
} from '../demo/demoSeedEngine';
import { verifyDemoSessionToken } from '../demo/demoSession';
import { createHashChainedEvent } from '../trust/auditChain';
import { runMultilingualSupportAgent } from '../support/supportAgentEngine';
import type {
  SupportCase,
  SupportCategoryId,
  SupportFeedback,
  UserProfile,
} from '../../src/types/domain';
import { MASCOT_RATING_META } from '../../src/types/domain';

const SUPPORT_DATA_DIR = path.resolve(process.cwd(), 'data', 'support');

function ensureSupportDataDir(): void {
  if (!fs.existsSync(SUPPORT_DATA_DIR)) {
    fs.mkdirSync(SUPPORT_DATA_DIR, { recursive: true });
  }
}

function readLocalJson<T>(filename: string, fallback: T): T {
  ensureSupportDataDir();
  const full = path.join(SUPPORT_DATA_DIR, filename);
  if (!fs.existsSync(full)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson(filename: string, data: unknown): void {
  ensureSupportDataDir();
  const full = path.join(SUPPORT_DATA_DIR, filename);
  fs.writeFileSync(full, JSON.stringify(data, null, 2), 'utf8');
}

function generateCaseNumber(): string {
  const year = new Date().getFullYear();
  const code = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
  return `CASE-${year}-${code}`;
}

const SupportChatSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message.').max(1500),
  selectedCategory: z
    .enum([
      'account_access',
      'properties_inspections',
      'photos_comparisons',
      'trust_disputes_reports',
      'rent_payments_gateway',
      'deposits_annexures',
      'insurance_fnol',
      'unmatched',
    ])
    .optional(),
  history: z
    .array(
      z.object({
        sender: z.enum(['user', 'agent']),
        text: z.string().max(1500),
      }),
    )
    .max(12)
    .optional(),
  userContext: z
    .object({
      name: z.string().max(120).optional(),
      role: z.string().max(40).optional(),
      isDemo: z.boolean().optional(),
      activePage: z.string().max(64).optional(),
      preferredLanguage: z.string().max(48).optional(),
    })
    .optional(),
});

const UpdateProfileSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(120),
  organization: z.string().trim().max(160).optional(),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((v) => v.length === 0 || /^[+\d\s\-()]{7,32}$/.test(v), {
      message: 'Enter a valid phone number (7–32 digits/symbols).',
    })
    .optional(),
  city: z.string().trim().max(100).optional(),
  country: z.string().trim().max(80).optional(),
  timezone: z.string().trim().max(64).optional(),
  preferredLanguage: z.string().trim().max(48).optional(),
  supportChannelPreference: z.enum(['email', 'phone', 'both']).optional(),
});

const CreateSupportCaseSchema = z.object({
  userName: z.string().trim().min(1, 'Name is required.').max(120),
  userEmail: z.string().trim().email('Valid email address is required.').max(254),
  contactNumber: z
    .string()
    .trim()
    .max(32)
    .refine((v) => v.length === 0 || /^[+\d\s\-()]{7,32}$/.test(v), {
      message: 'Enter a valid contact number.',
    }),
  preferredChannel: z.enum(['email', 'phone', 'both']),
  category: z.enum([
    'account_access',
    'properties_inspections',
    'photos_comparisons',
    'trust_disputes_reports',
    'rent_payments_gateway',
    'deposits_annexures',
    'insurance_fnol',
    'unmatched',
  ]),
  detectedLanguage: z.string().trim().min(2).max(48).default('English'),
  subject: z.string().trim().min(2, 'Subject is required.').max(180),
  description: z.string().trim().min(5, 'Please describe your issue (min 5 characters).').max(2000),
  aiSummary: z.string().trim().max(600).optional(),
});

const CreateSupportFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  improvementNote: z.string().trim().max(1200).default(''),
  category: z
    .enum([
      'account_access',
      'properties_inspections',
      'photos_comparisons',
      'trust_disputes_reports',
      'rent_payments_gateway',
      'deposits_annexures',
      'insurance_fnol',
      'unmatched',
    ])
    .optional(),
  caseNumber: z.string().trim().max(40).optional(),
  userName: z.string().trim().max(120).optional(),
  userEmail: z.string().trim().max(254).optional(),
});

export function registerSupportRoutes(router: express.Router): void {
  // ------------------------------------------------------------------
  // MULTILINGUAL AGENTIC AI CUSTOMER SUPPORT CHAT
  // Works on both authenticated workspace pages and the landing page
  // ------------------------------------------------------------------
  router.post('/v1/support/chat', async (req, res) => {
    const parsed = SupportChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid support chat payload.',
      });
      return;
    }

    try {
      const reply = await runMultilingualSupportAgent(parsed.data);
      res.json(reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Support agent could not respond right now.';
      res.status(502).json({
        error: msg,
        requiresHumanEscalation: true,
      });
    }
  });

  // ------------------------------------------------------------------
  // USER PROFILE GET & UPDATE (DEMO STORE; PRODUCTION USES FIRESTORE)
  // ------------------------------------------------------------------
  router.get('/v1/profile', requireAuthOrDemo, async (req, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const isAdmin = isAdminAuthUser(req.authUser);
      const profile = isAdmin
        ? getAdminUserProfile(state.profileOverrides?.[req.authUser.uid])
        : getEffectiveDemoUserProfile(state, req.authUser.uid);
      if (!profile) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }
      res.json({
        profile,
        supportCases: isAdmin
          ? state.supportCases || []
          : (state.supportCases || []).filter((c) => c.userId === req.authUser!.uid),
        supportFeedback: isAdmin
          ? state.supportFeedback || []
          : (state.supportFeedback || []).filter((f) => f.userId === req.authUser!.uid),
      });
      return;
    }
    res.json({
      profile: {
        uid: req.authUser.uid,
        email: req.authUser.email,
        displayName: req.authUser.name,
        role: req.authUser.role || 'landlord',
      } as UserProfile,
      supportCases: readLocalJson<SupportCase[]>('guest_cases.json', []).filter(
        (c) => c.userId === req.authUser!.uid,
      ),
      supportFeedback: readLocalJson<SupportFeedback[]>('guest_feedback.json', []).filter(
        (f) => f.userId === req.authUser!.uid,
      ),
    });
  });

  router.put('/v1/profile', requireAuthOrDemo, async (req, res) => {
    const parsed = UpdateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid profile update payload.',
      });
      return;
    }
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(400).json({
        error: 'Production profile updates are saved directly to Firestore.',
      });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const now = new Date().toISOString();
    state.profileOverrides = state.profileOverrides || {};
    const existing = state.profileOverrides[req.authUser!.uid] || {};
    state.profileOverrides[req.authUser!.uid] = {
      ...existing,
      displayName: parsed.data.displayName,
      organization: parsed.data.organization ?? existing.organization,
      phone: parsed.data.phone ?? existing.phone,
      city: parsed.data.city ?? existing.city,
      country: parsed.data.country ?? existing.country,
      timezone: parsed.data.timezone ?? existing.timezone,
      preferredLanguage: parsed.data.preferredLanguage ?? existing.preferredLanguage,
      supportChannelPreference:
        parsed.data.supportChannelPreference ?? existing.supportChannelPreference,
      updatedAt: now,
    };

    const updatedProfile = isAdminAuthUser(req.authUser)
      ? getAdminUserProfile(state.profileOverrides[req.authUser!.uid])
      : getEffectiveDemoUserProfile(state, req.authUser!.uid);
    persistDemoStore(state);
    res.json({ profile: updatedProfile });
  });

  // ------------------------------------------------------------------
  // SUPPORT ESCALATION CASES (CASE ID + TIMESTAMP + CONTACT DETAILS)
  // ------------------------------------------------------------------
  router.get('/v1/support/cases', requireAuthOrDemo, async (req, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const cases = isAdminAuthUser(req.authUser)
        ? state.supportCases || []
        : (state.supportCases || []).filter((c) => c.userId === req.authUser!.uid);
      res.json({ cases });
      return;
    }
    const localCases = readLocalJson<SupportCase[]>('guest_cases.json', []).filter(
      (c) => c.userId === req.authUser!.uid,
    );
    res.json({ cases: localCases });
  });

  router.post('/v1/support/cases', async (req, res) => {
    const parsed = CreateSupportCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your contact details and issue summary.',
      });
      return;
    }

    const { preferredChannel, contactNumber } = parsed.data;
    if ((preferredChannel === 'phone' || preferredChannel === 'both') && contactNumber.trim().length < 7) {
      res.status(400).json({
        error: 'Please enter a valid contact phone number when selecting Phone or Both channels.',
      });
      return;
    }

    // Check if request carries a valid demo token
    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const demoAcct = rawToken.startsWith('demo.') ? verifyDemoSessionToken(rawToken) : null;

    const now = new Date().toISOString();
    const caseId = `case_${crypto.randomBytes(6).toString('hex')}`;
    const caseNumber = generateCaseNumber();

    if (demoAcct) {
      const state = await ensureDemoDatasetLoaded();
      const effectiveProfile = getEffectiveDemoUserProfile(state, demoAcct.uid);
      const newCase: SupportCase = {
        id: caseId,
        caseNumber,
        userId: demoAcct.uid,
        userName: parsed.data.userName || effectiveProfile?.displayName || demoAcct.name,
        userEmail: parsed.data.userEmail || effectiveProfile?.email || demoAcct.email,
        contactNumber: parsed.data.contactNumber || effectiveProfile?.phone || '',
        preferredChannel: parsed.data.preferredChannel,
        category: parsed.data.category as SupportCategoryId,
        detectedLanguage: parsed.data.detectedLanguage,
        subject: parsed.data.subject,
        description: parsed.data.description,
        aiSummary: parsed.data.aiSummary,
        status: 'open',
        createdAt: now,
        updatedAt: now,
        isDemo: true,
      };
      state.supportCases = [newCase, ...(state.supportCases || [])];

      // Log into hash-chained audit trail on the user's primary authorized property
      const primaryProp = state.properties.find((p) => p.participantIds.includes(demoAcct.uid));
      if (primaryProp) {
        createHashChainedEvent(state.auditLogs, {
          propertyId: primaryProp.id,
          ownerId: primaryProp.ownerId,
          actorUid: demoAcct.uid,
          actorName: demoAcct.name,
          actorRole: demoAcct.role,
          participantIds: primaryProp.participantIds,
          action: 'SUPPORT_CASE_REGISTERED',
          entityType: 'support_case',
          entityId: newCase.caseNumber,
          summary: `Registered support escalation ${newCase.caseNumber} (${newCase.category}) via ${newCase.preferredChannel}.`,
          serverTimestamp: now,
        });
      }

      persistDemoStore(state);
      res.status(201).json(newCase);
      return;
    }

    // Guest / Landing-page escalation fallback (isolated from demo & production user records)
    const guestCase: SupportCase = {
      id: caseId,
      caseNumber,
      userId: 'guest_visitor',
      userName: parsed.data.userName,
      userEmail: parsed.data.userEmail,
      contactNumber: parsed.data.contactNumber,
      preferredChannel: parsed.data.preferredChannel,
      category: parsed.data.category as SupportCategoryId,
      detectedLanguage: parsed.data.detectedLanguage,
      subject: parsed.data.subject,
      description: parsed.data.description,
      aiSummary: parsed.data.aiSummary,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      isDemo: false,
    };
    const existingCases = readLocalJson<SupportCase[]>('guest_cases.json', []);
    writeLocalJson('guest_cases.json', [guestCase, ...existingCases].slice(0, 200));
    res.status(201).json(guestCase);
  });

  // ------------------------------------------------------------------
  // 5-STAR SUPPORT AGENT FEEDBACK (WITH 5 DISTINCT MASCOT EXPRESSIONS)
  // ------------------------------------------------------------------
  router.get('/v1/support/feedback', requireAuthOrDemo, async (req, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.authUser.isDemo) {
      const state = await ensureDemoDatasetLoaded();
      const ownFeedback = (state.supportFeedback || []).filter((f) => f.userId === req.authUser!.uid);
      res.json({ feedback: ownFeedback });
      return;
    }
    const localFeedback = readLocalJson<SupportFeedback[]>('guest_feedback.json', []).filter(
      (f) => f.userId === req.authUser!.uid,
    );
    res.json({ feedback: localFeedback });
  });

  router.post('/v1/support/feedback', async (req, res) => {
    const parsed = CreateSupportFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please select a rating between 1 and 5 stars.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const demoAcct = rawToken.startsWith('demo.') ? verifyDemoSessionToken(rawToken) : null;

    const rating = parsed.data.rating as 1 | 2 | 3 | 4 | 5;
    const moodMeta = MASCOT_RATING_META[rating];
    const now = new Date().toISOString();
    const feedbackId = `sfb_${crypto.randomBytes(6).toString('hex')}`;

    if (demoAcct) {
      const state = await ensureDemoDatasetLoaded();
      const effectiveProfile = getEffectiveDemoUserProfile(state, demoAcct.uid);
      const record: SupportFeedback = {
        id: feedbackId,
        userId: demoAcct.uid,
        userName: effectiveProfile?.displayName || demoAcct.name,
        userEmail: effectiveProfile?.email || demoAcct.email,
        rating,
        moodLabel: moodMeta.label,
        improvementNote: parsed.data.improvementNote,
        category: parsed.data.category,
        caseNumber: parsed.data.caseNumber,
        createdAt: now,
        isDemo: true,
      };
      state.supportFeedback = [record, ...(state.supportFeedback || [])];
      persistDemoStore(state);
      res.status(201).json(record);
      return;
    }

    const guestRecord: SupportFeedback = {
      id: feedbackId,
      userId: 'guest_visitor',
      userName: parsed.data.userName || 'ProofSnap Visitor',
      userEmail: parsed.data.userEmail || 'guest@proofsnap.local',
      rating,
      moodLabel: moodMeta.label,
      improvementNote: parsed.data.improvementNote,
      category: parsed.data.category,
      caseNumber: parsed.data.caseNumber,
      createdAt: now,
      isDemo: false,
    };
    const existing = readLocalJson<SupportFeedback[]>('guest_feedback.json', []);
    writeLocalJson('guest_feedback.json', [guestRecord, ...existing].slice(0, 200));
    res.status(201).json(guestRecord);
  });
}
