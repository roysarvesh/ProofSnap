import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signOutUser, testFirestoreConnection } from './services/firebase';
import {
  acceptTenantPropertyInvite,
  createDemoWorkspaceForUser,
  createInspectionRecord,
  createInsuranceClaimFirestore,
  createPropertyRecord,
  createRentTransactionFirestore,
  createRoomRecord,
  createSecurityDepositFirestore,
  createSupportCaseFirestore,
  createSupportFeedbackFirestore,
  finalizeAndSealInspection,
  getOrCreateUserProfile,
  inviteTenantToProperty,
  loadWorkspaceData,
  persistOrchestrationResults,
  postInspectionComment,
  raiseFindingDispute,
  resolveDisputeRecord,
  saveGeneratedReportMetadata,
  saveInspectionImageRecord,
  signInspectionRecord,
  updateFindingReviewStatus,
  updateInsuranceClaimFirestore,
  updateRentTransactionFirestore,
  updateSecurityDepositFirestore,
  updateSupportCaseAdminFirestore,
  updateUserProfile,
  upsertPayoutAccountFirestore,
  verifyPropertyFirestore,
  type WorkspaceData,
} from './services/firestoreService';
import {
  addDemoDepositDeduction,
  acknowledgeDemoDepositRefund,
  attemptDeleteEvidencePhoto,
  createAnnexureLink,
  createDemoDepositDemand,
  createDemoRentTransaction,
  createDemoSession,
  createInsuranceClaim,
  fetchAdminWorkspace,
  fetchAuditChainVerification,
  fetchDemoAccounts,
  fetchDemoWorkspace,
  fetchServerHealth,
  generateDemoDisputePdf,
  generateInspectionPdf,
  payDemoRentTransaction,
  postDemoComment,
  raiseDemoDispute,
  recordDemoDepositPayment,
  recordDemoDepositRefund,
  recordInsuranceClaimDecision,
  replaceEvidencePhoto,
  requestDemoDisputeManualReview,
  resetDemoWorkspace,
  resolveDemoDispute,
  reverifyInsuranceClaim,
  reviewDemoDepositDeduction,
  reviewDemoFinding,
  revokeAnnexureLink,
  runSixSeatAnalysis,
  saveDemoPayoutAccount,
  sealEvidenceManifest,
  setInMemoryAdminToken,
  setInMemoryDemoToken,
  toggleAdminDemoMode,
  updateAdminSupportCaseStatusApi,
  updateDemoUserProfile,
  uploadClaimFnolPhoto,
  uploadInspectionPhoto,
  verifyDemoDepositPayment,
  verifyDemoRentTransaction,
  verifyPropertyAsAdminApi,
  verifyStripeCheckoutSessionApi,
  type AdminSessionResponse,
  type ServerHealthStatus,
} from './services/apiClient';
import {
  computeDepositSummary,
  type AuditChainVerification,
  type DemoAccountInfo,
  type DepositDeductionItem,
  type Inspection,
  type InspectionType,
  type Property,
  type PropertyType,
  type RoomType,
  type SecurityDepositLedger,
  type SupportedCurrency,
  type UserProfile,
  type UserRole,
  type VisualFinding,
} from './types/domain';
import { AuthScreen } from './components/AuthScreen';
import { ProofSnapLogo } from './components/brand/ProofSnapLogo';
import { ImageTrustAnalyzerPage } from './components/ImageTrustAnalyzerPanel';
import { AppShell, type NavSection, type WorkspaceMode } from './layouts/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { InspectionWorkspacePage } from './pages/InspectionWorkspacePage';
import { EvidenceTimelinePage } from './pages/EvidenceTimelinePage';
import { DepositsPage } from './pages/DepositsPage';
import { RentPayoutsPage } from './pages/RentPayoutsPage';
import { AgenticCfoPage } from './pages/AgenticCfoPage';
import { InsuranceClaimsPage } from './pages/InsuranceClaimsPage';
import { AnnexureApiPage } from './pages/AnnexureApiPage';
import { AnnexurePortalPage } from './pages/AnnexurePortalPage';
import { UserProfilePage } from './pages/UserProfilePage';
import { SwarmCommandPage } from './pages/SwarmCommandPage';
import { AdminControlPanelPage } from './pages/AdminControlPanelPage';
import { SupportMascotWidget } from './components/support/SupportMascotWidget';
import {
  ComparisonsPage,
  ReportsPage,
  SettingsPage,
  TeamPage,
} from './pages/SecondaryPages';

const EMPTY_WORKSPACE: WorkspaceData = {
  users: [],
  properties: [],
  rooms: [],
  inspections: [],
  images: [],
  findings: [],
  evidenceRecords: [],
  agentRuns: [],
  agentEvents: [],
  comments: [],
  disputes: [],
  reports: [],
  deposits: [],
  annexureLinks: [],
  insuranceClaims: [],
  payoutAccounts: [],
  rentTransactions: [],
  supportCases: [],
  supportFeedback: [],
  auditLogs: [],
  invitedProperties: [],
};

function deriveDepositStatusClient(deposit: SecurityDepositLedger): SecurityDepositLedger['status'] {
  const summary = computeDepositSummary(deposit);
  if (deposit.paidAmount <= 0) return 'demand_issued';
  if (deposit.returnedAmount > 0) {
    if (deposit.returnedAmount >= deposit.paidAmount && summary.acceptedDeductions === 0) {
      return 'returned';
    }
    return deposit.returnedAmount >= Math.max(0, deposit.paidAmount - summary.acceptedDeductions)
      ? 'partially_returned'
      : 'settlement_pending';
  }
  if (!deposit.paymentVerifiedByLandlord && deposit.paidAmount > 0) {
    return 'payment_submitted';
  }
  if (deposit.deductions.some((d) => d.category !== 'normal_wear_excluded' && d.status !== 'waived')) {
    return 'settlement_pending';
  }
  return 'held';
}

