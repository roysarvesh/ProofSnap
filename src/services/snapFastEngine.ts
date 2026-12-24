import type {
  SupportAgentReply,
  SupportCategoryId,
  SupportNavTarget,
} from '../types/domain';

type FastLangCode = 'en' | 'hi' | 'hinglish' | 'es' | 'fr' | 'ar' | 'de' | 'pt';

interface FastTopicSpec {
  id: string;
  category: Exclude<SupportCategoryId, 'unmatched'>;
  categoryTitle: string;
  nav: SupportNavTarget;
  navLabel: string;
  keywords: string[];
  replies: Record<FastLangCode, string>;
  followUps: Record<'en' | 'hi' | 'es' | 'fr', string[]>;
}

const HUMAN_ESCALATION_TERMS = [
  'human',
  'call me',
  'callback',
  'phone support',
  'email support',
  'representative',
  'talk to someone',
  'speak to agent',
  'customer care',
  'support case',
  'संपर्क',
  'कॉल',
  'hablar con',
  'agente humano',
  'parler à un humain',
  'التواصل مع موظف',
];

const FAST_TOPICS: FastTopicSpec[] = [
  {
    id: 'agentic_cfo_stripe',
    category: 'rent_payments_gateway',
    categoryTitle: 'Agentic CFO & Stripe Treasury',
    nav: 'cfo',
    navLabel: 'Open Agentic CFO',
    keywords: [
      'cfo',
      'agentic cfo',
      'stripe',
      'cfo_key',
      'cashflow',
      'forecast',
      'noi',
      'treasury',
      'reconciliation',
      'radar',
      'connect',
      'billing',
      'revenue recognition',
      'sigma',
      'fx',
      'payouts',
      'balance',
    ],
    replies: {
      en: 'Open Agentic CFO to view live Stripe balance, charges, payouts, and dispute telemetry connected via your CFO_KEY alongside ProofSnap ledgers. Five specialized CFO sub-agents run in parallel (Treasury & Liquidity, Stripe Reconciliation, 30/60/90-Day NOI Cashflow Forecast, Escrow & Tax Compliance, and Stripe Product Strategist recommending Connect, Billing, Treasury, Radar, Tax, Revenue Recognition, and Sigma).',
      hi: 'Agentic CFO पेज खोलें जहाँ आपकी CFO_KEY के माध्यम से लाइव Stripe बैलेंस, भुगतान, पेआउट और Cashflow पूर्वानुमान दिखता है। पाँच विशेषज्ञ CFO सब-एजेंट (Treasury, Reconciliation, 30/60/90-दिन NOI Forecast, Tax/Escrow और Stripe Product Strategist) एक साथ विश्लेषण करते हैं।',
      hinglish: 'Agentic CFO page open karein — wahan aapki CFO_KEY ke through live Stripe balance, charges, payouts aur 30/60/90-day NOI cashflow forecast dikhta hai. 5 specialized CFO sub-agents parallel mein run hote hain aur 7 Stripe products (Connect, Billing, Treasury, Radar, Tax, RevRec, Sigma) recommend karte hain.',
      es: 'Abre Agentic CFO para ver saldo, cobros y pagos de Stripe conectados mediante tu CFO_KEY junto al libro de ProofSnap. Cinco subagentes financieros calculan liquidez, conciliación, pronóstico NOI a 30/60/90 días y los 7 productos Stripe recomendados.',
      fr: 'Ouvrez Agentic CFO pour consulter votre solde, paiements et virements Stripe via CFO_KEY ainsi que les 5 sous-agents CFO (Trésorerie, Réconciliation, Prévision NOI 30/60/90 jours, Conformité fiscale et Stratège Stripe).',
      ar: 'افتح صفحة Agentic CFO لعرض رصيد ومعاملات Stripe المباشرة عبر CFO_KEY مع 5 وكلاء ماليين متخصصين لتوقع التدفق النقدي لمدة 30/60/90 يوماً وتوصيات منتجات Stripe السبعة.',
      de: 'Öffnen Sie Agentic CFO, um Live-Stripe-Salden, Zahlungen und Auszahlungen über Ihren CFO_KEY samt 30/60/90-Tage-NOI-Cashflow-Prognose und 5 parallelen CFO-Subagenten einzusehen.',
      pt: 'Abra Agentic CFO para acompanhar saldos e pagamentos ao vivo da Stripe via CFO_KEY com 5 subagentes financeiros e projeção de fluxo de caixa NOI de 30/60/90 dias.',
    },
    followUps: {
      en: ['Which Stripe products should I plug in first?', 'How do I pay rent with UPI QR or Card?'],
      hi: ['कौन से Stripe प्रोडक्ट्स पहले जोड़ने चाहिए?', 'UPI QR या कार्ड से किराया कैसे भरें?'],
      es: ['¿Qué productos de Stripe conviene activar primero?', '¿Cómo pago el alquiler con tarjeta?'],
      fr: ['Quels produits Stripe activer en priorité ?', 'Comment payer le loyer par carte ?'],
    },
  },
  {
    id: 'rent_payments_gateway',
    category: 'rent_payments_gateway',
    categoryTitle: 'Rent Payments, Gateway & Payouts',
    nav: 'rent',
    navLabel: 'Open Rent & Payouts',
    keywords: [
      'rent',
      'upi',
      'qr',
      'credit card',
      'debit card',
      'card',
      'gateway',
      'payout',
      'bank',
      'ifsc',
      'iban',
      'swift',
      'utr',
      'kiraya',
      'किराया',
      'alquiler',
      'loyer',
      'return money',
      'owner return',
      'refund',
      'reimbursement',
      'advance return',
      'pay rent',
    ],
    replies: {
      en: 'Open Rent & Payouts to register your UPI ID and masked Bank Account + IFSC/IBAN/SWIFT (for both landowners and tenants). Click "Pay Now (Gateway)" on any due rent entry to pay via Stripe Checkout, dynamic UPI QR, Credit Card, or Debit Card with SHA-256 receipt verification, or log an Owner-to-Tenant return directly.',
      hi: 'Rent & Payouts पेज खोलें जहाँ मकान मालिक और किरायेदार दोनों अपनी UPI ID और बैंक खाता + IFSC सुरक्षित (masked) रूप में जोड़ सकते हैं। किसी भी बकाया किराये पर "Pay Now (Gateway)" से Stripe, UPI QR, क्रेडिट या डेबिट कार्ड से भुगतान करें, या मालिक द्वारा किरायेदार को पैसे की वापसी दर्ज करें।',
      hinglish: 'Rent & Payouts page kholein — wahan landlord aur tenant dono apni UPI ID aur masked Bank Account + IFSC save kar sakte hain. Due rent par "Pay Now (Gateway)" click karke Stripe, UPI QR, Credit ya Debit Card se instant pay karein, ya Owner-to-Tenant return record karein.',
      es: 'Abre Rent & Payouts para registrar tu UPI ID o cuenta bancaria enmascarada (IBAN/SWIFT/IFSC). Haz clic en "Pay Now (Gateway)" para pagar con Stripe, QR UPI, tarjeta de crédito o débito con recibo verificado.',
      fr: 'Ouvrez Rent & Payouts pour enregistrer votre UPI ID ou compte bancaire masqué (IBAN/SWIFT). Cliquez sur "Pay Now (Gateway)" pour régler via Stripe, QR UPI ou carte bancaire avec reçu vérifié.',
      ar: 'افتح Rent & Payouts لتسجيل معرف UPI أو الحساب البنكي (IBAN/SWIFT) ثم اضغط على "Pay Now (Gateway)" للدفع عبر Stripe أو QR أو بطاقة ائتمان/خصم مع إيصال موثق.',
      de: 'Öffnen Sie Rent & Payouts, um Ihre maskierte Bankverbindung (IBAN/SWIFT/UPI) zu hinterlegen und Miete per Stripe, Karte oder UPI QR zu bezahlen.',
      pt: 'Abra Rent & Payouts para cadastrar sua conta bancária mascarada ou UPI e pagar o aluguel via Stripe, cartão ou QR com recibo verificado.',
    },
    followUps: {
      en: ['How does the Agentic CFO track these payments?', 'How does a landlord return money to a tenant?'],
      hi: ['Agentic CFO इन भुगतानों का विश्लेषण कैसे करता है?', 'मकान मालिक किरायेदार को पैसे वापस कैसे भेजें?'],
      es: ['¿Cómo analiza el Agentic CFO estos pagos?', '¿Cómo devuelve dinero el propietario?'],
      fr: ['Comment l’Agentic CFO suit-il ces paiements ?', 'Comment le propriétaire rembourse-t-il le locataire ?'],
    },
  },
  {
    id: 'deposits_annexures',
    category: 'deposits_annexures',
    categoryTitle: 'Security Deposits & WhatsApp Annexures',
    nav: 'deposits',
    navLabel: 'Open Security Deposits',
    keywords: [
      'deposit',
      'security',
      'escrow',
      'annexure',
      'whatsapp',
      'surety',
      'deduction',
      'normal wear',
      'डिपॉज़िट',
      'डिपॉजिट',
      'सिक्योरिटी',
      'depósito',
      'caution',
      'kaution',
      'fiança',
      'التأمين',
    ],
    replies: {
      en: 'Open Security Deposits to track the exact deposit demanded, paid by the tenant, itemized evidence-linked move-out deductions (normal wear and tear is automatically zero-rated and non-deductible), and exact move-out refunds. You can also share a zero-login WhatsApp Verification Annexure link from Annexure API.',
      hi: 'Security Deposits पेज पर आप देख सकते हैं कि कितनी सिक्योरिटी मनी मांगी गई, किरायेदार ने कितना भुगतान किया, सबूत-आधारित कटौतियाँ (सामान्य टूट-फूट ₹0 रहती है), और घर छोड़ने पर कितना पैसा वापस मिला। WhatsApp Annexure लिंक बिना लॉगिन के साझा किया जा सकता है।',
      hinglish: 'Security Deposits page par aap demanded deposit, tenant payment, evidence-linked deductions (normal wear & tear automatically ₹0 rehta hai) aur exact move-out refund track kar sakte hain. WhatsApp Verification Annexure link bina login ke share kar sakte hain.',
      es: 'Abre Security Deposits para revisar el depósito exigido, pagado, las deducciones justificadas (el desgaste normal queda en 0) y el reembolso final. También puedes compartir un enlace WhatsApp Annexure sin inicio de sesión.',
      fr: 'Ouvrez Security Deposits pour suivre le dépôt exigé, payé, les déductions appuyées par preuves (l’usure normale est exclue) et le remboursement final, ou partager un lien WhatsApp Annexure sans connexion.',
      ar: 'افتح Security Deposits لمتابعة مبلغ التأمين والخصومات المدعومة بالأدلة (الاستهلاك الطبيعي مستثنى تلقائياً) والمبلغ المسترد، أو مشاركة رابط WhatsApp Annexure بدون تسجيل دخول.',
      de: 'Öffnen Sie Security Deposits, um Kautionen, belegbasierte Abzüge (normale Abnutzung ist automatisch ausgeschlossen) und Rückzahlungen transparent zu verfolgen.',
      pt: 'Abra Security Deposits para acompanhar cauções, deduções com evidência (desgaste normal é zerado automaticamente) e devoluções.',
    },
    followUps: {
      en: ['How do WhatsApp Annexure links work?', 'How do I dispute an unfair deduction?'],
      hi: ['WhatsApp Annexure लिंक बिना लॉगिन कैसे काम करता है?', 'गलत कटौती पर विवाद कैसे दर्ज करें?'],
      es: ['¿Cómo funcionan los enlaces de WhatsApp?', '¿Cómo disputo una deducción?'],
      fr: ['Comment fonctionnent les liens WhatsApp ?', 'Comment contester une déduction ?'],
    },
  },
  {
    id: 'trust_disputes_reports',
    category: 'trust_disputes_reports',
    categoryTitle: 'Image Trust, AI Detection & Mobile PDFs',
    nav: 'trust',
    navLabel: 'Open Trust Analyzer',
    keywords: [
      'ai image',
      'ai generated',
      'fake photo',
      'midjourney',
      'dall-e',
      'stable diffusion',
      'flux',
      'synthid',
      'c2pa',
      'exif',
      'ela',
      'prnu',
      'tamper',
      'forensic',
      'trust',
      'dispute',
      'pdf',
      'report',
      'mobile pdf',
      'phone',
      'audit',
      'hash',
      'sha',
      'विवाद',
      'रिपोर्ट',
      'disputa',
      'rapport',
    ],
    replies: {
      en: 'Open Trust Analyzer to test any photo for AI-generation and tampering: ProofSnap checks C2PA credentials, 9+ AI generator headers (Midjourney, DALL-E, Flux, Stable Diffusion/ComfyUI, Imagen/SynthID), AND metadata-stripped pixel ML forensics (Laplacian spectral roll-off, PRNU sensor noise floor, chroma correlation, ELA & copy-move). For mobile-friendly SHA-256 PDF reports, open Reports and tap "Preview" for a phone-optimized viewer or "Download PDF".',
      hi: 'Trust Analyzer में आप किसी भी फ़ोटो पर AI-जनरेशन और छेड़छाड़ की जाँच कर सकते हैं: यह C2PA, AI हेडर (Midjourney, DALL-E, Flux, Stable Diffusion) और मेटाडेटा हटे होने पर भी ML पिक्सेल फोरेंसिक (PRNU सेंसर नॉइज़, ELA, स्पेक्ट्रल रोल-ऑफ) जाँचता है। मोबाइल पर साफ PDF देखने के लिए Reports में "Preview" या "Download PDF" टैप करें।',
      hinglish: 'Trust Analyzer mein aap kisi bhi photo par AI-image detection aur tamper forensics run kar sakte hain — yeh C2PA, AI metadata headers aur WhatsApp se stripped EXIF wali AI images ko bhi PRNU noise-floor + spectral ML signals se detect karta hai. Mobile par readable PDF ke liye Reports page par "Preview" tap karein.',
      es: 'Abre Trust Analyzer para detectar imágenes generadas por IA o manipuladas mediante C2PA, cabeceras de generadores y señales forenses de píxeles (ELA, ruido de sensor PRNU y espectro). En Reports, pulsa "Preview" para ver informes PDF optimizados para móvil.',
      fr: 'Ouvrez Trust Analyzer pour détecter les images générées par IA ou retouchées via C2PA, métadonnées et analyse forensique des pixels (ELA, bruit PRNU, spectre). Dans Reports, touchez « Preview » pour lire vos rapports PDF sur mobile.',
      ar: 'افتح Trust Analyzer لفحص الصور بالذكاء الاصطناعي والتلاعب عبر C2PA وتحليل البكسل (ELA وضوضاء المستشعر PRNU). ولعرض تقارير PDF بوضوح على الهاتف، افتح Reports واضغط Preview.',
      de: 'Öffnen Sie Trust Analyzer für KI-Bilderkennung und Manipulationsforensik (C2PA, ELA, PRNU-Sensorrauschen). Unter Reports bietet „Preview“ eine mobiloptimierte PDF-Ansicht.',
      pt: 'Abra Trust Analyzer para detectar imagens geradas por IA ou adulteradas via C2PA, ELA e ruído de sensor PRNU. Em Reports, toque em "Preview" para visualizar relatórios PDF no celular.',
    },
    followUps: {
      en: ['Open mobile-friendly PDF Reports', 'How do the 6 CV comparison sub-agents work?'],
      hi: ['मोबाइल PDF रिपोर्ट कैसे डाउनलोड करें?', '6 CV तुलना सब-एजेंट कैसे काम करते हैं?'],
      es: ['¿Cómo descargo un informe PDF verificado?', '¿Cómo funcionan los subagentes de comparación?'],
      fr: ['Comment télécharger un rapport PDF vérifié ?', 'Comment fonctionnent les sous-agents visuels ?'],
    },
  },
  {
    id: 'photos_comparisons',
    category: 'photos_comparisons',
    categoryTitle: 'Photos, Quality & CV Comparison Sub-Agents',
    nav: 'comparisons',
    navLabel: 'Open Visual Comparisons',
    keywords: [
      'photo',
      'image',
      'delete',
      'replace',
      'versioned',
      'blur',
      'retake',
      'ssim',
      'heatmap',
      'comparison',
      'compare',
      'sub-agent',
      'subagent',
      'camera',
      'timeline',
      'फ़ोटो',
      'फोटो',
      'तस्वीर',
      'foto',
      'eliminar',
      'supprimer',
      'حذف',
    ],
    replies: {
      en: 'Original inspection photographs are immutable and can never be deleted (blocked delete attempts are logged in the hash-chained audit trail). Use "Replace (Versioned)" with a brief reason to upload a sharper shot while preserving v1. Every before/after pair is analyzed by 6 auditable CV/ML Sub-Agents: Geometry Alignment, Photometric Illumination, Windowed SSIM Diff, Damage ROI Clusterer, AI-Synthesis Forensic Gate, and Normal-Wear Policy Arbitrator.',
      hi: 'ProofSnap में मूल निरीक्षण फ़ोटो को कभी हटाया (delete) नहीं जा सकता। धुंधली फ़ोटो सुधारने के लिए "Replace (Versioned)" चुनें ताकि v1 और v2 दोनों सुरक्षित रहें। हर Before/After जोड़ी की जाँच 6 CV/ML सब-एजेंट्स (Alignment, Lighting, SSIM, ROI Heatmap, AI-Forensic Gate और Wear Policy) करते हैं।',
      hinglish: 'Original inspection photo kabhi delete nahi ho sakti (chain-of-custody lock). Blur photo fix karne ke liye "Replace (Versioned)" use karein. Har before/after comparison ko 6 CV/ML Sub-Agents (Alignment, Illumination, SSIM, ROI Clusterer, AI-Forensic Gate, Wear Policy) inspect karte hain.',
      es: 'Las fotos originales son inmutables y nunca se eliminan. Usa "Replace (Versioned)" para añadir una captura más nítida conservando la v1. Cada par es evaluado por 6 subagentes de visión artificial (Alineación, Iluminación, SSIM, ROI, Forense IA y Política de Desgaste).',
      fr: 'Les photos originales sont immuables et ne peuvent jamais être supprimées. Utilisez « Replace (Versioned) » pour téléverser une prise plus nette tout en gardant la v1. Chaque comparaison mobilise 6 sous-agents CV/ML dédiés.',
      ar: 'الصور الأصلية غير قابلة للحذف لحماية سلسلة الأدلة؛ استخدم "Replace (Versioned)" لإضافة صورة أوضح مع الاحتفاظ بالأصل، وتُفحص كل مقارنة بواسطة 6 وكلاء رؤية حاسوبية متخصصين.',
      de: 'Originalfotos sind unveränderlich. Nutzen Sie „Replace (Versioned)“ für eine schärfere Aufnahme; 6 spezialisierte CV/ML-Subagenten prüfen jedes Vorher/Nachher-Paar.',
      pt: 'Fotos originais são imutáveis. Use "Replace (Versioned)" para enviar uma foto mais nítida preservando a v1; 6 subagentes de visão computacional auditam cada comparação.',
    },
    followUps: {
      en: ['How does AI-generated image detection work?', 'How do I create a move-out inspection?'],
      hi: ['AI-जनरेटेड फ़ोटो की पहचान कैसे होती है?', 'Move-Out निरीक्षण कैसे शुरू करें?'],
      es: ['¿Cómo detecta fotos generadas por IA?', '¿Cómo creo una inspección de salida?'],
      fr: ['Comment détecter une image générée par IA ?', 'Comment créer un état des lieux de sortie ?'],
    },
  },
  {
    id: 'properties_inspections',
    category: 'properties_inspections',
    categoryTitle: 'Properties, Rooms & Inspections',
    nav: 'inspections',
    navLabel: 'Open Inspections',
    keywords: [
      'property',
      'properties',
      'room',
      'inspection',
      'move-in',
      'move-out',
      'move in',
      'move out',
      'baseline',
      'seal',
      'finalize',
      'sign',
      'signature',
      'invite',
      'tenant',
      'landlord',
      'प्रॉपर्टी',
      'निरीक्षण',
      'inspección',
      'propriété',
    ],
    replies: {
      en: 'Register properties and room checklists under Properties, then create a Move-In or Move-Out inspection under Inspections (linking the Move-In baseline). Upload photos, run the 6-Seat Verification Pipeline, collect dual Landlord + Tenant digital signatures, and click Finalize & Seal to lock the immutable SHA-256 manifest.',
      hi: 'Properties में प्रॉपर्टी और कमरे जोड़ें, फिर Inspections में Move-In या Move-Out निरीक्षण बनाएं। फ़ोटो अपलोड करके 6-Seat AI सत्यापन चलाएं, मालिक व किरायेदार दोनों के डिजिटल हस्ताक्षर लें और SHA-256 मैनिफेस्ट सील करें।',
      hinglish: 'Properties page par property aur rooms add karein, phir Inspections mein Move-In ya Move-Out inspection start karein. Photos upload karke 6-Seat pipeline run karein, dual Landlord + Tenant signatures lein aur SHA-256 seal karein.',
      es: 'Registra tu propiedad y habitaciones en Properties, crea una inspección en Inspections vinculando la línea base, ejecuta el pipeline de 6 agentes, recoge firmas duales y finaliza para sellar el manifiesto SHA-256.',
      fr: 'Ajoutez le bien dans Properties, créez un état des lieux dans Inspections, lancez le pipeline 6-Seat, recueillez les signatures bailleur/locataire et scellez le manifeste SHA-256.',
      ar: 'سجّل العقار والغرف في Properties ثم أنشئ فحصاً في Inspections وارفع الصور وشغّل التحليل واجمع التوقيعات ثم اختم السجل بـ SHA-256.',
      de: 'Registrieren Sie Immobilien unter Properties, starten Sie eine Übergabe unter Inspections, führen Sie die 6-Agenten-Prüfung aus und versiegeln Sie das Protokoll per SHA-256.',
      pt: 'Cadastre o imóvel em Properties, crie a vistoria em Inspections, execute o pipeline de 6 agentes, colete assinaturas e sele o manifesto SHA-256.',
    },
    followUps: {
      en: ['How do I generate a verified PDF report?', 'How do I track security deposits?'],
      hi: ['सत्यापित PDF रिपोर्ट कैसे बनाएं?', 'सिक्योरिटी डिपॉज़िट कैसे ट्रैक करें?'],
      es: ['¿Cómo genero un PDF verificado?', '¿Cómo gestiono el depósito de garantía?'],
      fr: ['Comment générer un rapport PDF vérifié ?', 'Comment suivre le dépôt de garantie ?'],
    },
  },
  {
    id: 'insurance_fnol',
    category: 'insurance_fnol',
    categoryTitle: 'Home Insurance & FNOL Claims',
    nav: 'claims',
    navLabel: 'Open Insurance Claims',
    keywords: [
      'insurance',
      'fnol',
      'claim',
      'siu',
      'policy',
      'adjuster',
      'water damage',
      'peril',
      'dossier',
      'fast-track',
      'बीमा',
      'seguro',
      'assurance',
      'التأمين المنزلي',
    ],
    replies: {
      en: 'Open Insurance Claims to submit FNOL (First Notice of Loss) damage photos and verify them against sealed Pre-Policy Baselines using C2PA, AI-synthesis forensics, ELA, and SSIM. Claims auto-triage into Fast-Track Eligible, Adjuster Review, or SIU Fraud Hold, with one-click Carrier Verification PDF Dossier export.',
      hi: 'Insurance Claims पेज पर FNOL नुकसान की फ़ोटो अपलोड करके उन्हें Pre-Policy Baseline से C2PA, फोरेंसिक और SSIM द्वारा सत्यापित करें। क्लेम अपने आप Fast-Track, Adjuster Review या SIU Fraud Hold में विभाजित होते हैं और आप Carrier PDF Dossier डाउनलोड कर सकते हैं।',
      hinglish: 'Insurance Claims page par FNOL damage photos upload karke sealed Pre-Policy Baseline se verify karein. Claims auto-triage hote hain (Fast-Track, Adjuster Review, ya SIU Fraud Hold) aur Carrier Verification PDF download kar sakte hain.',
      es: 'Abre Insurance Claims para verificar fotos FNOL contra la línea base previa a la póliza con C2PA, forense de píxeles y SSIM, con triaje automático a Fast-Track, Adjuster Review o SIU Fraud Hold.',
      fr: 'Ouvrez Insurance Claims pour comparer les photos FNOL à la référence pré-police (C2PA, forensique IA, SSIM) et obtenir un tri Fast-Track, Adjuster Review ou SIU Fraud Hold avec dossier PDF.',
      ar: 'افتح Insurance Claims لمقارنة صور FNOL بصور ما قبل الوثيقة عبر C2PA والتحليل الجنائي للبكسل وSSIM لفرز المطالبات وتصدير ملف PDF.',
      de: 'Öffnen Sie Insurance Claims, um FNOL-Schadenfotos gegen die Vorab-Baseline zu prüfen und automatisch in Fast-Track, Gutachterprüfung oder SIU Fraud Hold einzustufen.',
      pt: 'Abra Insurance Claims para verificar fotos FNOL contra a linha de base pré-apólice com C2PA, forense e SSIM e exportar o dossiê PDF.',
    },
    followUps: {
      en: ['What triggers an SIU Fraud Hold?', 'How does AI-image detection protect claims?'],
      hi: ['SIU Fraud Hold किस कारण से लगता है?', 'AI फ़ोटो डिटेक्शन क्लेम को कैसे सुरक्षित रखता है?'],
      es: ['¿Qué activa una retención SIU?', '¿Cómo detectan fotos generadas por IA?'],
      fr: ['Qu’est-ce qui déclenche un blocage SIU ?', 'Comment détectez-vous les photos IA ?'],
    },
  },
  {
    id: 'account_access',
    category: 'account_access',
    categoryTitle: 'Account, Login & Profile',
    nav: 'profile',
    navLabel: 'Open My Profile',
    keywords: [
      'account',
      'login',
      'sign in',
      'password',
      'email verify',
      'verification',
      'profile',
      'phone number',
      'contact number',
      'role',
      'demo',
      'sandbox',
      'timezone',
      'currency',
      'प्रोफ़ाइल',
      'खाता',
      'cuenta',
      'compte',
    ],
    replies: {
      en: 'Open My Profile from the left sidebar to update your display name, contact phone number, city, country, timezone, preferred language, and support channel. Production accounts require verified email before sealing evidence, while Demo Mode provides 4 isolated personas (Property Manager, Landlord, and two Tenants) with one-click switching.',
      hi: 'बायीं ओर के मेनू से My Profile खोलें और अपना नाम, फ़ोन नंबर, शहर, देश, टाइमज़ोन और पसंदीदा भाषा अपडेट करें। आपकी यह जानकारी हर Support Case में अपने आप भर जाती है।',
      hinglish: 'Left sidebar se My Profile kholein aur apna naam, contact phone number, city, country, timezone aur preferred language update karein. Demo Mode mein aap 4 isolated personas ke beech 1-click switch kar sakte hain.',
      es: 'Abre My Profile en el menú lateral para editar tu nombre, teléfono, ciudad, zona horaria e idioma preferido. Esos datos se completan automáticamente al registrar casos de soporte.',
      fr: 'Ouvrez My Profile dans la barre latérale pour modifier votre nom, téléphone, ville, fuseau horaire et langue préférée. Vos coordonnées pré-remplissent automatiquement chaque dossier de support.',
      ar: 'افتح My Profile من القائمة الجانبية لتحديث الاسم ورقم الهاتف والمدينة والمنطقة الزمنية واللغة المفضلة.',
      de: 'Öffnen Sie My Profile in der Seitenleiste, um Name, Telefonnummer, Land, Zeitzone und bevorzugte Sprache zu bearbeiten.',
      pt: 'Abra My Profile no menu lateral para atualizar seu nome, telefone, país, fuso horário e idioma preferido.',
    },
    followUps: {
      en: ['How do I register a human support case?', 'How do roles work between Landlord & Tenant?'],
      hi: ['मानव सहायता के लिए Case ID कैसे बनाएं?', 'Landlord और Tenant के अधिकारों में क्या अंतर है?'],
      es: ['¿Cómo registro un caso con soporte humano?', '¿Cómo funcionan los roles?'],
      fr: ['Comment ouvrir un dossier de support humain ?', 'Comment fonctionnent les rôles ?'],
    },
  },
];

