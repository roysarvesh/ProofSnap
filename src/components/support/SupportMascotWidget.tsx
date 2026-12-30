import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Globe,
  Headphones,
  LifeBuoy,
  Mail,
  MessageSquare,
  Phone,
  Send,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import {
  MASCOT_RATING_META,
  SUPPORT_CATEGORIES,
  type SupportCase,
  type SupportCategoryId,
  type SupportChatTurn,
  type SupportFeedback,
  type SupportNavTarget,
  type SupportPreferredChannel,
  type UserProfile,
} from '../../types/domain';
import {
  createSupportCaseApi,
  sendSupportAgentMessage,
  submitSupportFeedbackApi,
} from '../../services/apiClient';
import { resolveSnapFastPath } from '../../services/snapFastEngine';
import { ProofSnapMascot, type MascotMood } from './ProofSnapMascot';

interface SupportMascotWidgetProps {
  profile: UserProfile | null;
  isDemoSession?: boolean;
  activePage?: string;
  onNavigate?: (target: SupportNavTarget) => void;
  onCaseRegistered?: (created: SupportCase) => Promise<void> | void;
  onFeedbackSubmitted?: (created: SupportFeedback) => Promise<void> | void;
  onCreateProductionCase?: (params: {
    userName: string;
    userEmail: string;
    contactNumber: string;
    preferredChannel: SupportPreferredChannel;
    category: SupportCategoryId;
    detectedLanguage: string;
    subject: string;
    description: string;
    aiSummary?: string;
  }) => Promise<SupportCase>;
  onCreateProductionFeedback?: (params: {
    rating: 1 | 2 | 3 | 4 | 5;
    moodLabel: string;
    improvementNote: string;
    category?: SupportCategoryId;
    caseNumber?: string;
  }) => Promise<SupportFeedback>;
  externalOpenSignal?: number;
}

type WidgetTab = 'categories' | 'chat' | 'feedback';

const MASCOT_PORTRAIT_WELCOME =
  '/assets/aistudio/Gemini_Generated_Image_0b4dcb567676c041__1__401f0ba2.png';
const MASCOT_PORTRAIT_LISTENING =
  '/assets/aistudio/Gemini_Generated_Image_0b4dcb567676c041__2__e4242eed.png';
const MASCOT_PORTRAIT_VERIFIED =
  '/assets/aistudio/Gemini_Generated_Image_0b4dcb567676c041__3__467582f1.png';

