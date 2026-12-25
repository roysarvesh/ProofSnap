import { performance } from 'node:perf_hooks';
import { GoogleGenAI } from '@google/genai';
import {
  SUPPORT_CATEGORIES,
  type SupportAgentReply,
  type SupportCategoryId,
  type SupportNavTarget,
} from '../../src/types/domain';
import { getConfiguredGeminiModel } from '../vision/geminiAnalyzer';

const SUPPORT_CACHE_MAX = 250;
const supportReplyCache = new Map<string, SupportAgentReply>();

function getCachedReply(key: string): SupportAgentReply | undefined {
  const hit = supportReplyCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU order
  supportReplyCache.delete(key);
  supportReplyCache.set(key, hit);
  return hit;
}

function setCachedReply(key: string, reply: SupportAgentReply): void {
  if (supportReplyCache.size >= SUPPORT_CACHE_MAX) {
    const oldest = supportReplyCache.keys().next().value;
    if (oldest !== undefined) supportReplyCache.delete(oldest);
  }
  supportReplyCache.set(key, reply);
}

let cachedSupportClient: GoogleGenAI | null = null;

function getSupportGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!cachedSupportClient) {
    cachedSupportClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedSupportClient;
}

const CATEGORY_TITLES: Record<SupportCategoryId, string> = {
  account_access: 'Account, Login & Profile',
  properties_inspections: 'Properties, Rooms & Inspections',
  photos_comparisons: 'Photos, Quality & Visual Comparisons',
  trust_disputes_reports: 'Image Trust, Disputes & PDF Reports',
  rent_payments_gateway: 'Rent Payments, Gateway & Payouts',
  deposits_annexures: 'Security Deposits & WhatsApp Annexures',
  insurance_fnol: 'Home Insurance & FNOL Claims',
  unmatched: 'Direct Human Support Escalation',
};

const NAV_LABELS: Record<SupportNavTarget, string> = {
  overview: 'Open Overview',
  properties: 'Open Properties',
  inspections: 'Open Inspections',
  rent: 'Open Rent & Payouts',
  deposits: 'Open Security Deposits',
  cfo: 'Open Agentic CFO',
  claims: 'Open Insurance Claims',
  timeline: 'Open Evidence Timeline',
  comparisons: 'Open Visual Comparisons',
  trust: 'Open Trust Analyzer',
  reports: 'Open PDF Reports',
  annexure: 'Open Annexure API',
  swarm: 'Open Agent Swarm',
  team: 'Open Team & Audit',
  profile: 'Open My Profile',
  settings: 'Open Settings',
};