// Pre-compiled exact prompt O(1) lookup table for zero-latency menu clicks
const EXACT_PROMPT_TO_TOPIC = new Map<string, string>([
  ['how do i view and update my contact number, city, and profile details?', 'account_access'],
  ['how do roles and permissions work between landlord, tenant, and property manager?', 'account_access'],
  ['why does proofsnap require email verification before accessing production inspections?', 'account_access'],
  ['how do i create a move-in or move-out inspection and link a baseline?', 'properties_inspections'],
  ['how do i invite a tenant so they can view and sign the property inspection?', 'properties_inspections'],
  ['what happens after both parties sign and finalize an inspection?', 'properties_inspections'],
  ['why is photo deletion blocked and how do i upload a versioned replacement?', 'photos_comparisons'],
  ['why can’t i delete an inspection photo?', 'photos_comparisons'],
  ['my uploaded photo was flagged for blur or lighting quality. how do i fix it?', 'photos_comparisons'],
  ['how do the before/after visual comparison, ssim score, and diff heatmap work?', 'photos_comparisons'],
  ['how does the image trust analyzer detect edited or ai-generated photos?', 'trust_disputes_reports'],
  ['how can a tenant or landlord dispute an ai finding and request manual review?', 'trust_disputes_reports'],
  ['how do i generate and verify a sha-256 signed pdf inspection or dispute report?', 'trust_disputes_reports'],
  ['how do i pay rent using the upi qr, credit card, or debit card payment gateway?', 'rent_payments_gateway'],
  ['how do i pay rent with upi qr or card?', 'rent_payments_gateway'],
  ['how do tenant and landowner add their upi id and bank account number safely?', 'rent_payments_gateway'],
  ['how does a landowner send a rent refund or advance return back to a tenant?', 'rent_payments_gateway'],
  ['how does the agentic cfo analyze my stripe payments, cashflow forecast, and stripe products?', 'agentic_cfo_stripe'],
  ['how does proofsnap track security money paid by the tenant and returned at move-out?', 'deposits_annexures'],
  ['मेरी सिक्योरिटी डिपॉज़िट वापस कैसे ट्रैक करें?', 'deposits_annexures'],
  ['how do whatsapp verification annexure links work without needing a separate login?', 'deposits_annexures'],
  ['can normal wear and tear be deducted from the security deposit?', 'deposits_annexures'],
  ['how do i submit fnol damage photos and run forensic verification against the pre-policy baseline?', 'insurance_fnol'],
  ['what triggers an siu fraud hold versus fast-track eligible triage on a claim?', 'insurance_fnol'],
  ['how do i record an adjuster decision and export the carrier verification pdf?', 'insurance_fnol'],
]);