export function App() {
  const [annexureToken, setAnnexureToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const tok = new URLSearchParams(window.location.search).get('annexure');
    return tok && tok.trim().length > 0 ? tok.trim() : null;
  });
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [preferredRole, setPreferredRole] = useState<UserRole>('landlord');
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Isolated Demo Mode & Master Admin ID/Password session state (in-memory tokens only)
  const [demoModeEnabled, setDemoModeEnabled] = useState(true);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);
  const [demoAccount, setDemoAccount] = useState<DemoAccountInfo | null>(null);
  const [adminSession, setAdminSession] = useState(false);
  const [auditVerification, setAuditVerification] = useState<AuditChainVerification | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const [loadingData, setLoadingData] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [health, setHealth] = useState<ServerHealthStatus | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('rentals');
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);
  const [showCreatePropertyModal, setShowCreatePropertyModal] = useState(false);
  const [supportOpenSignal, setSupportOpenSignal] = useState(0);
  const [stripeNotice, setStripeNotice] = useState<{
    tone: 'emerald' | 'amber';
    text: string;
  } | null>(null);

  const isDemoSession = Boolean(demoAccount);
  const isAdminSession = adminSession;
  const usesServerWorkspace = isDemoSession || isAdminSession;
  const isAdmin = profile?.role === 'admin' || isAdminSession;

  // Startup Firestore connection check, server health, and demo account directory
  useEffect(() => {
    testFirestoreConnection();
    fetchServerHealth()
      .then((h) => {
        setHealth(h);
        setDemoModeEnabled(h.demoModeEnabled);
      })
      .catch(() => {});
    fetchDemoAccounts()
      .then((res) => {
        setDemoModeEnabled(res.demoModeEnabled);
        setDemoAccounts(res.accounts);
      })
      .catch(() => {});
  }, []);

  const refreshDemoWorkspace = useCallback(async () => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const data = await fetchDemoWorkspace();
      setWorkspace(data);
      if (data.profile) {
        setProfile(data.profile);
      }
      setAuditVerification(data.auditVerification);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load demo workspace.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshAdminWorkspace = useCallback(async () => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const data = await fetchAdminWorkspace();
      setWorkspace(data);
      if (data.profile) {
        setProfile(data.profile);
      }
      setAuditVerification(data.auditVerification);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Unable to load Master Admin workspace.',
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshServerWorkspace = useCallback(async () => {
    if (adminSession) {
      await refreshAdminWorkspace();
    } else {
      await refreshDemoWorkspace();
    }
  }, [adminSession, refreshAdminWorkspace, refreshDemoWorkspace]);

  const refreshWorkspace = useCallback(
    async (user: User, isAdminUser?: boolean) => {
      setLoadingData(true);
      setGlobalError(null);
      try {
        const effectiveAdmin = isAdminUser ?? profile?.role === 'admin';
        const data = await loadWorkspaceData(user.uid, user.email || '', effectiveAdmin);
        setWorkspace(data);
        fetchAuditChainVerification()
          .then((v) => setAuditVerification(v.verification))
          .catch(() => {});
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
      } finally {
        setLoadingData(false);
      }
    },
    [profile?.role],
  );

  const handleDemoLogin = useCallback(
    async (uid: string) => {
      setGlobalError(null);
      setInMemoryAdminToken(null);
      setAdminSession(false);
      const session = await createDemoSession(uid);
      setDemoAccount(session.account);
      setProfile({
        uid: session.account.uid,
        email: session.account.email,
        displayName: session.account.name,
        role: session.account.role,
        organization: session.account.organization || 'ProofSnap Demo Sandbox',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSelectedPropertyId(null);
      setSelectedInspectionId(null);
      setActiveNav('overview');
      await refreshDemoWorkspace();
    },
    [refreshDemoWorkspace],
  );

  const handleAdminLogin = useCallback(
    async (session: AdminSessionResponse) => {
      setGlobalError(null);
      setInMemoryDemoToken(null);
      setDemoAccount(null);
      setInMemoryAdminToken(session.token);
      setAdminSession(true);
      setProfile(session.profile);
      setSelectedPropertyId(null);
      setSelectedInspectionId(null);
      setActiveNav('admin_panel');
      await refreshAdminWorkspace();
    },
    [refreshAdminWorkspace],
  );

  const handleExitDemoOrSignOut = async () => {
    if (isDemoSession || isAdminSession) {
      setInMemoryAdminToken(null);
      setInMemoryDemoToken(null);
      setAdminSession(false);
      setDemoAccount(null);
      setProfile(null);
      setWorkspace(EMPTY_WORKSPACE);
      setAuditVerification(null);
      setSelectedPropertyId(null);
      setSelectedInspectionId(null);
      setActiveNav('overview');
      return;
    }
    await signOutUser();
  };

  // Enforce strict Admin-Only guard on Admin Control Panel & Agent Swarm views
  useEffect(() => {
    if (!isAdmin && (activeNav === 'swarm' || activeNav === 'admin_panel')) {
      setActiveNav('overview');
    }
  }, [isAdmin, activeNav]);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        // Exit any demo or ID/pass admin session cleanly when signing into a Firebase account
        setInMemoryAdminToken(null);
        setAdminSession(false);
        setInMemoryDemoToken(null);
        setDemoAccount(null);
        if (!user.emailVerified) {
          setProfile(null);
          setAuthReady(true);
          return;
        }
        try {
          const userProf = await getOrCreateUserProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'User',
            preferredRole,
          });
          setProfile(userProf);
          const isFounderAdmin = userProf.role === 'admin';
          if (isFounderAdmin) {
            setActiveNav('admin_panel');
          }
          await refreshWorkspace(user, isFounderAdmin);
        } catch (err) {
          setGlobalError(err instanceof Error ? err.message : 'Account initialization failed.');
        }
      } else if (!demoAccount && !adminSession) {
        setProfile(null);
        setWorkspace(EMPTY_WORKSPACE);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [preferredRole, refreshWorkspace, demoAccount, adminSession]);

  // Verify Stripe Checkout return URL once user or demo session is active
  useEffect(() => {
    if (typeof window === 'undefined' || !profile) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    const cancelled = params.get('stripe_cancelled');
    if (!sessionId && !cancelled) return;

    const cleanUrl = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('stripe_session_id');
      url.searchParams.delete('stripe_cancelled');
      url.searchParams.delete('target_type');
      url.searchParams.delete('target_id');
      window.history.replaceState({}, '', url.toString());
    };

    if (cancelled) {
      cleanUrl();
      setStripeNotice({
        tone: 'amber',
        text: 'Stripe Checkout was cancelled before payment capture. No charges were made.',
      });
      return;
    }

    if (!sessionId) return;
    let active = true;
    verifyStripeCheckoutSessionApi(sessionId)
      .then(async (res) => {
        if (!active) return;
        cleanUrl();
        if (!res.paid) {
          setStripeNotice({
            tone: 'amber',
            text: `Stripe session ${res.sessionId} is currently ${res.paymentStatus}.`,
          });
          return;
        }
        if (usesServerWorkspace) {
          await refreshServerWorkspace();
        } else if (firebaseUser) {
          if (res.targetType === 'rent') {
            await updateRentTransactionFirestore(res.targetId, {
              amountPaid: res.amount,
              paymentMethod: 'stripe',
              utrReference: res.paymentIntentId || res.sessionId,
              gatewaySessionId: res.sessionId,
              receiptHash: res.receiptHash,
              paidAt: res.settledAt,
              status: 'verified',
              verifiedByUid: 'stripe-global-checkout',
              verifiedByName: 'Stripe Global Checkout',
              verifiedAt: res.settledAt,
            });
          } else {
            const existingDep = workspace.deposits.find((d) => d.id === res.targetId);
            if (existingDep) {
              const updatedDep: SecurityDepositLedger = {
                ...existingDep,
                paidAmount: Math.min(existingDep.demandedAmount * 2, existingDep.paidAmount + res.amount),
                paymentMethod: 'Stripe Global Checkout',
                paymentReference: res.paymentIntentId || res.sessionId,
                paidAt: res.settledAt,
                paymentVerifiedByLandlord: true,
                paymentVerifiedAt: res.settledAt,
              };
              updatedDep.status = deriveDepositStatusClient(updatedDep);
              await updateSecurityDepositFirestore(res.targetId, {
                paidAmount: updatedDep.paidAmount,
                paymentMethod: updatedDep.paymentMethod,
                paymentReference: updatedDep.paymentReference,
                paidAt: updatedDep.paidAt,
                paymentVerifiedByLandlord: true,
                paymentVerifiedAt: res.settledAt,
                status: updatedDep.status,
              });
            }
          }
          await refreshWorkspace(firebaseUser);
        }
        setActiveNav(res.targetType === 'deposit' ? 'deposits' : 'rent');
        setStripeNotice({
          tone: 'emerald',
          text: `Stripe Global Checkout verified (${res.currency} ${res.amount.toLocaleString()}) · Ref ${res.paymentIntentId || res.sessionId} · SHA-256 sealed.`,
        });
      })
      .catch((err) => {
        if (!active) return;
        cleanUrl();
        setGlobalError(
          err instanceof Error ? err.message : 'Unable to verify Stripe Checkout session.',
        );
      });
    return () => {
      active = false;
    };
  }, [profile, usesServerWorkspace, firebaseUser, refreshServerWorkspace, refreshWorkspace]);

  // Public capability-token WhatsApp Verification Annexure (no standalone login required)
  if (annexureToken) {
    return (
      <AnnexurePortalPage
        token={annexureToken}
        onBackToApp={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('annexure');
          window.history.replaceState({}, '', url.toString());
          setAnnexureToken(null);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#050506] flex flex-col items-center justify-center gap-4">
        <ProofSnapLogo size={38} showWordmark tone="dark" />
        <p className="text-xs text-[#84817B] font-mono">Loading ProofSnap 2.0…</p>
      </div>
    );
  }

  if (!firebaseUser && !isDemoSession && !isAdminSession) {
    return (
      <>
        <AuthScreen
          preferredRole={preferredRole}
          onPreferredRoleChange={setPreferredRole}
          demoModeEnabled={demoModeEnabled}
          demoAccounts={demoAccounts}
          onDemoLogin={handleDemoLogin}
          onAdminLogin={handleAdminLogin}
        />
        <SupportMascotWidget
          profile={null}
          isDemoSession={false}
          activePage="landing"
        />
      </>
    );
  }

  if (firebaseUser && !isDemoSession && !isAdminSession && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E6E3DC] rounded-xl p-8 space-y-4">
          <h1 className="text-lg font-semibold text-[#0F1E36]">Verify your email address</h1>
          <p className="text-sm text-[#526071]">
            Evidence integrity rules require a verified email address before accessing or signing
            inspection records. Check your inbox for {firebaseUser.email}, verify your account, and
            reload.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] rounded-lg cursor-pointer"
            >
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-4 py-2 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#050506] flex flex-col items-center justify-center gap-4">
        <ProofSnapLogo size={38} showWordmark tone="dark" />
        <p className="text-xs text-[#84817B] font-mono">Initializing workspace profile…</p>
      </div>
    );
  }

  const openProperty = (propertyId: string) => {
    setSelectedPropertyId(propertyId);
    setActiveNav('properties');
  };

  const openInspection = (inspectionId: string) => {
    setSelectedInspectionId(inspectionId);
    setActiveNav('inspections');
  };

  const handleLoadDemo = async () => {
    if (!firebaseUser) return;
    setSeedingDemo(true);
    setGlobalError(null);
    try {
      const propId = await createDemoWorkspaceForUser(profile.uid, profile.displayName);
      await refreshWorkspace(firebaseUser);
      setSelectedPropertyId(propId);
      setActiveNav('properties');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to create demo workspace.');
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleResetDemoData = async () => {
    await resetDemoWorkspace();
    if (usesServerWorkspace) {
      await refreshServerWorkspace();
    }
  };

  // Breadcrumb + Primary Contextual Action
  const sectionLabels: Record<NavSection, string> = {
    admin_panel: 'Admin Control Panel',
    overview: 'Overview',
    properties: 'Properties',
    inspections: 'Inspections',
    rent: 'Rent & Payouts',
    deposits: 'Security Deposits',
    cfo: 'Agentic CFO',
    claims: 'Insurance Claims',
    timeline: 'Evidence Timeline',
    comparisons: 'Comparisons',
    trust: 'Image Trust Analyzer',
    reports: 'Reports',
    annexure: 'Annexure API',
    swarm: 'Agent Swarm',
    team: 'Team & Audit',
    profile: 'My Profile',
    settings: 'Settings',
  };

  const breadcrumb = ['ProofSnap', sectionLabels[activeNav]];
  if (activeNav === 'properties' && selectedPropertyId) {
    const p = workspace.properties.find((item) => item.id === selectedPropertyId);
    if (p) breadcrumb.push(p.name);
  }
  if (activeNav === 'inspections' && selectedInspectionId) {
    const ins = workspace.inspections.find((item) => item.id === selectedInspectionId);
    if (ins) breadcrumb.push(ins.title);
  }

  const primaryAction =
    !usesServerWorkspace && (activeNav === 'overview' || activeNav === 'properties') && profile.role !== 'tenant'
      ? {
          label: 'Register Property',
          onClick: () => {
            setSelectedPropertyId(null);
            setActiveNav('properties');
            setShowCreatePropertyModal(true);
          },
        }
      : undefined;

  const handleWorkspaceModeChange = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    setSelectedPropertyId(null);
    setSelectedInspectionId(null);
    if (mode === 'insurance') {
      setActiveNav('claims');
    } else if (activeNav === 'claims') {
      setActiveNav('overview');
    }
  };

  const contextualSubTabs: Array<{ id: NavSection; label: string }> | null =
    activeNav === 'rent' || activeNav === 'deposits' || activeNav === 'cfo'
      ? [
          { id: 'rent', label: 'Rent & Global Payouts' },
          { id: 'deposits', label: 'Security Deposits' },
          { id: 'cfo', label: 'Agentic CFO & Stripe' },
        ]
      : activeNav === 'inspections' || activeNav === 'comparisons' || activeNav === 'timeline'
        ? [
            { id: 'inspections', label: 'Inspections & Guided Capture' },
            { id: 'comparisons', label: 'Before / After Diffs' },
            { id: 'timeline', label: 'Evidence Timeline' },
          ]
        : activeNav === 'reports' ||
            activeNav === 'trust' ||
            activeNav === 'annexure' ||
            activeNav === 'team' ||
            activeNav === 'settings'
          ? workspaceMode === 'insurance'
            ? [
                { id: 'reports', label: 'PDF Reports' },
                { id: 'trust', label: 'Trust Analyzer' },
                { id: 'team', label: 'Team & Audit Chain' },
                { id: 'settings', label: 'Settings' },
              ]
            : [
                { id: 'reports', label: 'PDF Reports' },
                { id: 'trust', label: 'Trust Analyzer' },
                { id: 'annexure', label: 'WhatsApp Annexures' },
                { id: 'team', label: 'Team & Audit Chain' },
                { id: 'settings', label: 'Settings' },
              ]
          : null;

  return (
    <>
    <AppShell
      workspaceMode={workspaceMode}
      onChangeWorkspaceMode={handleWorkspaceModeChange}
      activeNav={activeNav}
      onSelectNav={(nav) => {
        if ((nav === 'swarm' || nav === 'admin_panel') && !isAdmin) return;
        if (nav === 'claims') setWorkspaceMode('insurance');
        setActiveNav(nav);
        if (nav !== 'properties') setSelectedPropertyId(null);
        if (nav !== 'inspections') setSelectedInspectionId(null);
      }}
      breadcrumb={breadcrumb}
      primaryAction={primaryAction}
      profile={profile}
      isDemoSession={isDemoSession}
      demoAccounts={demoAccounts}
      onSwitchDemoAccount={handleDemoLogin}
      onResetDemoData={handleResetDemoData}
      onSignOut={handleExitDemoOrSignOut}
    >
      {/* Contextual Hub Sub-Navigation (keeps sidebar focused to 4–6 items with 1-click access to every module) */}
      {contextualSubTabs && (
        <div
          role="tablist"
          aria-label="Section views"
          className="mb-6 flex flex-wrap items-center gap-1.5 border-b border-[#E6E3DC] pb-3"
        >
          {contextualSubTabs.map((tab) => {
            const active = activeNav === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveNav(tab.id);
                  if (tab.id !== 'inspections') setSelectedInspectionId(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#050506]'
                    : 'text-[#526071] hover:text-[#0F1E36] hover:bg-black/[0.04]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {stripeNotice && (
        <div
          className={`mb-6 p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            stripeNotice.tone === 'emerald'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
          }`}
        >
          <span>{stripeNotice.text}</span>
          <button
            type="button"
            onClick={() => setStripeNotice(null)}
            className="font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {globalError && (
        <div className="mb-6 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <span className="break-words">{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            className="text-[#991B1B] font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loadingData && workspace.properties.length === 0 ? (
        <div className="space-y-4">
          <div className="h-24 bg-white border border-[#E6E3DC] rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-[#E6E3DC] rounded-xl animate-pulse" />
        </div>
      ) : (
        <>
          {activeNav === 'admin_panel' && isAdmin && (
            <AdminControlPanelPage
              profile={profile}
              users={workspace.users || []}
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              images={workspace.images}
              disputes={workspace.disputes}
              deposits={workspace.deposits}
              rentTransactions={workspace.rentTransactions}
              payoutAccounts={workspace.payoutAccounts}
              insuranceClaims={workspace.insuranceClaims}
              supportCases={workspace.supportCases}
              auditLogs={workspace.auditLogs}
              auditVerification={auditVerification}
              demoModeEnabled={demoModeEnabled}
              onVerifyProperty={async (property, payload) => {
                if (usesServerWorkspace) {
                  await verifyPropertyAsAdminApi(property.id, payload);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await verifyPropertyFirestore({
                    property,
                    actorUid: profile.uid,
                    actorName: profile.displayName,
                    ...payload,
                  });
                  await refreshWorkspace(firebaseUser, true);
                }
              }}
              onUpdateSupportCase={async (supportCase, status, adminResolutionNote) => {
                if (usesServerWorkspace) {
                  await updateAdminSupportCaseStatusApi(supportCase.id, {
                    status,
                    adminResolutionNote,
                  });
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await updateSupportCaseAdminFirestore({
                    caseId: supportCase.id,
                    status,
                    adminResolutionNote,
                    resolvedByName: profile.displayName,
                  });
                  await refreshWorkspace(firebaseUser, true);
                }
              }}
              onResolveDispute={async (property, dispute, note) => {
                if (usesServerWorkspace) {
                  await resolveDemoDispute(dispute.id, note);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await resolveDisputeRecord({
                    property,
                    dispute,
                    resolvedBy: profile.uid,
                    resolutionNote: note,
                  });
                  await refreshWorkspace(firebaseUser, true);
                }
              }}
              onGenerateDisputePdf={
                usesServerWorkspace
                  ? async (dispute) => {
                      const rpt = await generateDemoDisputePdf(dispute.id);
                      await refreshServerWorkspace();
                      return rpt.downloadUrl;
                    }
                  : undefined
              }
              onVerifyRentTransaction={async (tx) => {
                if (usesServerWorkspace) {
                  await verifyDemoRentTransaction(tx.id);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await updateRentTransactionFirestore(tx.id, {
                    status: tx.direction === 'owner_to_tenant' ? 'returned' : 'verified',
                    verifiedByUid: profile.uid,
                    verifiedByName: profile.displayName,
                    verifiedAt: new Date().toISOString(),
                  });
                  await refreshWorkspace(firebaseUser, true);
                }
              }}
              onVerifyDepositPayment={async (deposit) => {
                if (usesServerWorkspace) {
                  await verifyDemoDepositPayment(deposit.id);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const next = {
                    ...deposit,
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: new Date().toISOString(),
                  };
                  await updateSecurityDepositFirestore(deposit.id, {
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: next.paymentVerifiedAt,
                    status: deriveDepositStatusClient(next),
                  });
                  await refreshWorkspace(firebaseUser, true);
                }
              }}
              onVerifyAuditChain={async () => {
                const res = await fetchAuditChainVerification();
                setAuditVerification(res.verification);
              }}
              onToggleDemoMode={async (enabled) => {
                const res = await toggleAdminDemoMode(enabled);
                setDemoModeEnabled(res.demoModeEnabled);
              }}
              onResetDemoData={usesServerWorkspace ? handleResetDemoData : undefined}
              onOpenProperty={openProperty}
              onOpenInspection={openInspection}
              onOpenRent={() => setActiveNav('rent')}
              onOpenDeposits={() => setActiveNav('deposits')}
              onOpenClaims={() => {
                setWorkspaceMode('insurance');
                setActiveNav('claims');
              }}
              onOpenTrust={() => setActiveNav('trust')}
              onOpenSwarm={() => setActiveNav('swarm')}
            />
          )}

          {activeNav === 'overview' && (
            <OverviewPage
              profile={profile}
              properties={workspace.properties}
              invitedProperties={workspace.invitedProperties}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              comments={workspace.comments}
              disputes={workspace.disputes}
              reports={workspace.reports}
              deposits={workspace.deposits}
              insuranceClaims={workspace.insuranceClaims}
              rentTransactions={workspace.rentTransactions}
              payoutAccounts={workspace.payoutAccounts}
              isDemoSession={isDemoSession}
              seedingDemo={seedingDemo}
              onLoadDemo={handleLoadDemo}
              onAcceptInvite={async (prop) => {
                if (!firebaseUser) return;
                await acceptTenantPropertyInvite(prop, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onOpenInspection={openInspection}
              onOpenProperty={openProperty}
              onOpenRent={() => setActiveNav('rent')}
              onOpenDeposits={() => setActiveNav('deposits')}
              onOpenCfo={() => setActiveNav('cfo')}
              onOpenSwarm={isAdmin ? () => setActiveNav('swarm') : undefined}
              onOpenClaims={() => setActiveNav('claims')}
              onOpenTimeline={() => setActiveNav('timeline')}
              onOpenTrustAnalyzer={() => setActiveNav('trust')}
              onOpenReports={() => setActiveNav('reports')}
              onCreatePropertyNav={() => {
                setSelectedPropertyId(null);
                setActiveNav('properties');
                setShowCreatePropertyModal(true);
              }}
            />
          )}

          {activeNav === 'properties' && (
            <PropertiesPage
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              findings={workspace.findings}
              selectedPropertyId={selectedPropertyId}
              currentUid={profile.uid}
              showCreateModal={showCreatePropertyModal}
              onToggleCreateModal={setShowCreatePropertyModal}
              onSelectProperty={setSelectedPropertyId}
              onCreateProperty={async (input: {
                name: string;
                address: string;
                unitNumber?: string;
                propertyType: PropertyType;
                country?: string;
                timezone?: string;
                defaultCurrency?: SupportedCurrency;
                tenantEmail?: string;
              }) => {
                if (isDemoSession || !firebaseUser) {
                  setGlobalError('Creating new properties is available in Production Firebase accounts.');
                  return;
                }
                const created = await createPropertyRecord({
                  ownerId: profile.uid,
                  ...input,
                });
                await refreshWorkspace(firebaseUser);
                setSelectedPropertyId(created.id);
              }}
              onAddRoom={async (input: {
                property: Property;
                name: string;
                roomType: RoomType;
                description: string;
                fixtures: string[];
              }) => {
                if (isDemoSession || !firebaseUser) return;
                await createRoomRecord({
                  ...input,
                  actorUid: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onInviteTenant={async (property, email) => {
                if (isDemoSession || !firebaseUser) return;
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onCreateInspection={async (input: {
                property: Property;
                type: InspectionType;
                title: string;
                baselineInspectionId?: string;
              }) => {
                if (isDemoSession || !firebaseUser) return;
                const created = await createInspectionRecord({
                  ...input,
                  createdBy: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
                openInspection(created.id);
              }}
              onOpenInspection={openInspection}
              onQuickWhatsappAnnexure={async (property) => {
                const dep = workspace.deposits.find((d) => d.propertyId === property.id);
                const latestInsp = workspace.inspections.find((i) => i.propertyId === property.id);
                const link = await createAnnexureLink({
                  propertyId: property.id,
                  depositId: dep?.id,
                  inspectionId: latestInsp?.id,
                  leaseReference: dep?.leaseReference || `LEASE-${property.id}`,
                  partnerName: 'ProofSnap Lease Annexure',
                  title: `${property.name} — Verified Move-In & Condition Annexure`,
                  recipientLabel: property.tenantName || property.tenantEmails?.[0] || 'Tenant / Co-signer',
                  channel: 'whatsapp',
                  scope: 'full_annexure',
                  ttlDays: 90,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
                return link;
              }}
            />
          )}

          {activeNav === 'inspections' && (
            <InspectionWorkspacePage
              profile={profile}
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              evidenceRecords={workspace.evidenceRecords}
              agentRuns={workspace.agentRuns}
              agentEvents={workspace.agentEvents}
              comments={workspace.comments}
              disputes={workspace.disputes}
              selectedInspectionId={selectedInspectionId}
              onSelectInspection={setSelectedInspectionId}
              onUploadPhoto={async (params) => {
                const uploaded = await uploadInspectionPhoto({
                  file: params.file,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                  roomId: params.roomId,
                  surfaceTag: params.surfaceTag,
                  viewpointLabel: params.viewpointLabel,
                  captureMethod: params.captureMethod,
                  includeGpsConsent: params.includeGpsConsent,
                  clientCapturedAt: new Date(params.file.lastModified).toISOString(),
                  existingHashes: params.existingHashes,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await saveInspectionImageRecord({
                    property: params.property,
                    inspectionId: params.inspection.id,
                    roomId: params.roomId,
                    uploadedBy: profile.uid,
                    surfaceTag: params.surfaceTag,
                    viewpointLabel: params.viewpointLabel,
                    upload: uploaded,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onReplacePhoto={async (params) => {
                const res = await replaceEvidencePhoto({
                  originalImageId: params.originalImage.id,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                  previousVersion: params.originalImage.version ?? 1,
                  file: params.file,
                  reason: params.reason,
                  captureMethod: params.captureMethod,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await saveInspectionImageRecord({
                    property: params.property,
                    inspectionId: params.inspection.id,
                    roomId: params.originalImage.roomId,
                    uploadedBy: profile.uid,
                    surfaceTag: params.originalImage.surfaceTag,
                    viewpointLabel: `${params.originalImage.viewpointLabel} (v${res.replacement.version})`,
                    upload: res.replacement,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onAttemptDeletePhoto={async (params) => {
                const res = await attemptDeleteEvidencePhoto({
                  imageId: params.image.id,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                }
                return { rejected: res.rejected, message: res.message };
              }}
              onRunAnalysis={async (params) => {
                const res = await runSixSeatAnalysis(params);
                if (usesServerWorkspace) {
                  setWorkspace((prev) => ({
                    ...prev,
                    findings: [
                      ...prev.findings.filter((f) => f.inspectionId !== params.inspection.id),
                      ...res.findings.map((f) => ({
                        ...f,
                        propertyId: params.property.id,
                        inspectionId: params.inspection.id,
                        ownerId: params.property.ownerId,
                        participantIds: params.property.participantIds,
                        reviewStatus: 'pending' as const,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      })),
                    ],
                  }));
                } else if (firebaseUser) {
                  await persistOrchestrationResults({
                    property: params.property,
                    inspection: params.inspection,
                    actorUid: profile.uid,
                    result: res,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onReviewFinding={async (property, finding, status) => {
                if (usesServerWorkspace) {
                  await reviewDemoFinding(finding.id, status);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await updateFindingReviewStatus({
                    property,
                    finding,
                    reviewStatus: status,
                    reviewerUid: profile.uid,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRaiseDispute={async (property, finding, reason) => {
                if (usesServerWorkspace) {
                  await raiseDemoDispute({
                    propertyId: property.id,
                    inspectionId: finding.inspectionId,
                    findingId: finding.id,
                    reason,
                  });
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await raiseFindingDispute({
                    property,
                    finding,
                    raisedBy: profile.uid,
                    raisedByRole: profile.role,
                    reason,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRequestManualReview={
                usesServerWorkspace
                  ? async (dispute) => {
                      await requestDemoDisputeManualReview(dispute.id);
                      await refreshServerWorkspace();
                    }
                  : undefined
              }
              onGenerateDisputePdf={
                usesServerWorkspace
                  ? async (dispute) => {
                      const rpt = await generateDemoDisputePdf(dispute.id);
                      await refreshServerWorkspace();
                      return rpt.downloadUrl;
                    }
                  : undefined
              }
              onResolveDispute={async (property, dispute, note) => {
                if (usesServerWorkspace) {
                  await resolveDemoDispute(dispute.id, note);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await resolveDisputeRecord({
                    property,
                    dispute,
                    resolvedBy: profile.uid,
                    resolutionNote: note,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onPostComment={async (property, inspectionId, body, findingId) => {
                if (usesServerWorkspace) {
                  await postDemoComment({
                    propertyId: property.id,
                    inspectionId,
                    findingId,
                    body,
                  });
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await postInspectionComment({
                    property,
                    inspectionId,
                    findingId,
                    authorId: profile.uid,
                    authorName: profile.displayName,
                    authorRole: profile.role,
                    body,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onSignInspection={async (property, inspection, side) => {
                if (usesServerWorkspace || !firebaseUser) return;
                await signInspectionRecord({
                  property,
                  inspection,
                  signerUid: profile.uid,
                  signerSide: side,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onFinalizeInspection={async (property, inspection, inspImages, inspFindings) => {
                if (usesServerWorkspace || !firebaseUser) return;
                const sealed = await sealEvidenceManifest({
                  propertyId: property.id,
                  inspectionId: inspection.id,
                  version: inspection.version,
                  imageHashes: inspImages.map((i) => i.sha256),
                  findingIds: inspFindings.map((f) => f.id),
                });
                await finalizeAndSealInspection({
                  property,
                  inspection,
                  actorUid: profile.uid,
                  manifestSha256: sealed.manifestSha256,
                  imageCount: inspImages.length,
                  findingCount: inspFindings.length,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onGeneratePdf={async (
                property,
                inspection,
                propRooms,
                allImgs,
                inspFindings,
                inspComments,
                inspDisputes,
                manifestSha256,
              ) => {
                const pdf = await generateInspectionPdf({
                  property,
                  inspection,
                  rooms: propRooms,
                  images: allImgs,
                  findings: inspFindings,
                  comments: inspComments,
                  disputes: inspDisputes,
                  manifestSha256,
                });
                if (!usesServerWorkspace && firebaseUser) {
                  await saveGeneratedReportMetadata({
                    property,
                    inspection,
                    generatedBy: profile.uid,
                    ...pdf,
                  });
                  await refreshWorkspace(firebaseUser);
                }
                return pdf.downloadUrl;
              }}
              onQuickWhatsappAnnexure={async (property, inspection) => {
                const dep = workspace.deposits.find((d) => d.propertyId === property.id);
                const link = await createAnnexureLink({
                  propertyId: property.id,
                  depositId: dep?.id,
                  inspectionId: inspection.id,
                  leaseReference: dep?.leaseReference || `INSP-${inspection.id}`,
                  partnerName: 'ProofSnap Inspection Verification',
                  title: `${property.name} — ${inspection.title} Annexure`,
                  recipientLabel: property.tenantName || property.tenantEmails?.[0] || 'Tenant / Counterparty',
                  channel: 'whatsapp',
                  scope: 'full_annexure',
                  ttlDays: 90,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
                return link;
              }}
            />
          )}

          {activeNav === 'rent' && (
            <RentPayoutsPage
              profile={profile}
              properties={workspace.properties}
              payoutAccounts={workspace.payoutAccounts}
              rentTransactions={workspace.rentTransactions}
              isDemoSession={isDemoSession}
              onSavePayoutAccount={async (params) => {
                if (usesServerWorkspace) {
                  await saveDemoPayoutAccount(params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const property = workspace.properties.find((p) => p.id === params.propertyId);
                  if (!property) throw new Error('Property not found.');
                  const existing = workspace.payoutAccounts.find(
                    (a) => a.propertyId === property.id && a.userId === profile.uid,
                  );
                  const role =
                    profile.role === 'tenant'
                      ? 'tenant'
                      : profile.role === 'property_manager'
                        ? 'property_manager'
                        : 'landlord';
                  await upsertPayoutAccountFirestore({
                    existingId: existing?.id,
                    property,
                    userId: profile.uid,
                    role,
                    ...params,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onCreateTransaction={async (params) => {
                if (usesServerWorkspace) {
                  await createDemoRentTransaction(params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const property = workspace.properties.find((p) => p.id === params.propertyId);
                  if (!property) throw new Error('Property not found.');
                  const counterpartyAccount = workspace.payoutAccounts.find((a) =>
                    params.direction === 'owner_to_tenant'
                      ? a.propertyId === property.id && a.role === 'tenant'
                      : a.propertyId === property.id &&
                        (a.role === 'landlord' || a.role === 'property_manager'),
                  );
                  await createRentTransactionFirestore({
                    property,
                    actorUid: profile.uid,
                    actorName: profile.displayName,
                    ...params,
                    lateFee: params.lateFee ?? 0,
                    targetUpiId: counterpartyAccount?.upiId,
                    targetBankMasked: counterpartyAccount?.accountNumberMasked,
                    targetIfsc: counterpartyAccount?.ifscCode,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onPayRent={async (txId, params) => {
                if (usesServerWorkspace) {
                  await payDemoRentTransaction(txId, params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const nowIso = new Date().toISOString();
                  const isOwner =
                    profile.role === 'landlord' ||
                    profile.role === 'property_manager' ||
                    profile.role === 'admin';
                  await updateRentTransactionFirestore(txId, {
                    amountPaid: params.amountPaid,
                    paymentMethod: params.paymentMethod,
                    utrReference: params.utrReference.trim(),
                    paidAt: nowIso,
                    status: isOwner ? 'verified' : 'payment_submitted',
                    verifiedByUid: isOwner ? profile.uid : undefined,
                    verifiedByName: isOwner ? profile.displayName : undefined,
                    verifiedAt: isOwner ? nowIso : undefined,
                    notes: params.notes?.trim() || undefined,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onVerifyTransaction={async (txId) => {
                if (usesServerWorkspace) {
                  await verifyDemoRentTransaction(txId);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.rentTransactions.find((t) => t.id === txId);
                  if (!existing) throw new Error('Transaction not found.');
                  const nowIso = new Date().toISOString();
                  await updateRentTransactionFirestore(txId, {
                    status: existing.direction === 'owner_to_tenant' ? 'returned' : 'verified',
                    verifiedByUid: profile.uid,
                    verifiedByName: profile.displayName,
                    verifiedAt: nowIso,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onGatewayPaymentComplete={async (tx, receipt) => {
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await updateRentTransactionFirestore(tx.id, {
                    amountPaid: tx.amountDue + tx.lateFee,
                    paymentMethod: receipt.paymentMethod,
                    utrReference: receipt.gatewayRef,
                    gatewaySessionId: receipt.gatewaySessionId,
                    cardBrand: receipt.cardBrand,
                    cardLast4: receipt.cardLast4,
                    receiptHash: receipt.receiptHash,
                    paidAt: receipt.settledAt,
                    status: 'verified',
                    verifiedByUid: 'proofsnap-gateway',
                    verifiedByName: `ProofSnap Gateway (${receipt.methodLabel})`,
                    verifiedAt: receipt.settledAt,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
            />
          )}

          {activeNav === 'deposits' && (
            <DepositsPage
              profile={profile}
              properties={workspace.properties}
              deposits={workspace.deposits}
              findings={workspace.findings}
              isDemoSession={isDemoSession}
              onCreateDemand={async (params) => {
                if (usesServerWorkspace) {
                  await createDemoDepositDemand(params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const property = workspace.properties.find((p) => p.id === params.propertyId);
                  if (!property) throw new Error('Property not found.');
                  await createSecurityDepositFirestore({
                    property,
                    actorUid: profile.uid,
                    actorName: profile.displayName,
                    ...params,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRecordPayment={async (depositId, params) => {
                if (usesServerWorkspace) {
                  await recordDemoDepositPayment(depositId, params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.deposits.find((d) => d.id === depositId);
                  if (!existing) throw new Error('Deposit record not found.');
                  const now = new Date().toISOString();
                  const canVerify =
                    profile.role === 'landlord' ||
                    profile.role === 'property_manager' ||
                    profile.role === 'admin';
                  const updated: SecurityDepositLedger = {
                    ...existing,
                    paidAmount: Math.min(existing.demandedAmount * 2, params.paidAmount),
                    paymentMethod: params.paymentMethod.trim(),
                    paymentReference: params.paymentReference.trim(),
                    paidAt: now,
                    paymentVerifiedByLandlord: canVerify ? true : existing.paymentVerifiedByLandlord,
                    paymentVerifiedAt: canVerify ? now : existing.paymentVerifiedAt,
                  };
                  updated.status = deriveDepositStatusClient(updated);
                  await updateSecurityDepositFirestore(depositId, {
                    paidAmount: updated.paidAmount,
                    paymentMethod: updated.paymentMethod,
                    paymentReference: updated.paymentReference,
                    paidAt: updated.paidAt,
                    paymentVerifiedByLandlord: updated.paymentVerifiedByLandlord,
                    paymentVerifiedAt: updated.paymentVerifiedAt,
                    status: updated.status,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onVerifyPayment={async (depositId) => {
                if (usesServerWorkspace) {
                  await verifyDemoDepositPayment(depositId);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.deposits.find((d) => d.id === depositId);
                  if (!existing) throw new Error('Deposit record not found.');
                  const now = new Date().toISOString();
                  const updated: SecurityDepositLedger = {
                    ...existing,
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: now,
                  };
                  updated.status = deriveDepositStatusClient(updated);
                  await updateSecurityDepositFirestore(depositId, {
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: now,
                    status: updated.status,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onAddDeduction={async (depositId, params) => {
                if (usesServerWorkspace) {
                  await addDemoDepositDeduction(depositId, params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.deposits.find((d) => d.id === depositId);
                  if (!existing) throw new Error('Deposit record not found.');
                  const now = new Date().toISOString();
                  const isNormalWear = params.category === 'normal_wear_excluded';
                  const item: DepositDeductionItem = {
                    id: `ded_${Date.now().toString(36)}`,
                    description: params.description.trim(),
                    category: params.category,
                    amount: isNormalWear ? 0 : params.amount,
                    status: isNormalWear ? 'waived' : 'proposed',
                    linkedFindingId: params.linkedFindingId || undefined,
                    evidenceNote: params.evidenceNote?.trim(),
                    proposedBy: profile.uid,
                    proposedByRole: profile.role,
                    proposedAt: now,
                  };
                  const nextDeductions = [...existing.deductions, item];
                  const nextStatus = deriveDepositStatusClient({ ...existing, deductions: nextDeductions });
                  await updateSecurityDepositFirestore(depositId, {
                    deductions: nextDeductions,
                    status: nextStatus,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onReviewDeduction={async (depositId, deductionId, params) => {
                if (usesServerWorkspace) {
                  await reviewDemoDepositDeduction(depositId, deductionId, params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.deposits.find((d) => d.id === depositId);
                  if (!existing) throw new Error('Deposit record not found.');
                  const now = new Date().toISOString();
                  const nextDeductions = existing.deductions.map((item) =>
                    item.id === deductionId
                      ? {
                          ...item,
                          status: params.status,
                          reviewedBy: profile.uid,
                          reviewedAt: now,
                          disputeNote: params.note?.trim() || item.disputeNote,
                        }
                      : item,
                  );
                  const nextStatus = deriveDepositStatusClient({ ...existing, deductions: nextDeductions });
                  await updateSecurityDepositFirestore(depositId, {
                    deductions: nextDeductions,
                    status: nextStatus,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRecordRefund={async (depositId, params) => {
                if (usesServerWorkspace) {
                  await recordDemoDepositRefund(depositId, params);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const existing = workspace.deposits.find((d) => d.id === depositId);
                  if (!existing) throw new Error('Deposit record not found.');
                  if (params.returnedAmount > existing.paidAmount) {
                    throw new Error('Refund amount cannot exceed the amount paid by the tenant.');
                  }
                  const now = new Date().toISOString();
                  const updated: SecurityDepositLedger = {
                    ...existing,
                    returnedAmount: params.returnedAmount,
                    refundMethod: params.refundMethod.trim(),
                    refundReference: params.refundReference.trim(),
                    returnedAt: now,
                    notes: params.notes?.trim() || existing.notes,
                  };
                  updated.status = deriveDepositStatusClient(updated);
                  await updateSecurityDepositFirestore(depositId, {
                    returnedAmount: updated.returnedAmount,
                    refundMethod: updated.refundMethod,
                    refundReference: updated.refundReference,
                    returnedAt: updated.returnedAt,
                    notes: updated.notes,
                    status: updated.status,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onAcknowledgeRefund={async (depositId) => {
                if (usesServerWorkspace) {
                  await acknowledgeDemoDepositRefund(depositId);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const now = new Date().toISOString();
                  await updateSecurityDepositFirestore(depositId, {
                    refundAcknowledgedByTenant: true,
                    refundAcknowledgedAt: now,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onGenerateWhatsappAnnexure={async (deposit, property) => {
                const link = await createAnnexureLink({
                  propertyId: property.id,
                  depositId: deposit.id,
                  leaseReference: deposit.leaseReference,
                  partnerName: 'ProofSnap Deposit Ledger',
                  title: `${property.name} — Security Deposit & Condition Annexure`,
                  recipientLabel: deposit.tenantName || 'Tenant / Co-signer',
                  channel: 'whatsapp',
                  scope: 'full_annexure',
                  ttlDays: 90,
                });
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
                return link;
              }}
              onGatewayPaymentComplete={async (deposit, receipt) => {
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  const balance = Math.max(1, deposit.demandedAmount - deposit.paidAmount);
                  const updated: SecurityDepositLedger = {
                    ...deposit,
                    paidAmount: Math.min(deposit.demandedAmount * 2, deposit.paidAmount + balance),
                    paymentMethod: receipt.methodLabel.slice(0, 60),
                    paymentReference: receipt.gatewayRef,
                    paidAt: receipt.settledAt,
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: receipt.settledAt,
                  };
                  updated.status = deriveDepositStatusClient(updated);
                  await updateSecurityDepositFirestore(deposit.id, {
                    paidAmount: updated.paidAmount,
                    paymentMethod: updated.paymentMethod,
                    paymentReference: updated.paymentReference,
                    paidAt: updated.paidAt,
                    paymentVerifiedByLandlord: true,
                    paymentVerifiedAt: receipt.settledAt,
                    status: updated.status,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'cfo' && (
            <AgenticCfoPage
              profile={profile}
              isDemoSession={isDemoSession}
              onOpenRent={() => setActiveNav('rent')}
              onOpenDeposits={() => setActiveNav('deposits')}
            />
          )}

          {activeNav === 'claims' && (
            <InsuranceClaimsPage
              profile={profile}
              properties={workspace.properties}
              rooms={workspace.rooms}
              images={workspace.images}
              claims={workspace.insuranceClaims}
              isDemoSession={isDemoSession}
              onCreateClaim={async (params) => {
                if (usesServerWorkspace) {
                  const created = await createInsuranceClaim(params);
                  await refreshServerWorkspace();
                  return created;
                }
                const property = workspace.properties.find((p) => p.id === params.propertyId);
                if (!property || !firebaseUser) throw new Error('Property not found.');
                const baseline = params.prePolicyBaselineImageId
                  ? workspace.images.find((im) => im.id === params.prePolicyBaselineImageId)
                  : undefined;
                const fnol = params.fnolImageId
                  ? workspace.images.find((im) => im.id === params.fnolImageId)
                  : undefined;
                const created = await createInsuranceClaimFirestore({
                  property,
                  actorUid: profile.uid,
                  actorName: profile.displayName,
                  ...params,
                  prePolicyBaselineUrl: baseline?.fileUrl,
                  fnolImageUrl: fnol?.fileUrl,
                });
                await refreshWorkspace(firebaseUser);
                return created;
              }}
              onReverifyClaim={async (claimId) => {
                if (usesServerWorkspace) {
                  const updated = await reverifyInsuranceClaim(claimId);
                  await refreshServerWorkspace();
                  return updated;
                }
                const existing = workspace.insuranceClaims.find((c) => c.id === claimId);
                if (!existing) throw new Error('Claim not found.');
                return existing;
              }}
              onUploadFnolPhoto={async (claimId, file, captureMethod) => {
                if (usesServerWorkspace) {
                  const res = await uploadClaimFnolPhoto(claimId, file, captureMethod);
                  await refreshServerWorkspace();
                  return res.claim;
                }
                if (!firebaseUser) throw new Error('Sign in required.');
                const existing = workspace.insuranceClaims.find((c) => c.id === claimId);
                if (!existing) throw new Error('Claim not found.');
                const uploaded = await uploadInspectionPhoto({
                  file,
                  propertyId: existing.propertyId,
                  inspectionId: existing.linkedInspectionId || existing.id,
                  roomId: existing.roomId || 'room_fnol',
                  surfaceTag: existing.roomLabel || 'FNOL Claim Surface',
                  viewpointLabel: `FNOL — ${existing.policyNumber}`,
                  captureMethod,
                  includeGpsConsent: false,
                  clientCapturedAt: new Date(file.lastModified).toISOString(),
                });
                const nowIso = new Date().toISOString();
                await updateInsuranceClaimFirestore(claimId, {
                  fnolImageId: uploaded.id,
                  fnolImageUrl: uploaded.fileUrl,
                  fnolSubmittedAt: nowIso,
                  claimStage: 'fnol_submitted',
                });
                await refreshWorkspace(firebaseUser);
                return { ...existing, fnolImageId: uploaded.id, fnolImageUrl: uploaded.fileUrl };
              }}
              onRecordDecision={async (claimId, params) => {
                if (usesServerWorkspace) {
                  const updated = await recordInsuranceClaimDecision(claimId, params);
                  await refreshServerWorkspace();
                  return updated;
                }
                if (!firebaseUser) throw new Error('Sign in required.');
                const existing = workspace.insuranceClaims.find((c) => c.id === claimId);
                if (!existing) throw new Error('Claim not found.');
                const nowIso = new Date().toISOString();
                const stageMap = {
                  approved_for_payout: 'approved_for_payout',
                  escalated_siu: 'siu_fraud_hold',
                  needs_field_adjuster: 'adjuster_review',
                  rejected_preexisting: 'rejected',
                  rejected_tampered: 'rejected',
                } as const;
                const decisionObj = {
                  decision: params.decision,
                  approvedPayout:
                    params.decision === 'approved_for_payout' ? params.approvedPayout : 0,
                  rationale: params.rationale.trim(),
                  decidedBy: profile.uid,
                  decidedByName: profile.displayName,
                  decidedAt: nowIso,
                };
                await updateInsuranceClaimFirestore(claimId, {
                  adjusterDecision: decisionObj,
                  claimStage: stageMap[params.decision],
                });
                await refreshWorkspace(firebaseUser);
                return {
                  ...existing,
                  adjusterDecision: decisionObj,
                  claimStage: stageMap[params.decision],
                };
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'timeline' && (
            <EvidenceTimelinePage
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              comments={workspace.comments}
              onOpenInspection={openInspection}
              onStartFollowupComparison={
                !usesServerWorkspace && firebaseUser
                  ? async (property: Property, baseline: Inspection) => {
                      const created = await createInspectionRecord({
                        property,
                        createdBy: profile.uid,
                        type: 'move_out',
                        title: `Comparison vs. ${baseline.title}`,
                        baselineInspectionId: baseline.id,
                      });
                      await refreshWorkspace(firebaseUser);
                      openInspection(created.id);
                    }
                  : undefined
              }
            />
          )}

          {activeNav === 'comparisons' && (
            <ComparisonsPage
              properties={workspace.properties}
              rooms={workspace.rooms}
              images={workspace.images}
              findings={workspace.findings}
              onReviewFinding={async (
                property: Property,
                finding: VisualFinding,
                status: 'accepted' | 'disputed' | 'resolved',
              ) => {
                if (usesServerWorkspace) {
                  await reviewDemoFinding(finding.id, status);
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await updateFindingReviewStatus({
                    property,
                    finding,
                    reviewStatus: status,
                    reviewerUid: profile.uid,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'trust' && <ImageTrustAnalyzerPage images={workspace.images} />}

          {activeNav === 'reports' && (
            <ReportsPage
              properties={workspace.properties}
              inspections={workspace.inspections}
              reports={workspace.reports}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'annexure' && (
            <AnnexureApiPage
              profile={profile}
              properties={workspace.properties}
              deposits={workspace.deposits}
              annexureLinks={workspace.annexureLinks}
              isDemoSession={isDemoSession}
              onCreateAnnexure={async (params) => {
                const link = await createAnnexureLink(params);
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
                return link;
              }}
              onRevokeAnnexure={async (annexureId) => {
                await revokeAnnexureLink(annexureId);
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
              }}
            />
          )}

          {activeNav === 'swarm' && isAdmin && (
            <SwarmCommandPage
              profile={profile}
              isDemoSession={isDemoSession}
              onNavigateSection={(sec) => {
                if (sec === 'claims') setWorkspaceMode('insurance');
                setActiveNav(sec);
              }}
              onUpgradeApplied={async () => {
                if (usesServerWorkspace) {
                  await refreshServerWorkspace();
                } else if (firebaseUser) {
                  await refreshWorkspace(firebaseUser);
                }
              }}
            />
          )}

          {activeNav === 'team' && (
            <TeamPage
              profile={profile}
              properties={workspace.properties}
              auditLogs={workspace.auditLogs}
              auditVerification={auditVerification}
              agentRuns={workspace.agentRuns}
              isDemoSession={isDemoSession}
              onInviteTenant={async (property, email) => {
                if (usesServerWorkspace || !firebaseUser) return;
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onRefreshAuditVerification={async () => {
                const res = await fetchAuditChainVerification();
                setAuditVerification(res.verification);
              }}
            />
          )}

          {activeNav === 'profile' && (
            <UserProfilePage
              profile={profile}
              propertiesCount={workspace.properties.length}
              inspectionsCount={workspace.inspections.length}
              supportCases={workspace.supportCases}
              supportFeedback={workspace.supportFeedback}
              isDemoSession={isDemoSession}
              onSaveProfile={async (updates) => {
                if (usesServerWorkspace) {
                  const res = await updateDemoUserProfile({
                    displayName: updates.displayName,
                    organization: updates.organization,
                    phone: updates.phone,
                    city: updates.city,
                    country: updates.country,
                    timezone: updates.timezone,
                    preferredLanguage: updates.preferredLanguage,
                    supportChannelPreference: updates.supportChannelPreference,
                  });
                  setProfile(res.profile);
                  await refreshServerWorkspace();
                } else {
                  await updateUserProfile(profile.uid, updates);
                  setProfile((prev) =>
                    prev
                      ? {
                          ...prev,
                          displayName: updates.displayName,
                          organization: updates.organization,
                          role: prev.role === 'admin' ? 'admin' : updates.role,
                          phone: updates.phone,
                          city: updates.city,
                          country: updates.country,
                          timezone: updates.timezone,
                          preferredLanguage: updates.preferredLanguage,
                          supportChannelPreference: updates.supportChannelPreference,
                        }
                      : prev,
                  );
                }
              }}
              onOpenSupportAgent={() => setSupportOpenSignal((n) => n + 1)}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsPage
              profile={profile}
              health={health}
              isDemoSession={isDemoSession}
              demoModeEnabled={demoModeEnabled}
              onToggleAdminDemoMode={async (enabled) => {
                const res = await toggleAdminDemoMode(enabled);
                setDemoModeEnabled(res.demoModeEnabled);
              }}
              onResetDemoData={handleResetDemoData}
              onSaveProfile={async (updates) => {
                if (isDemoSession) return;
                if (isAdminSession) {
                  const res = await updateDemoUserProfile({
                    displayName: updates.displayName,
                    organization: updates.organization,
                  });
                  setProfile(res.profile);
                  await refreshServerWorkspace();
                  return;
                }
                await updateUserProfile(profile.uid, updates);
                setProfile((prev) =>
                  prev
                    ? {
                        ...prev,
                        displayName: updates.displayName,
                        organization: updates.organization,
                        role: prev.role === 'admin' ? 'admin' : updates.role,
                      }
                    : prev,
                );
              }}
            />
          )}
        </>
      )}
    </AppShell>
    <SupportMascotWidget
      profile={profile}
      isDemoSession={usesServerWorkspace}
      activePage={activeNav}
      externalOpenSignal={supportOpenSignal}
      onNavigate={(target) => {
        if (target === 'swarm' && !isAdmin) return;
        setActiveNav(target);
        if (target !== 'properties') setSelectedPropertyId(null);
        if (target !== 'inspections') setSelectedInspectionId(null);
      }}
      onCaseRegistered={async () => {
        if (usesServerWorkspace) {
          await refreshServerWorkspace();
        } else if (firebaseUser) {
          await refreshWorkspace(firebaseUser);
        }
      }}
      onFeedbackSubmitted={async () => {
        if (usesServerWorkspace) {
          await refreshServerWorkspace();
        } else if (firebaseUser) {
          await refreshWorkspace(firebaseUser);
        }
      }}
      onCreateProductionCase={
        !usesServerWorkspace
          ? async (params) =>
              createSupportCaseFirestore({
                userId: profile.uid,
                ...params,
              })
          : undefined
      }
      onCreateProductionFeedback={
        !usesServerWorkspace
          ? async (params) =>
              createSupportFeedbackFirestore({
                userId: profile.uid,
                userName: profile.displayName,
                userEmail: profile.email,
                ...params,
              })
          : undefined
      }
    />
    </>
  );
}

export default App;