const PROOFSNAP_PRODUCT_MANUAL = `
PROOFSNAP 2.0 COMPLETE PRODUCT KNOWLEDGE BASE:

1. CATEGORY: account_access (Nav: profile / settings)
- Authentication: Supports Google Sign-In and Email/Password for Production Firebase accounts, plus an isolated 4-persona Sample Workspace (Demo Mode: Rahul Sharma Property Manager, Ananya Mehta Landlord, Arjun Verma Tenant, Priya Kapoor Tenant).
- Email verification is strictly required for production accounts before writing or signing evidence records.
- User Profile page ("Profile" in left sidebar): Lets users inspect and update their Display Name, Organization, Role (Landlord / Tenant / Property Manager), Contact Phone Number, City, Preferred Language, and Preferred Support Channel (Email / Phone / Both). It also displays all registered Support Cases (Case ID, timestamp, status) and Support Feedback history.

2. CATEGORY: properties_inspections (Nav: properties / inspections)
- Landlords and Property Managers register properties (apartment, house, condo, townhouse, commercial), define rooms with fixture checklists, and invite tenants by email.
- Inspection types: Move-In (baseline), Periodic, Maintenance, Move-Out (compared against Move-In baseline).
- Workflow: Create inspection -> Upload room photos -> Run 6-Seat AI Verification Pipeline (Inspection Coordinator, Capture Quality, Visual Analysis, Condition Classification, Evidence Auditor, Report Verification) -> Collaborative Review & Dual Signatures (Landlord + Tenant) -> Finalize & Seal (generates immutable SHA-256 manifest; finalized inspections are terminally locked).

3. CATEGORY: photos_comparisons (Nav: comparisons / inspections / timeline)
- Capture: In-app camera capture or photo import (JPEG/PNG up to 20MB).
- Capture Quality Engine automatically checks sharpness (Laplacian blur variance), brightness, resolution, and duplicate SHA-256/dHash. If flagged for blur or low light, retake in even lighting and upload a versioned replacement.
- Immutability Rule: Original evidence photographs can NEVER be deleted (DELETE requests are blocked and logged in the hash-chained audit trail). To correct a photo, click "Replace (Versioned)" and enter a reason (min 5 characters); original stays preserved and linked to v2.
- Visual Comparisons: Computes Structural Similarity Index (SSIM), camera alignment status (aligned / shifted / unalignable), lighting delta, and generates a pixel-level diff heatmap PNG highlighting changed regions.
- Evidence Timeline: Compare any two historical room photographs across move-in, periodic, and move-out dates.

4. CATEGORY: trust_disputes_reports (Nav: trust / reports / team)
- Image Trust Analyzer inspects every photograph for: C2PA Content Credentials provenance, EXIF camera/timestamp metadata conflicts, Error Level Analysis (ELA) tampering cues, copy-move block clones, noise inconsistency, and AI-generation markers.
- Trust Categories: VERIFIED_PROVENANCE, NO_KNOWN_INDICATORS, INDICATORS_DETECTED, INSUFFICIENT_INFORMATION, MANUAL_REVIEW_REQUIRED. (Absence of indicators does not guarantee authenticity; ProofSnap reports neutral observations, never legal blame.)
- Disputes: Any party can dispute a Visual Finding with a reason, post threaded comments, request Neutral Manual Review, record a resolution, and export a Neutral Dispute Evidence PDF.
- Reports: Multi-page SHA-256 signed PDF reports with expiring signed download URLs and full hash-chained audit trail verification on Team & Audit.

5. CATEGORY: rent_payments_gateway (Nav: rent)
- Both Landowners and Tenants can register their UPI ID (e.g., name@okhdfcbank) and/or Bank Account Number + IFSC Code + Bank Name on the Rent & Payouts page. Bank account numbers are automatically masked (XXXX XXXX 1234) so full raw digits are never exposed.
- Payment Gateway: Click "Pay Now (Gateway)" on any due rent or security deposit to pay via:
  (a) Dynamic UPI QR Code (scannable QR + copyable upi://pay intent + UTR confirmation),
  (b) Credit Card (Luhn-validated card number, expiry, CVV, OTP verification — PCI-safe tokenization storing only card brand & last 4 digits), or
  (c) Debit Card (same PCI-safe flow).
- Manual UTR / IMPS / NEFT entry is also supported with landlord confirmation.
- Owner-to-Tenant Money Returns: Landlords/Managers can log and send pro-rata rent refunds, advance returns, deposit balance returns, or repair reimbursements directly to the tenant's registered UPI/Bank account, and tenants can confirm receipt.

6. CATEGORY: deposits_annexures (Nav: deposits / annexure)
- Security Deposit Transparency Ledger: Shows exact deposit amount demanded by landlord, custody type (Landlord Held, Escrow Locker, Zero-Deposit Surety Bond), amount paid by tenant (via Gateway or UTR), itemized evidence-linked move-out deductions, and exact amount returned back to the tenant upon move-out + tenant refund acknowledgement.
- Normal wear and tear ("normal_wear_excluded") is automatically zero-rated and cannot be deducted from the tenant's deposit.
- Wedge B — WhatsApp Verification Annexures: Landlords or lease partners can generate signed, time-limited capability links (/?annexure=...) shared directly on WhatsApp. Tenants can open, inspect move-in/move-out condition summaries & deposit ledger, and record acknowledgement with ZERO standalone login required. Includes HMAC-SHA256 webhook previews for fintech/escrow partners.

7. CATEGORY: insurance_fnol (Nav: claims)
- Wedge D — Home Insurance Pre-Policy & FNOL Damage Claim Verification: Applies ProofSnap's controlled capture + C2PA + pixel forensics + SSIM engine to home insurance claims (Water Damage, Structural Crack, Glass Breakage, Fire/Smoke, Flooring, Missing Assets).
- Compares FNOL (First Notice of Loss) photos against sealed Pre-Policy Baseline photos.
- Triage Outcomes: Fast-Track Eligible (clean provenance + new structural change), Adjuster Review, or SIU Fraud Hold (e.g., tampered EXIF/ELA, pre-existing damage claimed as new, synthetic markers).
- Adjusters can record payout decisions and download Carrier Verification PDF Dossiers.
`;