const TOPIC_BY_ID = new Map<string, FastTopicSpec>(FAST_TOPICS.map((t) => [t.id, t]));

export function detectFastLanguage(text: string): { code: FastLangCode; label: string } {
  // Fast character-code checks first (microseconds, zero regex backtracking)
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch >= 0x0900 && ch <= 0x097f) return { code: 'hi', label: 'Hindi' };
    if (ch >= 0x0600 && ch <= 0x06ff) return { code: 'ar', label: 'Arabic' };
  }
  const lower = text.toLowerCase();
  if (
    lower.includes('kaise') ||
    lower.includes('kiraya') ||
    lower.includes('wapas') ||
    lower.includes('mera ') ||
    lower.includes('meri ') ||
    lower.includes('paisa') ||
    lower.includes('batao') ||
    lower.includes('karein')
  ) {
    return { code: 'hinglish', label: 'Hinglish' };
  }
  if (
    lower.includes('¿') ||
    lower.includes('cómo') ||
    lower.includes('alquiler') ||
    lower.includes('depósito') ||
    lower.includes('inspección') ||
    lower.includes('ayuda')
  ) {
    return { code: 'es', label: 'Spanish' };
  }
  if (
    lower.includes('bonjour') ||
    lower.includes('loyer') ||
    lower.includes('caution') ||
    lower.includes('supprimer') ||
    lower.includes('comment ')
  ) {
    return { code: 'fr', label: 'French' };
  }
  if (
    lower.includes('miete') ||
    lower.includes('kaution') ||
    lower.includes('wie kann ich') ||
    lower.includes('hilfe')
  ) {
    return { code: 'de', label: 'German' };
  }
  if (
    lower.includes('aluguel') ||
    lower.includes('caução') ||
    lower.includes('como faço') ||
    lower.includes('vistoria')
  ) {
    return { code: 'pt', label: 'Portuguese' };
  }
  return { code: 'en', label: 'English' };
}