export const SupportMascotWidget: React.FC<SupportMascotWidgetProps> = ({
  profile,
  isDemoSession = false,
  activePage = 'overview',
  onNavigate,
  onCaseRegistered,
  onFeedbackSubmitted,
  onCreateProductionCase,
  onCreateProductionFeedback,
  externalOpenSignal = 0,
}) => {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [showThumbsUp, setShowThumbsUp] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetTab>('categories');
  const [expandedCategory, setExpandedCategory] = useState<string | null>('rent_payments_gateway');

  // Chat state
  const [messages, setMessages] = useState<SupportChatTurn[]>([
    {
      id: 'welcome_snap',
      sender: 'agent',
      text: 'Hi! I am Snap, your ProofSnap 2.0 Customer Support Agent. Ask me anything in any language (English, Hindi, Hinglish, Spanish, Arabic, French, Tamil, and more) — or pick a category.',
      timestamp: new Date().toISOString(),
      detectedLanguage: 'Multilingual',
      followUpSuggestions: [
        'How do I pay rent with UPI QR or Card?',
        'मेरी सिक्योरिटी डिपॉज़िट वापस कैसे ट्रैक करें?',
        'Why can’t I delete an inspection photo?',
      ],
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [lastCategory, setLastCategory] = useState<SupportCategoryId | undefined>(undefined);
  const [lastLanguage, setLastLanguage] = useState<string>('English');

  // Unmatched / Human Escalation Case Form
  const [showEscalationForm, setShowEscalationForm] = useState(false);
  const [escName, setEscName] = useState(profile?.displayName || '');
  const [escEmail, setEscEmail] = useState(profile?.email || '');
  const [escPhone, setEscPhone] = useState(profile?.phone || '');
  const [escChannel, setEscChannel] = useState<SupportPreferredChannel>(
    profile?.supportChannelPreference || 'both',
  );
  const [escSubject, setEscSubject] = useState('');
  const [escDescription, setEscDescription] = useState('');
  const [escSummary, setEscSummary] = useState('');
  const [submittingCase, setSubmittingCase] = useState(false);
  const [caseError, setCaseError] = useState<string | null>(null);
  const [latestCase, setLatestCase] = useState<SupportCase | null>(null);

  // 5-Star Feedback State
  const [selectedRating, setSelectedRating] = useState<1 | 2 | 3 | 4 | 5 | null>(null);
  const [hoveredRating, setHoveredRating] = useState<1 | 2 | 3 | 4 | 5 | null>(null);
  const [improvementNote, setImprovementNote] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState<SupportFeedback | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const thumbsTimerRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Keep pre-filled contact details synced with logged-in user profile
  useEffect(() => {
    if (profile) {
      setEscName(profile.displayName || '');
      setEscEmail(profile.email || '');
      setEscPhone(profile.phone || '');
      setEscChannel(profile.supportChannelPreference || 'both');
    }
  }, [profile]);

  // Allow external trigger (e.g. from Profile page "Open Support Agent" button)
  useEffect(() => {
    if (externalOpenSignal > 0) {
      if (thumbsTimerRef.current) window.clearTimeout(thumbsTimerRef.current);
      setShowThumbsUp(false);
      setOpen(true);
    }
  }, [externalOpenSignal]);

  useEffect(() => {
    if (activeTab === 'chat' && open) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showEscalationForm, activeTab, open]);

  useEffect(() => {
    return () => {
      if (thumbsTimerRef.current) window.clearTimeout(thumbsTimerRef.current);
    };
  }, []);

  const handleOpen = () => {
    if (thumbsTimerRef.current) window.clearTimeout(thumbsTimerRef.current);
    setShowThumbsUp(false);
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    setHovered(false);
    setShowThumbsUp(true);
    if (thumbsTimerRef.current) window.clearTimeout(thumbsTimerRef.current);
    thumbsTimerRef.current = window.setTimeout(() => {
      setShowThumbsUp(false);
    }, 2200);
  };

  const sendMessage = async (text: string, categoryHint?: SupportCategoryId) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setActiveTab('chat');
    setInputText('');
    setCaseError(null);

    const userTurn: SupportChatTurn = {
      id: `u_${Date.now().toString(36)}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);

    // Sub-0.5ms deterministic local multilingual fast-path (zero network RTT)
    const fast = resolveSnapFastPath(trimmed, categoryHint);
    if (fast.hit && fast.reply) {
      const reply = fast.reply;
      setLastCategory(reply.matchedCategory);
      setLastLanguage(reply.detectedLanguage || 'English');
      const agentTurn: SupportChatTurn = {
        id: `a_${Date.now().toString(36)}`,
        sender: 'agent',
        text: reply.reply,
        timestamp: new Date().toISOString(),
        detectedLanguage: reply.detectedLanguage,
        matchedCategory: reply.matchedCategory,
        categoryTitle: reply.categoryTitle,
        requiresHumanEscalation: reply.requiresHumanEscalation,
        suggestedNav: reply.suggestedNav,
        suggestedNavLabel: reply.suggestedNavLabel,
        followUpSuggestions: reply.followUpSuggestions,
        responseTimeMs: fast.latencyMs,
        engineTier: 'instant_local',
      };
      setMessages((prev) => [...prev, agentTurn]);
      if (reply.requiresHumanEscalation || reply.matchedCategory === 'unmatched') {
        setEscSubject(trimmed.slice(0, 110));
        setEscDescription(trimmed);
        setEscSummary(reply.escalationReason || 'Direct human follow-up requested.');
        setShowEscalationForm(true);
      }
      return;
    }

    setSending(true);
    const reqStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

    try {
      const reply = await sendSupportAgentMessage({
        message: trimmed,
        selectedCategory: categoryHint,
        history: nextHistory.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        userContext: {
          name: profile?.displayName,
          role: profile?.role,
          isDemo: isDemoSession,
          activePage,
          preferredLanguage: profile?.preferredLanguage,
        },
      });
      const elapsedMs = Number(
        (
          reply.responseTimeMs ??
          ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - reqStart)
        ).toFixed(2),
      );

      setLastCategory(reply.matchedCategory);
      setLastLanguage(reply.detectedLanguage || 'English');

      const agentTurn: SupportChatTurn = {
        id: `a_${Date.now().toString(36)}`,
        sender: 'agent',
        text: reply.reply,
        timestamp: new Date().toISOString(),
        detectedLanguage: reply.detectedLanguage,
        matchedCategory: reply.matchedCategory,
        categoryTitle: reply.categoryTitle,
        requiresHumanEscalation: reply.requiresHumanEscalation,
        suggestedNav: reply.suggestedNav,
        suggestedNavLabel: reply.suggestedNavLabel,
        followUpSuggestions: reply.followUpSuggestions,
        responseTimeMs: elapsedMs,
        engineTier: reply.engineTier ?? 'gemini_llm',
      };
      setMessages((prev) => [...prev, agentTurn]);

      if (reply.requiresHumanEscalation || reply.matchedCategory === 'unmatched') {
        setEscSubject(trimmed.slice(0, 110));
        setEscDescription(trimmed);
        setEscSummary(reply.escalationReason || 'Unmatched issue escalated for human follow-up.');
        setShowEscalationForm(true);
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Support assistant could not connect. You can register a direct support case below.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now().toString(36)}`,
          sender: 'agent',
          text: `${errMsg} You can still register a tracked support case right below so our team contacts you via email or phone.`,
          timestamp: new Date().toISOString(),
          matchedCategory: 'unmatched',
          categoryTitle: 'Direct Human Support Escalation',
          requiresHumanEscalation: true,
        },
      ]);
      setEscSubject(trimmed.slice(0, 110));
      setEscDescription(trimmed);
      setShowEscalationForm(true);
    } finally {
      setSending(false);
    }
  };

  const openDirectEscalation = (prefillSubject = '', prefillDesc = '') => {
    setActiveTab('chat');
    if (prefillSubject) setEscSubject(prefillSubject);
    if (prefillDesc) setEscDescription(prefillDesc);
    setShowEscalationForm(true);
    setCaseError(null);
  };

  const handleSubmitEscalation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCaseError(null);
    if (!escName.trim() || !escEmail.trim()) {
      setCaseError('Please enter your name and email address.');
      return;
    }
    if ((escChannel === 'phone' || escChannel === 'both') && escPhone.trim().length < 7) {
      setCaseError('Please enter a valid contact phone number for phone outreach.');
      return;
    }
    if (escDescription.trim().length < 5) {
      setCaseError('Please describe your issue (at least 5 characters).');
      return;
    }

    setSubmittingCase(true);
    try {
      const payload = {
        userName: escName.trim(),
        userEmail: escEmail.trim(),
        contactNumber: escPhone.trim(),
        preferredChannel: escChannel,
        category: lastCategory || ('unmatched' as SupportCategoryId),
        detectedLanguage: lastLanguage || profile?.preferredLanguage || 'English',
        subject: escSubject.trim() || escDescription.trim().slice(0, 90),
        description: escDescription.trim(),
        aiSummary: escSummary || undefined,
      };

      let registered: SupportCase;
      if (profile && !isDemoSession && onCreateProductionCase) {
        registered = await onCreateProductionCase(payload);
      } else {
        registered = await createSupportCaseApi(payload);
      }

      setLatestCase(registered);
      setShowEscalationForm(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `case_${registered.id}`,
          sender: 'agent',
          text: `Your support case ${registered.caseNumber} has been registered at ${new Date(
            registered.createdAt,
          ).toLocaleString()}. Our specialist will reach out to ${registered.userName} via ${
            registered.preferredChannel === 'both'
              ? `${registered.userEmail} & ${registered.contactNumber}`
              : registered.preferredChannel === 'phone'
                ? registered.contactNumber
                : registered.userEmail
          }.`,
          timestamp: registered.createdAt,
          registeredCase: registered,
        },
      ]);
      await onCaseRegistered?.(registered);
    } catch (err) {
      setCaseError(err instanceof Error ? err.message : 'Unable to register support case.');
    } finally {
      setSubmittingCase(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRating) {
      setFeedbackError('Select a star rating from 1 to 5 first.');
      return;
    }
    setFeedbackError(null);
    setSubmittingFeedback(true);
    try {
      const meta = MASCOT_RATING_META[selectedRating];
      let saved: SupportFeedback;
      if (profile && !isDemoSession && onCreateProductionFeedback) {
        saved = await onCreateProductionFeedback({
          rating: selectedRating,
          moodLabel: meta.label,
          improvementNote: improvementNote.trim(),
          category: lastCategory,
          caseNumber: latestCase?.caseNumber,
        });
      } else {
        saved = await submitSupportFeedbackApi({
          rating: selectedRating,
          improvementNote: improvementNote.trim(),
          category: lastCategory,
          caseNumber: latestCase?.caseNumber,
          userName: profile?.displayName,
          userEmail: profile?.email,
        });
      }
      setFeedbackSaved(saved);
      setImprovementNote('');
      await onFeedbackSubmitted?.(saved);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Unable to save feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  // Determine floating launcher mascot mood
  const launcherMood: MascotMood = showThumbsUp
    ? 'thumbs_up'
    : open
      ? 'open_welcome'
      : hovered
        ? 'hover_smile'
        : 'idle';

  // Determine 5-star preview mascot mood
  const activeRatingPreview = hoveredRating ?? selectedRating;
  const feedbackMascotMood: MascotMood = activeRatingPreview
    ? MASCOT_RATING_META[activeRatingPreview].mood
    : 'idle';

  // Choose attached official artwork for drawer header avatar
  const headerPortrait = sending
    ? MASCOT_PORTRAIT_LISTENING
    : feedbackSaved || latestCase
      ? MASCOT_PORTRAIT_VERIFIED
      : MASCOT_PORTRAIT_WELCOME;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-3 pointer-events-none">
      {/* Expanded Support Agent Panel */}
      {open && (
        <section
          role="dialog"
          aria-label="ProofSnap Customer Support Agent"
          className="pointer-events-auto lp-aperture-panel w-[410px] max-w-[calc(100vw-2rem)] h-[610px] max-h-[calc(100vh-6rem)] rounded-2xl bg-[#FFFFFF] dark:bg-[#0B0B0F] border border-[#DDD7CB] dark:border-white/15 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden text-[#0E0E11] dark:text-[#F5F3EE]"
        >
          {/* Header with Official Mascot Artwork & Close Trigger */}
          <div className="px-4 py-3.5 bg-[#0D0D11] text-[#F5F3EE] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-11 h-11 rounded-full overflow-hidden border border-[#D6B26E]/60 bg-[#F4F0E8] shrink-0">
                <img
                  src={headerPortrait}
                  alt="Snap — ProofSnap Customer Support Mascot"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-110"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-semibold tracking-tight text-[#F5F3EE] truncate">
                    Snap · Customer Support
                  </h2>
                </div>
                <p className="text-[11px] text-[#A8A49B] flex items-center gap-1.5 truncate">
                  <Globe className="w-3 h-3 text-[#D6B26E] shrink-0" />
                  <span className="truncate">AI Support Agent · Understands Any Language</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {profile && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('profile');
                    handleClose();
                  }}
                  title="Open My Profile & Support Cases"
                  className="p-2 rounded-lg text-[#B8B5AD] hover:text-[#D6B26E] hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Open My Profile"
                >
                  <UserCheck className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="p-2 rounded-lg text-[#B8B5AD] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close support panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Tab Segmented Switcher */}
          <div className="px-3 py-2 bg-[#F4F1EA] dark:bg-[#111116] border-b border-[#E4DFD4] dark:border-white/10 grid grid-cols-3 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'categories'
                  ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708]'
                  : 'text-[#52525B] dark:text-[#A3A09A] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <LifeBuoy className="w-3.5 h-3.5 shrink-0" />
              <span>Help Topics</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708]'
                  : 'text-[#52525B] dark:text-[#A3A09A] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>AI Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('feedback')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'feedback'
                  ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708]'
                  : 'text-[#52525B] dark:text-[#A3A09A] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <Star className="w-3.5 h-3.5 shrink-0" />
              <span>Rate Agent</span>
            </button>
          </div>

          {/* TAB 1: CATEGORIZED PRODUCT ISSUE DIRECTORY */}
          {activeTab === 'categories' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  Choose a ProofSnap category or ask in any language
                </p>
                <p className="text-[11.5px] text-[#686871] dark:text-[#9C9992] leading-relaxed">
                  Every product workflow is indexed below. Pick a question for instant guided help,
                  or escalate unmatched issues with a tracked Case ID.
                </p>
              </div>

              <div className="divide-y divide-[#EAE6DC] dark:divide-white/10 border border-[#E6E2D8] dark:border-white/10 rounded-xl overflow-hidden bg-[#FAF9F6] dark:bg-[#111116]">
                {SUPPORT_CATEGORIES.map((cat) => {
                  const isOpen = expandedCategory === cat.id;
                  return (
                    <div key={cat.id}>
                      <button
                        type="button"
                        onClick={() => setExpandedCategory(isOpen ? null : cat.id)}
                        className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-2 hover:bg-[#F2EFE8] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                            {cat.title}
                          </p>
                          <p className="text-[11px] text-[#686871] dark:text-[#8E8B84] truncate mt-0.5">
                            {cat.summary}
                          </p>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 text-[#86837C] transition-transform duration-150 ${
                            isOpen ? 'rotate-90 text-[#9A742E] dark:text-[#D6B26E]' : ''
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="px-3.5 pb-3 pt-1 space-y-1.5 bg-white dark:bg-[#0D0D11]">
                          {cat.commonIssues.map((issue) => (
                            <button
                              key={issue.id}
                              type="button"
                              onClick={() => sendMessage(issue.prompt, cat.id)}
                              className="w-full px-3 py-2 rounded-lg text-left text-xs text-[#2E2E35] dark:text-[#DEDBD2] bg-[#F7F5F0] dark:bg-[#16161D] hover:border-[#D6B26E]/60 border border-transparent flex items-center justify-between gap-2 transition-colors cursor-pointer"
                            >
                              <span className="leading-snug">{issue.label}</span>
                              <ArrowRight className="w-3.5 h-3.5 text-[#9A742E] dark:text-[#D6B26E] shrink-0" />
                            </button>
                          ))}
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigate(cat.navTarget);
                                handleClose();
                              }}
                              className="mt-1 text-[11px] font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>Go directly to {cat.shortTitle}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Direct Unmatched Issue Escalation Callout */}
              <div className="p-3.5 rounded-xl border border-[#E4D9C2] dark:border-[#D6B26E]/30 bg-[#FBF8F1] dark:bg-[#14120E] space-y-2">
                <div className="flex items-start gap-2.5">
                  <Headphones className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      Issue doesn’t match any category?
                    </p>
                    <p className="text-[11px] text-[#5B5B64] dark:text-[#B8B5AD] leading-relaxed mt-0.5">
                      Register a tracked Case ID for direct Email or Phone support. Your account
                      details are pre-filled automatically.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDirectEscalation()}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Register Support Case
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#D8D3C7] dark:border-white/15 text-[#2E2E35] dark:text-[#E5E2DA] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    Ask AI in Any Language
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MULTILINGUAL AI CHAT + AUTO-ESCALATION CASE REGISTRATION */}
          {activeTab === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${
                      turn.sender === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {turn.sender === 'agent' && (turn.detectedLanguage || turn.categoryTitle || typeof turn.responseTimeMs === 'number') && (
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#686871] dark:text-[#8E8B84]">
                        {turn.detectedLanguage && <span>{turn.detectedLanguage}</span>}
                        {turn.detectedLanguage && turn.categoryTitle && <span aria-hidden="true">·</span>}
                        {turn.categoryTitle && <span>{turn.categoryTitle}</span>}
                        {typeof turn.responseTimeMs === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#0F7652] dark:text-[#45C494]">
                              {turn.responseTimeMs.toFixed(2)} ms
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    <div
                      className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        turn.sender === 'user'
                          ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708]'
                          : 'bg-[#F4F1EA] dark:bg-[#15151C] text-[#0E0E11] dark:text-[#F5F3EE] border border-[#E6E2D8] dark:border-white/10'
                      }`}
                    >
                      {turn.text}
                    </div>

                    {/* Registered Case Receipt Card */}
                    {turn.registeredCase && (
                      <div className="mt-2 w-[92%] p-3 rounded-xl border border-[#45C494]/40 bg-[#ECFDF5] dark:bg-[#0D1E18] text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#0F7652] dark:text-[#45C494]">
                            {turn.registeredCase.caseNumber}
                          </span>
                          <span className="text-[11px] text-[#43534D] dark:text-[#9BC7B5] tabular-nums">
                            {new Date(turn.registeredCase.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#283B33] dark:text-[#C5E4D6]">
                          {turn.registeredCase.userName} · {turn.registeredCase.userEmail}
                          {turn.registeredCase.contactNumber
                            ? ` · ${turn.registeredCase.contactNumber}`
                            : ''}
                        </p>
                      </div>
                    )}

                    {/* Suggested Deep-Link Navigation & Escalation Button */}
                    {turn.sender === 'agent' && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 max-w-[92%]">
                        {turn.suggestedNav && turn.suggestedNavLabel && onNavigate && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate(turn.suggestedNav!);
                              handleClose();
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#0E0E11] dark:bg-[#1E1E27] text-[#F5F3EE] border border-[#D6B26E]/40 hover:border-[#D6B26E] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{turn.suggestedNavLabel}</span>
                            <ArrowRight className="w-3 h-3 text-[#D6B26E]" />
                          </button>
                        )}
                        {turn.requiresHumanEscalation && !showEscalationForm && (
                          <button
                            type="button"
                            onClick={() => openDirectEscalation()}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#9A742E] dark:bg-[#D6B26E] text-white dark:text-[#070708] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Phone className="w-3 h-3" />
                            <span>Contact via Email / Phone</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Follow-up Question Prompts */}
                    {turn.sender === 'agent' &&
                      turn.followUpSuggestions &&
                      turn.followUpSuggestions.length > 0 &&
                      turn.id === messages[messages.length - 1]?.id &&
                      !showEscalationForm && (
                        <div className="mt-2 flex flex-wrap gap-1.5 max-w-[95%]">
                          {turn.followUpSuggestions.map((s, idx) => (
                            <button
                              key={`${turn.id}_s_${idx}`}
                              type="button"
                              onClick={() => sendMessage(s)}
                              className="px-2.5 py-1 rounded-lg text-[11px] text-left bg-white dark:bg-[#111117] border border-[#DFDACF] dark:border-white/12 text-[#3D3D45] dark:text-[#C8C5BD] hover:border-[#D6B26E] transition-colors cursor-pointer"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                ))}

                {sending && (
                  <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F4F1EA] dark:bg-[#15151C] border border-[#E6E2D8] dark:border-white/10 w-fit">
                    <ProofSnapMascot mood="thinking" size={34} />
                    <span className="text-xs text-[#5B5B64] dark:text-[#B8B5AD]">
                      Snap is analyzing your request…
                    </span>
                  </div>
                )}

                {/* Inline Unmatched Issue Human Escalation Form (Pre-filled from User Profile) */}
                {showEscalationForm && (
                  <form
                    onSubmit={handleSubmitEscalation}
                    className="p-3.5 rounded-xl border border-[#D6B26E]/50 bg-[#FBF8F1] dark:bg-[#141310] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                        Register Direct Support Case (Case ID)
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowEscalationForm(false)}
                        className="text-[11px] text-[#686871] dark:text-[#9C9992] hover:underline cursor-pointer"
                      >
                        Hide
                      </button>
                    </div>
                    <p className="text-[11px] text-[#5B5B64] dark:text-[#A8A49B] leading-snug">
                      Pre-filled from your account profile. Submitting assigns an official Case ID &
                      timestamp for Email or Phone callback.
                    </p>

                    <div className="grid grid-cols-1 gap-2">
                      <input
                        type="text"
                        value={escName}
                        onChange={(e) => setEscName(e.target.value)}
                        placeholder="Full Name"
                        required
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="email"
                          value={escEmail}
                          onChange={(e) => setEscEmail(e.target.value)}
                          placeholder="Email Address"
                          required
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15"
                        />
                        <input
                          type="tel"
                          value={escPhone}
                          onChange={(e) => setEscPhone(e.target.value)}
                          placeholder="Contact Number (+91…)"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(['email', 'phone', 'both'] as SupportPreferredChannel[]).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setEscChannel(ch)}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-medium border inline-flex items-center justify-center gap-1 cursor-pointer ${
                              escChannel === ch
                                ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] border-transparent'
                                : 'bg-white dark:bg-[#0B0B0F] text-[#52525B] dark:text-[#B8B5AD] border-[#DCD7CC] dark:border-white/15'
                            }`}
                          >
                            {ch === 'email' && <Mail className="w-3 h-3" />}
                            {ch === 'phone' && <Phone className="w-3 h-3" />}
                            <span className="capitalize">{ch === 'both' ? 'Email & Phone' : ch}</span>
                          </button>
                        ))}
                      </div>

                      <input
                        type="text"
                        value={escSubject}
                        onChange={(e) => setEscSubject(e.target.value)}
                        placeholder="Short issue subject"
                        required
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15"
                      />
                      <textarea
                        rows={2}
                        value={escDescription}
                        onChange={(e) => setEscDescription(e.target.value)}
                        placeholder="Describe what you need help with…"
                        required
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15 resize-none"
                      />
                    </div>

                    {caseError && (
                      <p className="text-[11px] text-[#B42318] dark:text-[#F87171]">{caseError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={submittingCase}
                      className="w-full py-2 rounded-lg text-xs font-semibold bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {submittingCase ? 'Registering Case…' : 'Register Case & Request Contact'}
                    </button>
                  </form>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Chat Footer Input + Quick Escalate & Rate Shortcuts */}
              <div className="p-3 border-t border-[#E6E2D8] dark:border-white/10 bg-[#FAF9F6] dark:bg-[#0E0E13] space-y-2 shrink-0">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage(inputText);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Type your issue in any language…"
                    disabled={sending}
                    className="flex-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#07070A] border border-[#DCD7CC] dark:border-white/15 focus:outline-none focus:border-[#D6B26E]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !inputText.trim()}
                    aria-label="Send message"
                    className="p-2.5 rounded-xl bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>

                <div className="flex items-center justify-between text-[11px] text-[#686871] dark:text-[#8E8B84]">
                  <button
                    type="button"
                    onClick={() => openDirectEscalation()}
                    className="hover:text-[#9A742E] dark:hover:text-[#D6B26E] underline-offset-2 hover:underline cursor-pointer"
                  >
                    Need human email/phone support?
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('feedback')}
                    className="hover:text-[#9A742E] dark:hover:text-[#D6B26E] underline-offset-2 hover:underline cursor-pointer"
                  >
                    Rate Snap (1–5★)
                  </button>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: 5-STAR FEEDBACK WITH 5 SEPARATE ANIMATED MASCOT EXPRESSIONS */}
          {activeTab === 'feedback' && (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <p className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                    Rate Your Support Experience
                  </p>
                  <p className="text-xs text-[#686871] dark:text-[#9C9992]">
                    Select 1 to 5 stars — watch Snap react to each rating and tell us how to improve.
                  </p>
                </div>

                {/* Live Animated Mascot Stage (5 Distinct Expressions) */}
                <div className="flex flex-col items-center justify-center py-4 px-3 rounded-2xl bg-[#F5F2EB] dark:bg-[#111118] border border-[#E4DFD4] dark:border-white/10">
                  <ProofSnapMascot mood={feedbackMascotMood} size={116} />

                  <div className="mt-2 text-center min-h-[42px] flex flex-col items-center justify-center">
                    {activeRatingPreview ? (
                      <>
                        <p
                          className="text-xs font-semibold"
                          style={{ color: MASCOT_RATING_META[activeRatingPreview].accentColor }}
                        >
                          {activeRatingPreview} / 5 · {MASCOT_RATING_META[activeRatingPreview].label}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[#52525B] dark:text-[#B8B5AD] max-w-[300px]">
                          {MASCOT_RATING_META[activeRatingPreview].caption}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#686871] dark:text-[#8E8B84]">
                        Hover or tap a star below to preview Snap’s reaction
                      </p>
                    )}
                  </div>

                  {/* Interactive 5-Star Selector */}
                  <div
                    className="mt-3 flex items-center gap-2"
                    role="radiogroup"
                    aria-label="Support agent star rating"
                  >
                    {([1, 2, 3, 4, 5] as const).map((star) => {
                      const active = (hoveredRating ?? selectedRating ?? 0) >= star;
                      const isPicked = selectedRating === star;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={isPicked}
                          aria-label={`${star} star${star > 1 ? 's' : ''}`}
                          onMouseEnter={() => setHoveredRating(star)}
                          onMouseLeave={() => setHoveredRating(null)}
                          onClick={() => {
                            setSelectedRating(star);
                            setFeedbackSaved(null);
                            setFeedbackError(null);
                          }}
                          className={`p-2 rounded-xl border transition-all duration-150 cursor-pointer ${
                            isPicked
                              ? 'border-[#D6B26E] bg-[#D6B26E]/15 scale-110'
                              : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 hover:scale-105'
                          }`}
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              active
                                ? 'fill-[#D6B26E] text-[#D6B26E]'
                                : 'text-[#A8A49B] dark:text-[#55555F]'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Improvement Suggestion Form */}
                <form onSubmit={handleSubmitFeedback} className="space-y-3">
                  <div>
                    <label
                      htmlFor="snap-improvement-note"
                      className="block text-xs font-medium text-[#2E2E35] dark:text-[#DEDBD2] mb-1.5"
                    >
                      What can be improved?
                    </label>
                    <textarea
                      id="snap-improvement-note"
                      rows={3}
                      value={improvementNote}
                      onChange={(e) => setImprovementNote(e.target.value)}
                      placeholder="Share anything Snap or ProofSnap can do better (any language)…"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15 focus:outline-none focus:border-[#D6B26E] resize-none"
                    />
                  </div>

                  {feedbackError && (
                    <p className="text-xs text-[#B42318] dark:text-[#F87171]">{feedbackError}</p>
                  )}

                  {feedbackSaved && (
                    <div className="p-2.5 rounded-xl bg-[#ECFDF5] dark:bg-[#0D1E18] border border-[#45C494]/40 text-xs text-[#0F7652] dark:text-[#45C494] space-y-1.5">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {profile?.role === 'admin'
                            ? `Saved your ${feedbackSaved.rating}/5 rating! Synced to Profile & Chief's Swarm queue.`
                            : `Saved your ${feedbackSaved.rating}/5 rating! Thank you for helping improve ProofSnap.`}
                        </span>
                      </div>
                      {profile?.role === 'admin' && onNavigate && (
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate('swarm');
                            handleClose();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 cursor-pointer"
                        >
                          <span>Open Chief&apos;s Agent Swarm</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingFeedback || !selectedRating}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
                  >
                    {submittingFeedback ? 'Saving Feedback…' : 'Submit Support Feedback'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Floating Bottom-Right Animated Mascot Launcher */}
      <div className="pointer-events-auto relative flex items-center gap-2.5">
        {/* Contextual Micro-Bubble (Hover Smile prompt OR Close Thumbs-Up confirmation) */}
        {!open && (hovered || showThumbsUp) && (
          <div
            role="status"
            className="lp-aperture-panel px-3 py-1.5 rounded-xl bg-[#0D0D11] text-[#F5F3EE] border border-[#D6B26E]/45 shadow-lg text-xs font-medium whitespace-nowrap"
          >
            {showThumbsUp ? 'All set! Here whenever you need me.' : 'Hi! Click Snap for support'}
          </div>
        )}

        <button
          type="button"
          onClick={() => (open ? handleClose() : handleOpen())}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          aria-label={open ? 'Close ProofSnap Support Agent' : 'Open ProofSnap Support Agent'}
          aria-expanded={open}
          className="group relative flex items-center justify-center w-[78px] h-[78px] sm:w-[86px] sm:h-[86px] rounded-full bg-transparent focus-visible:outline-2 focus-visible:outline-[#D6B26E] focus-visible:outline-offset-2 transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer"
        >
          {/* Subtle ambient obsidian-gold aura behind transparent hovering mascot */}
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full bg-radial from-[#D6B26E]/22 via-[#0A0A0E]/35 to-transparent blur-md pointer-events-none"
          />
          <ProofSnapMascot mood={launcherMood} size={82} className="relative z-10 drop-shadow-[0_10px_18px_rgba(0,0,0,0.42)]" />
        </button>
      </div>
    </div>
  );
};