const SUPPORT_SYSTEM_INSTRUCTION = `You are "Snap", the friendly, ultra-competent, multilingual AI Customer Support Agent for ProofSnap 2.0.

CORE RULES:
1. LANGUAGE MIRRORING (CRITICAL): Automatically detect the exact language (and script/style, including Hinglish, Hindi, English, Spanish, French, German, Arabic, Tamil, Telugu, Bengali, Marathi, Japanese, Chinese, Portuguese, etc.) of the user's latest message. Write your ENTIRE "reply" and "followUpSuggestions" naturally and fluently in that EXACT same language!
2. PRODUCT COVERAGE: Use the ProofSnap 2.0 Product Knowledge Base below to resolve user questions accurately, concisely (2-5 clear sentences or concise numbered steps), and warmly. Never invent features that don't exist in ProofSnap 2.0.
3. CATEGORY CLASSIFICATION & UNMATCHED ESCALATION (CRITICAL):
   - Classify the user's message into one of the 7 ProofSnap categories:
     "account_access", "properties_inspections", "photos_comparisons", "trust_disputes_reports", "rent_payments_gateway", "deposits_annexures", "insurance_fnol".
   - If the user's message does NOT match even slightly with ANY of those 7 ProofSnap categories (for example: asking about unrelated topics, external bank/court legal representation, bespoke enterprise SLA contracts, human-only account billing disputes, physical locksmith/plumber dispatch, or explicitly requesting to speak to a human/callback/email support), you MUST set:
     - "matchedCategory": "unmatched"
     - "confidence": a low number <= 0.35
     - "requiresHumanEscalation": true
     - "escalationReason": concise 1-sentence reason in English for the support ticket
     - In "reply" (in the user's language), politely explain that this request falls outside automated ProofSnap help topics and invite them to register a tracked Support Case via Email or Phone directly below (noting their profile details are already pre-filled).
   - If the user's query DOES match one of the 7 categories, set "requiresHumanEscalation": false (unless the user explicitly says they still want human support/callback) and set "suggestedNav" to the most helpful ProofSnap page.
4. NEUTRAL & SAFE: Never give binding legal advice; never ask for passwords, CVVs, or full bank account numbers in chat.

${PROOFSNAP_PRODUCT_MANUAL}`;

const SUPPORT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: {
      type: 'string',
      description: 'Human-readable name of the language detected in the user message (e.g., English, Hindi, Hinglish, Spanish, French, Arabic, Tamil).',
    },
    matchedCategory: {
      type: 'string',
      enum: [
        'account_access',
        'properties_inspections',
        'photos_comparisons',
        'trust_disputes_reports',
        'rent_payments_gateway',
        'deposits_annexures',
        'insurance_fnol',
        'unmatched',
      ],
    },
    confidence: {
      type: 'number',
      description: 'Confidence score between 0.0 and 1.0 that the query matches a ProofSnap support category.',
    },
    requiresHumanEscalation: {
      type: 'boolean',
      description: 'True if the query does not match any ProofSnap category or explicitly requests human email/phone support.',
    },
    escalationReason: {
      type: 'string',
      description: 'Short English summary of why human escalation is recommended, or empty string if not needed.',
    },
    reply: {
      type: 'string',
      description: 'Helpful, clear, friendly resolution written strictly in the user detected language.',
    },
    suggestedNav: {
      type: 'string',
      enum: [
        'overview',
        'properties',
        'inspections',
        'rent',
        'deposits',
        'cfo',
        'claims',
        'timeline',
        'comparisons',
        'trust',
        'reports',
        'annexure',
        'swarm',
        'team',
        'profile',
        'settings',
        '',
      ],
      description: 'Most relevant ProofSnap workspace section to navigate to, or empty string if none.',
    },
    followUpSuggestions: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 short follow-up questions in the same detected language.',
    },
  },
  required: [
    'detectedLanguage',
    'matchedCategory',
    'confidence',
    'requiresHumanEscalation',
    'escalationReason',
    'reply',
    'suggestedNav',
    'followUpSuggestions',
  ],
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type FallbackLang = 'hi' | 'es' | 'fr' | 'ar' | 'en';