function pickFollowUps(topic: FastTopicSpec, lang: FastLangCode): string[] {
  if (lang === 'hi') return topic.followUps.hi;
  if (lang === 'es') return topic.followUps.es;
  if (lang === 'fr') return topic.followUps.fr;
  return topic.followUps.en;
}

export interface SnapFastResolution {
  hit: boolean;
  latencyMs: number;
  reply?: SupportAgentReply;
}

/**
 * Sub-0.5ms deterministic client-side multilingual fast-path engine for Snap.
 * Resolves all ProofSnap product topics and human-escalation intents locally in ~0.05-0.35ms.
 * Only genuinely novel/unclassified prompts miss and fall through to `/api/v1/support/chat`.
 */
export function resolveSnapFastPath(
  message: string,
  categoryHint?: SupportCategoryId,
): SnapFastResolution {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();
  const lang = detectFastLanguage(trimmed);

  // 1. Check explicit human-escalation request first
  for (let i = 0; i < HUMAN_ESCALATION_TERMS.length; i++) {
    if (lower.includes(HUMAN_ESCALATION_TERMS[i])) {
      const latencyMs = Number(
        Math.max(0.05, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2),
      );
      const escReplies: Record<FastLangCode, string> = {
        en: 'I have opened the direct Support Case form right below with your profile details pre-filled. Submit it to get an instant tracked Case ID for Email or Phone outreach.',
        hi: 'मैंने नीचे सीधा Support Case फ़ॉर्म खोल दिया है जिसमें आपकी प्रोफ़ाइल जानकारी पहले से भरी है। सबमिट करने पर तुरंत Case ID मिल जाएगी।',
        hinglish: 'Maine niche direct Support Case form open kar diya hai jisme aapka naam, email aur phone pre-filled hai. Submit karte hi aapko Case ID mil jayegi.',
        es: 'Abrí el formulario directo de Support Case abajo con tus datos de perfil precargados para asignarte un Case ID de inmediato.',
        fr: 'J’ai ouvert le formulaire direct de dossier de support ci-dessous avec vos coordonnées pré-remplies afin de générer votre Case ID.',
        ar: 'فتحت نموذج تسجيل حالة الدعم المباشر أدناه مع تعبئة بيانات ملفك تلقائياً للحصول على رقم حالة فوري.',
        de: 'Ich habe unten das direkte Support-Case-Formular mit Ihren Profildaten geöffnet, damit Sie sofort eine Case ID erhalten.',
        pt: 'Abri o formulário direto de Caso de Suporte abaixo com seus dados preenchidos para gerar seu Case ID imediatamente.',
      };
      return {
        hit: true,
        latencyMs,
        reply: {
          reply: escReplies[lang.code],
          detectedLanguage: lang.label,
          matchedCategory: 'unmatched',
          categoryTitle: 'Direct Human Support Escalation',
          confidence: 0.95,
          requiresHumanEscalation: true,
          escalationReason: 'User requested direct Email or Phone human support outreach.',
          followUpSuggestions: [],
          modelUsed: 'snap-instant-engine-v2',
          responseTimeMs: latencyMs,
          engineTier: 'instant_local',
        },
      };
    }
  }

  // 2. O(1) exact prompt match (all category issue buttons & starter prompts)
  let matchedTopic: FastTopicSpec | undefined;
  const exactId = EXACT_PROMPT_TO_TOPIC.get(lower);
  if (exactId) {
    matchedTopic = TOPIC_BY_ID.get(exactId);
  }

  // 3. Weighted keyword scoring across all 8 ProofSnap product domains
  if (!matchedTopic) {
    let bestScore = 0;
    let bestTopic: FastTopicSpec | undefined;
    for (let i = 0; i < FAST_TOPICS.length; i++) {
      const topic = FAST_TOPICS[i];
      let score = 0;
      for (let k = 0; k < topic.keywords.length; k++) {
        const kw = topic.keywords[k];
        if (lower.includes(kw)) {
          score += kw.includes(' ') ? 3 : 2;
        }
      }
      if (categoryHint && categoryHint === topic.category && score > 0) {
        score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTopic = topic;
      }
    }

    // If user clicked from an explicit category button with a short prompt, honor hint
    if (!bestTopic && categoryHint && categoryHint !== 'unmatched') {
      bestTopic = FAST_TOPICS.find((t) => t.category === categoryHint);
      if (bestTopic) bestScore = 2;
    }

    if (bestTopic && bestScore >= 2) {
      matchedTopic = bestTopic;
    }
  }

  const latencyMs = Number(
    Math.max(0.05, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2),
  );

  if (!matchedTopic) {
    return { hit: false, latencyMs };
  }

  return {
    hit: true,
    latencyMs,
    reply: {
      reply: matchedTopic.replies[lang.code],
      detectedLanguage: lang.label,
      matchedCategory: matchedTopic.category,
      categoryTitle: matchedTopic.categoryTitle,
      confidence: 0.94,
      requiresHumanEscalation: false,
      suggestedNav: matchedTopic.nav,
      suggestedNavLabel: matchedTopic.navLabel,
      followUpSuggestions: pickFollowUps(matchedTopic, lang.code),
      modelUsed: 'snap-instant-engine-v2',
      responseTimeMs: latencyMs,
      engineTier: 'instant_local',
    },
  };
}