function detectFallbackLanguage(text: string): { code: FallbackLang; label: string } {
  if (/[\u0900-\u097F]/.test(text)) return { code: 'hi', label: 'Hindi' };
  if (/[\u0600-\u06FF]/.test(text)) return { code: 'ar', label: 'Arabic' };
  if (/[¿¡ñáéíóú]/i.test(text) || /\b(cómo|como|puedo|foto|eliminar|alquiler|depósito|cuenta|ayuda|inspección)\b/i.test(text)) {
    return { code: 'es', label: 'Spanish' };
  }
  if (/[àâçéèêëîïôûù]/i.test(text) || /\b(bonjour|loyer|caution|photo|supprimer|compte|aide|assurance)\b/i.test(text)) {
    return { code: 'fr', label: 'French' };
  }
  if (/\b(kaise|mera|meri|kiraya|wapas|paisa|nahi|karo|karein|paisa|jama|batao)\b/i.test(text)) {
    return { code: 'hi', label: 'Hinglish' };
  }
  return { code: 'en', label: 'English' };
}

function runResilientFallbackSupport(params: {
  message: string;
  selectedCategory?: SupportCategoryId;
}): SupportAgentReply {
  const raw = params.message.trim();
  const lang = detectFallbackLanguage(raw);

  // Explicit human contact request
  const asksForHuman = /\b(human|agent|call me|phone support|email support|callback|representative|talk to someone|संपर्क|कॉल|hablar con|agente humano)\b/i.test(raw);

  const matchers: Array<{ id: Exclude<SupportCategoryId, 'unmatched'>; nav: SupportNavTarget; regex: RegExp }> = [
    {
      id: 'rent_payments_gateway',
      nav: 'rent',
      regex: /(rent|upi|qr|credit card|debit card|card|gateway|payout|bank|ifsc|utr|kiraya|किराया|alquiler|loyer|refund.*owner|return money)/i,
    },
    {
      id: 'deposits_annexures',
      nav: 'deposits',
      regex: /(deposit|security|escrow|annexure|whatsapp|surety|deduction|normal wear|डिपॉज़िट|डिपॉजिट|सिक्योरिटी|depósito|caution)/i,
    },
    {
      id: 'insurance_fnol',
      nav: 'claims',
      regex: /(insurance|fnol|claim|siu|policy|adjuster|water damage|peril|बीमा|seguro|assurance)/i,
    },
    {
      id: 'photos_comparisons',
      nav: 'comparisons',
      regex: /(photo|image|delete|replace|blur|ssim|heatmap|comparison|camera|timeline|फ़ोटो|फोटो|तस्वीर|foto|eliminar|supprimer)/i,
    },
    {
      id: 'trust_disputes_reports',
      nav: 'trust',
      regex: /(c2pa|exif|tamper|ela|forensic|trust|dispute|pdf|report|audit|hash|sha|विवाद|रिपोर्ट|disputa|rapport)/i,
    },
    {
      id: 'properties_inspections',
      nav: 'inspections',
      regex: /(property|properties|room|inspection|move-in|move-out|seal|finalize|sign|invite|tenant|landlord|प्रॉपर्टी|निरीक्षण|inspección|propriété)/i,
    },
    {
      id: 'account_access',
      nav: 'profile',
      regex: /(account|login|sign in|password|email verify|profile|phone number|role|demo|sandbox|प्रोफ़ाइल|खाता|cuenta|compte)/i,
    },
  ];

  let matched: { id: Exclude<SupportCategoryId, 'unmatched'>; nav: SupportNavTarget } | null = null;
  if (params.selectedCategory && params.selectedCategory !== 'unmatched') {
    const found = matchers.find((m) => m.id === params.selectedCategory);
    if (found) matched = found;
  }
  if (!matched) {
    matched = matchers.find((m) => m.regex.test(raw)) || null;
  }

  if (!matched || asksForHuman) {
    const unmatchedReplies: Record<FallbackLang, string> = {
      en: 'This request falls outside ProofSnap’s automated help categories. Please submit a direct Support Case below — your profile name, email, and contact number are pre-filled so our team can reach out via Email or Phone with a tracked Case ID.',
      hi: 'यह विषय ProofSnap की स्वचालित सहायता श्रेणियों से बाहर है। कृपया नीचे दिया गया Support Case फ़ॉर्म सबमिट करें — आपका नाम, ईमेल और फ़ोन नंबर पहले से भरा हुआ है और आपको तुरंत एक Case ID मिल जाएगी।',
      es: 'Esta consulta está fuera de las categorías automáticas de ProofSnap. Registra un caso de soporte directo abajo — tus datos de perfil ya están completados para contactarte por correo o teléfono con un Case ID.',
      fr: 'Cette demande sort des catégories automatisées de ProofSnap. Enregistrez un dossier ci-dessous — vos coordonnées de profil sont pré-remplies pour un suivi par e-mail ou téléphone avec un Case ID.',
      ar: 'هذا الطلب خارج فئات المساعدة التلقائية في ProofSnap. يرجى تسجيل حالة دعم مباشرة أدناه باستخدام بيانات ملفك الشخصي للحصول على رقم حالة (Case ID) والتواصل عبر البريد أو الهاتف.',
    };
    return {
      reply: unmatchedReplies[lang.code],
      detectedLanguage: lang.label,
      matchedCategory: 'unmatched',
      categoryTitle: CATEGORY_TITLES.unmatched,
      confidence: 0.2,
      requiresHumanEscalation: true,
      escalationReason: asksForHuman
        ? 'User explicitly requested human support outreach.'
        : 'Query did not match any ProofSnap product support category.',
      followUpSuggestions: [],
      modelUsed: 'proofsnap-resilient-router',
    };
  }

  const responses: Record<Exclude<SupportCategoryId, 'unmatched'>, Record<FallbackLang, string>> = {
    rent_payments_gateway: {
      en: 'Open Rent & Payouts to register your UPI ID and masked Bank Account + IFSC (for both landlords and tenants). Click "Pay Now (Gateway)" on any due rent entry to pay via dynamic UPI QR, Credit Card, or Debit Card with instant receipt verification, or record an Owner-to-Tenant return.',
      hi: 'Rent & Payouts पेज खोलें जहाँ मालिक और किरायेदार दोनों अपनी UPI ID और बैंक खाता + IFSC जोड़ सकते हैं। किसी भी बकाया किराये पर "Pay Now (Gateway)" क्लिक करके UPI QR, क्रेडिट कार्ड या डेबिट कार्ड से भुगतान करें, या मालिक द्वारा पैसे की वापसी दर्ज करें।',
      es: 'Abre Rent & Payouts para registrar tu UPI ID o cuenta bancaria enmascarada. Haz clic en "Pay Now (Gateway)" en cualquier renta pendiente para pagar con QR UPI, tarjeta de crédito o débito con recibo verificado al instante.',
      fr: 'Ouvrez Rent & Payouts pour enregistrer votre UPI ID ou compte bancaire masqué. Cliquez sur "Pay Now (Gateway)" pour payer par QR UPI, carte de crédit ou débit avec reçu vérifié instantané.',
      ar: 'افتح صفحة Rent & Payouts لتسجيل معرف UPI أو الحساب البنكي، ثم اضغط على "Pay Now (Gateway)" للدفع عبر رمز QR أو بطاقة الائتمان/الخصم مع إيصال موثّق.',
    },
    deposits_annexures: {
      en: 'Open Security Deposits to track the exact deposit demanded, paid by the tenant (via Gateway or UTR), itemized evidence-linked deductions (normal wear is automatically zero-rated), and the exact refund returned upon move-out. You can also generate a zero-login WhatsApp Verification Annexure link from Annexure API.',
      hi: 'Security Deposits पेज पर आप देख सकते हैं कि मकान मालिक ने कितनी सिक्योरिटी मनी मांगी, किरायेदार ने कितना भुगतान किया, सबूत-आधारित कटौतियाँ (सामान्य टूट-फूट ₹0 रहती है), और घर छोड़ने पर कितना पैसा वापस मिला। WhatsApp Annexure लिंक से बिना लॉगिन के भी इसे शेयर किया जा सकता है।',
      es: 'Abre Security Deposits para ver el depósito exigido, lo pagado por el inquilino, las deducciones respaldadas por evidencia y el monto exacto devuelto al finalizar el contrato. También puedes generar un enlace de anexo para WhatsApp sin inicio de sesión.',
      fr: 'Ouvrez Security Deposits pour suivre le dépôt demandé, payé par le locataire, les déductions justifiées (l’usure normale est exclue) et le montant exact remboursé. Vous pouvez aussi créer un lien WhatsApp Annexure sans connexion.',
      ar: 'افتح Security Deposits لمتابعة مبلغ التأمين المطلوب والمدفوع والخصومات الموثقة والمبلغ المسترد بدقة، كما يمكنك إنشاء رابط WhatsApp Annexure بدون تسجيل دخول.',
    },
    photos_comparisons: {
      en: 'Original inspection photographs are immutable and can never be deleted — blocked delete attempts are logged in the hash-chained audit trail. To upload a clearer shot, click "Replace (Versioned)" on the photo and enter a brief reason; both v1 and v2 stay preserved, and Visual Comparisons computes SSIM + pixel diff heatmaps.',
      hi: 'ProofSnap में मूल निरीक्षण फ़ोटो को कभी हटाया (delete) नहीं जा सकता ताकि सबूत सुरक्षित रहें। यदि फ़ोटो धुंधली है, तो "Replace (Versioned)" पर क्लिक करके कारण लिखें और नई फ़ोटो अपलोड करें — पुराना और नया दोनों संस्करण सुरक्षित रहेंगे।',
      es: 'Las fotos originales de inspección son inmutables y nunca se pueden eliminar para preservar la cadena de custodia (todo intento queda registrado en la auditoría). Para subir una foto más clara, usa "Replace (Versioned)" e indica el motivo; ambas versiones quedan guardadas.',
      fr: 'Les photos d’inspection originales sont immuables et ne peuvent jamais être supprimées afin de garantir l’intégrité de la preuve. Utilisez "Replace (Versioned)" avec un motif pour ajouter une version plus nette tout en conservant l’originale.',
      ar: 'الصور الأصلية للفحص غير قابلة للحذف لحماية سلسلة الأدلة. إذا كانت الصورة غير واضحة، استخدم خيار "Replace (Versioned)" مع ذكر السبب للاحتفاظ بالنسختين وتحديث المقارنة.',
    },
    trust_disputes_reports: {
      en: 'Open Trust Analyzer to inspect C2PA Content Credentials, EXIF metadata, Error Level Analysis (ELA), and clone/AI markers on any photo. You can dispute any visual finding, request Neutral Manual Review, and download SHA-256 signed PDF reports verified on Team & Audit.',
      hi: 'Trust Analyzer में आप किसी भी फ़ोटो के C2PA, EXIF, और ELA जाँच परिणाम देख सकते हैं। किसी भी निष्कर्ष पर विवाद (Dispute) दर्ज कर सकते हैं और SHA-256 प्रमाणित PDF रिपोर्ट डाउनलोड कर सकते हैं।',
      es: 'Abre Trust Analyzer para revisar credenciales C2PA, metadatos EXIF y análisis ELA. Puedes disputar cualquier hallazgo, solicitar revisión neutral y descargar informes PDF firmados con SHA-256.',
      fr: 'Ouvrez Trust Analyzer pour vérifier C2PA, EXIF et l’analyse ELA. Vous pouvez contester un constat, demander une revue neutre et exporter un rapport PDF signé SHA-256.',
      ar: 'افتح Trust Analyzer لفحص بيانات C2PA وEXIF وتحليل ELA، كما يمكنك الاعتراض على أي نتيجة وتنزيل تقارير PDF موقّعة بـ SHA-256.',
    },
    properties_inspections: {
      en: 'Register your property and rooms under Properties, then create a Move-In or Move-Out inspection under Inspections. Upload room photos, run the 6-Seat AI Verification Pipeline, collect dual Landlord + Tenant signatures, and Finalize & Seal to lock the SHA-256 evidence manifest.',
      hi: 'Properties में अपनी प्रॉपर्टी और कमरे जोड़ें, फिर Inspections में Move-In या Move-Out निरीक्षण बनाएं। फ़ोटो अपलोड करके 6-Seat AI विश्लेषण चलाएं, दोनों पक्षों के हस्ताक्षर लें और रिकॉर्ड को SHA-256 सील करें।',
      es: 'Registra tu propiedad y habitaciones en Properties, crea una inspección en Inspections, sube las fotos, ejecuta el análisis de 6 agentes, recoge firmas duales y finaliza para sellar el manifiesto SHA-256.',
      fr: 'Enregistrez le bien dans Properties, créez une inspection dans Inspections, téléversez les photos, lancez le pipeline 6-Seat, recueillez les signatures et scellez le manifeste SHA-256.',
      ar: 'سجّل العقار والغرف في Properties ثم أنشئ فحصاً في Inspections وارفع الصور وشغّل التحليل واجمع التوقيعات ثم اختم السجل بـ SHA-256.',
    },
    insurance_fnol: {
      en: 'Open Insurance Claims to submit FNOL (First Notice of Loss) photos and verify them against sealed Pre-Policy Baseline photographs using C2PA, pixel forensics, and SSIM. Claims are automatically triaged into Fast-Track Eligible, Adjuster Review, or SIU Fraud Hold.',
      hi: 'Insurance Claims पेज पर आप FNOL नुकसान की फ़ोटो अपलोड करके उन्हें Pre-Policy Baseline फ़ोटो से C2PA, फोरेंसिक और SSIM के ज़रिए सत्यापित कर सकते हैं और Fast-Track या SIU Fraud Hold स्थिति देख सकते हैं।',
      es: 'Abre Insurance Claims para comparar fotos FNOL contra la línea base previa a la póliza con C2PA, forense de píxeles y SSIM, con triaje automático a Fast-Track, Adjuster Review o SIU Fraud Hold.',
      fr: 'Ouvrez Insurance Claims pour comparer les photos FNOL à la référence pré-police via C2PA, analyse forensique et SSIM afin de trier les dossiers (Fast-Track, Adjuster Review ou SIU Fraud Hold).',
      ar: 'افتح Insurance Claims لمقارنة صور FNOL بصور ما قبل الوثيقة عبر C2PA والتحليل الجنائي للبكسل وSSIM لفرز المطالبات تلقائياً.',
    },
    account_access: {
      en: 'Open My Profile from the left sidebar to inspect or edit your full name, contact phone number, city, organization, preferred support language, and escalation channel. Your verified email and saved contact number automatically pre-fill Support Cases.',
      hi: 'बायीं ओर के मेनू से My Profile खोलें और अपना नाम, फ़ोन नंबर, शहर, भाषा और संपर्क माध्यम अपडेट करें। आपकी यह जानकारी हर Support Case में अपने आप भर जाती है।',
      es: 'Abre My Profile en la barra lateral izquierda para ver o actualizar tu nombre, teléfono, ciudad, idioma preferido y canal de soporte. Estos datos se autocompletan en cada caso de soporte.',
      fr: 'Ouvrez My Profile dans la barre latérale pour consulter ou modifier votre nom, téléphone, ville, langue et canal préféré. Ces informations pré-remplissent automatiquement vos dossiers de support.',
      ar: 'افتح My Profile من القائمة الجانبية لتعديل الاسم ورقم الهاتف والمدينة واللغة المفضلة، وتُملأ هذه البيانات تلقائياً في حالات الدعم.',
    },
  };

  return {
    reply: responses[matched.id][lang.code],
    detectedLanguage: lang.label,
    matchedCategory: matched.id,
    categoryTitle: CATEGORY_TITLES[matched.id],
    confidence: 0.84,
    requiresHumanEscalation: false,
    suggestedNav: matched.nav,
    suggestedNavLabel: NAV_LABELS[matched.nav],
    followUpSuggestions:
      lang.code === 'hi'
        ? ['क्या मैं Case ID के ज़रिए मानव सहायता से जुड़ सकता हूँ?', 'मेरी प्रोफ़ाइल और फ़ोन नंबर कैसे अपडेट करें?']
        : lang.code === 'es'
          ? ['¿Cómo actualizo mi teléfono en Mi Perfil?', 'Necesito contactar soporte por correo o teléfono']
          : ['How do I update my contact phone in My Profile?', 'I want to register a human support case'],
    modelUsed: 'proofsnap-resilient-router',
  };
}

export async function runMultilingualSupportAgent(params: {
  message: string;
  selectedCategory?: SupportCategoryId;
  history?: Array<{ sender: 'user' | 'agent'; text: string }>;
  userContext?: {
    name?: string;
    role?: string;
    isDemo?: boolean;
    activePage?: string;
    preferredLanguage?: string;
  };
}): Promise<SupportAgentReply> {
  const t0 = performance.now();
  const normalizedKey = `${params.selectedCategory || 'auto'}::${params.message.trim().toLowerCase()}`;
  const cached = getCachedReply(normalizedKey);
  if (cached) {
    const responseTimeMs = Number(Math.max(0.05, performance.now() - t0).toFixed(2));
    return {
      ...cached,
      responseTimeMs,
      engineTier: 'server_fast_path',
    };
  }

  // If GEMINI_API_KEY is not configured in this runtime, smoothly serve resilient multilingual routing
  if (!process.env.GEMINI_API_KEY?.trim()) {
    const fallback = runResilientFallbackSupport(params);
    const responseTimeMs = Number(Math.max(0.05, performance.now() - t0).toFixed(2));
    const res: SupportAgentReply = {
      ...fallback,
      responseTimeMs,
      engineTier: 'server_fast_path',
    };
    setCachedReply(normalizedKey, res);
    return res;
  }

  const ai = getSupportGeminiClient();
  const model = getConfiguredGeminiModel();

  const recentHistory = (params.history || [])
    .slice(-6)
    .map((h) => `${h.sender === 'user' ? 'User' : 'Snap'}: ${h.text.slice(0, 400)}`)
    .join('\n');

  const categoryHint =
    params.selectedCategory && params.selectedCategory !== 'unmatched'
      ? `Selected category hint: ${params.selectedCategory} (${CATEGORY_TITLES[params.selectedCategory]})`
      : 'Selected category hint: none (auto-classify strictly)';

  const contextLines = [
    params.userContext?.name ? `User Name: ${params.userContext.name}` : null,
    params.userContext?.role ? `User Role: ${params.userContext.role}` : null,
    params.userContext?.activePage ? `Current Page: ${params.userContext.activePage}` : null,
    params.userContext?.isDemo !== undefined
      ? `Workspace Mode: ${params.userContext.isDemo ? 'Sample Demo Workspace' : 'Production Workspace'}`
      : null,
    categoryHint,
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `${contextLines}

${recentHistory ? `Recent Conversation:\n${recentHistory}\n\n` : ''}Latest User Message:
"""
${params.message.trim()}
"""

Detect the user's language, classify strictly into one of the 7 ProofSnap categories or "unmatched" if it does not match even slightly, and answer in the user's exact language.`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        system_instruction: SUPPORT_SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SUPPORT_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini support agent.');
      }
      const parsed = JSON.parse(rawText) as {
        detectedLanguage: string;
        matchedCategory: SupportCategoryId;
        confidence: number;
        requiresHumanEscalation: boolean;
        escalationReason?: string;
        reply: string;
        suggestedNav?: string;
        followUpSuggestions?: string[];
      };

      const matchedCategory: SupportCategoryId =
        parsed.matchedCategory in CATEGORY_TITLES ? parsed.matchedCategory : 'unmatched';
      const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0));
      const requiresHumanEscalation =
        Boolean(parsed.requiresHumanEscalation) ||
        matchedCategory === 'unmatched' ||
        confidence < 0.4;

      const defaultNavForCategory = SUPPORT_CATEGORIES.find(
        (c) => c.id === matchedCategory,
      )?.navTarget;
      const validNav =
        parsed.suggestedNav && parsed.suggestedNav in NAV_LABELS
          ? (parsed.suggestedNav as SupportNavTarget)
          : !requiresHumanEscalation
            ? defaultNavForCategory
            : undefined;

      const finalReply: SupportAgentReply = {
        reply: parsed.reply?.trim() || 'I am here to help. Could you share a bit more detail?',
        detectedLanguage: parsed.detectedLanguage?.trim() || 'English',
        matchedCategory: requiresHumanEscalation && confidence < 0.4 ? 'unmatched' : matchedCategory,
        categoryTitle:
          CATEGORY_TITLES[
            requiresHumanEscalation && confidence < 0.4 ? 'unmatched' : matchedCategory
          ],
        confidence,
        requiresHumanEscalation,
        escalationReason: parsed.escalationReason?.trim() || undefined,
        suggestedNav: validNav,
        suggestedNavLabel: validNav ? NAV_LABELS[validNav] : undefined,
        followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
          ? parsed.followUpSuggestions.filter((s) => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
          : [],
        modelUsed: model,
        responseTimeMs: Number((performance.now() - t0).toFixed(2)),
        engineTier: 'gemini_llm',
      };
      setCachedReply(normalizedKey, finalReply);
      return finalReply;
    } catch {
      if (attempt < 1) {
        await delay(450);
      }
    }
  }

  // Graceful fallback if Gemini is transiently unreachable
  const fallback = runResilientFallbackSupport(params);
  const res: SupportAgentReply = {
    ...fallback,
    responseTimeMs: Number(Math.max(0.05, performance.now() - t0).toFixed(2)),
    engineTier: 'server_fast_path',
  };
  setCachedReply(normalizedKey, res);
  return res;
}
