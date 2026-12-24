import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Headphones,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Save,
  ShieldCheck,
  Star,
  UserCircle2,
} from 'lucide-react';
import {
  GLOBAL_TIMEZONES,
  MASCOT_RATING_META,
  SUPPORT_CATEGORIES,
  type SupportCase,
  type SupportFeedback,
  type SupportPreferredChannel,
  type UserProfile,
  type UserRole,
} from '../types/domain';
import { formatTimestamp, humanizeLabel, toMillis } from '../utils/format';
import { ProofSnapMascot } from '../components/support/ProofSnapMascot';

interface UserProfilePageProps {
  profile: UserProfile;
  propertiesCount: number;
  inspectionsCount: number;
  supportCases: SupportCase[];
  supportFeedback: SupportFeedback[];
  isDemoSession?: boolean;
  onSaveProfile: (updates: {
    displayName: string;
    organization: string;
    role: UserRole;
    phone: string;
    city: string;
    country: string;
    timezone: string;
    preferredLanguage: string;
    supportChannelPreference: SupportPreferredChannel;
  }) => Promise<void>;
  onOpenSupportAgent: () => void;
}

const LANGUAGE_SUGGESTIONS = [
  'English',
  'Hindi',
  'Hinglish',
  'Spanish',
  'French',
  'Arabic',
  'Tamil',
  'Marathi',
  'Bengali',
  'German',
  'Japanese',
  'Portuguese',
];

function getCategoryTitle(catId: string): string {
  if (catId === 'unmatched') return 'Direct Human Escalation';
  return SUPPORT_CATEGORIES.find((c) => c.id === catId)?.shortTitle || humanizeLabel(catId);
}

export const UserProfilePage: React.FC<UserProfilePageProps> = ({
  profile,
  propertiesCount,
  inspectionsCount,
  supportCases,
  supportFeedback,
  isDemoSession = false,
  onSaveProfile,
  onOpenSupportAgent,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [organization, setOrganization] = useState(profile.organization || '');
  const [role, setRole] = useState<UserRole>(
    profile.role === 'admin' ? 'property_manager' : profile.role,
  );
  const [phone, setPhone] = useState(profile.phone || '');
  const [city, setCity] = useState(profile.city || '');
  const [country, setCountry] = useState(profile.country || '');
  const [timezone, setTimezone] = useState(
    profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile.preferredLanguage || 'English',
  );
  const [supportChannelPreference, setSupportChannelPreference] =
    useState<SupportPreferredChannel>(profile.supportChannelPreference || 'both');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync form fields when switching demo persona or reloading profile
  useEffect(() => {
    setDisplayName(profile.displayName || '');
    setOrganization(profile.organization || '');
    setRole(profile.role === 'admin' ? 'property_manager' : profile.role);
    setPhone(profile.phone || '');
    setCity(profile.city || '');
    setCountry(profile.country || '');
    setTimezone(profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    setPreferredLanguage(profile.preferredLanguage || 'English');
    setSupportChannelPreference(profile.supportChannelPreference || 'both');
    setSavedNotice(null);
    setSaveError(null);
  }, [profile]);

  const sortedCases = [...supportCases].sort(
    (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
  );
  const sortedFeedback = [...supportFeedback].sort(
    (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
  );

  const avgRating =
    sortedFeedback.length > 0
      ? (
          sortedFeedback.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
          sortedFeedback.length
        ).toFixed(1)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setSaveError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSavedNotice(null);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        organization: organization.trim(),
        role,
        phone: phone.trim(),
        city: city.trim(),
        country: country.trim(),
        timezone: timezone.trim() || 'UTC',
        preferredLanguage: preferredLanguage.trim() || 'English',
        supportChannelPreference,
      });
      setSavedNotice(
        'Profile saved. Your contact number, email, and language automatically pre-fill Snap Customer Support cases.',
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A742E] dark:text-[#D6B26E]">
            Account Identity & Support Desk
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-[#0E0E11] dark:text-[#F5F3EE] tracking-tight">
            My Profile & Contact Details
          </h1>
          <p className="mt-1 text-sm text-[#526071] dark:text-[#A3A09A] max-w-2xl">
            Manage your verified identity, contact phone number, and language preference. Saved
            details automatically populate support escalations and Case ID receipts.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSupportAgent}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-xs font-semibold bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
        >
          <Headphones className="w-4 h-4" />
          <span>Open Snap Support Agent</span>
        </button>
      </div>

      {/* Identity Overview Strip (Zero-Pill Clean KPI Row) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#686871]">
            Account Role
          </p>
          <p className="mt-1.5 text-lg font-semibold text-[#0F1E36] truncate">
            {humanizeLabel(profile.role)}
          </p>
          <p className="mt-0.5 text-xs text-[#526071] truncate">{profile.email}</p>
        </div>

        <div className="bg-white border border-[#E6E3DC] rounded-xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#686871]">
            Active Scope
          </p>
          <p className="mt-1.5 text-lg font-semibold text-[#0F1E36] tabular-nums">
            {propertiesCount} {propertiesCount === 1 ? 'Property' : 'Properties'}
          </p>
          <p className="mt-0.5 text-xs text-[#526071] tabular-nums">
            {inspectionsCount} inspection record{inspectionsCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-[#E6E3DC] rounded-xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#686871]">
            Support Cases
          </p>
          <p className="mt-1.5 text-lg font-semibold text-[#0F1E36] tabular-nums">
            {sortedCases.length}
          </p>
          <p className="mt-0.5 text-xs text-[#526071]">
            {sortedCases.filter((c) => c.status === 'open').length} open · Tracked by Case ID
          </p>
        </div>

        <div className="bg-white border border-[#E6E3DC] rounded-xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#686871]">
            Support Ratings
          </p>
          <p className="mt-1.5 text-lg font-semibold text-[#0F1E36] tabular-nums">
            {avgRating ? `${avgRating} / 5.0` : 'No ratings yet'}
          </p>
          <p className="mt-0.5 text-xs text-[#526071] tabular-nums">
            {sortedFeedback.length} review{sortedFeedback.length === 1 ? '' : 's'} submitted
          </p>
        </div>
      </div>

      {/* Main 12-Col Grid: Profile Editor (Left 7) + Account Card & Quick Summary (Right 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
            <div className="flex items-center gap-2.5">
              <UserCircle2 className="w-5 h-5 text-[#9A742E] dark:text-[#D6B26E]" />
              <div>
                <h2 className="text-base font-semibold text-[#0F1E36]">
                  Personal & Contact Details
                </h2>
                <p className="text-xs text-[#526071]">
                  Stored in your account record and pre-filled whenever you open a support case.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-[#686871]">
              {isDemoSession ? 'DEMO DB' : 'CLOUD DB'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Full Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Login Email (Verified)
              </label>
              <div className="relative">
                <input
                  id="profile-email"
                  type="email"
                  value={profile.email}
                  readOnly
                  className="w-full px-3 py-2 text-sm bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg text-[#526071] cursor-not-allowed"
                />
                <ShieldCheck
                  className="w-4 h-4 text-[#157F56] absolute right-3 top-1/2 -translate-y-1/2"
                  aria-label="Verified email"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Contact Number (Phone / WhatsApp)
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-[#7A869A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98201 44190"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-city"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                City / Region
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-[#7A869A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="London, New York, Dubai, Mumbai…"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-country"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Country of Residence
              </label>
              <input
                id="profile-country"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="United Kingdom, USA, UAE, India…"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-timezone"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Home Timezone (for Dual-Timezone Evidence Stamps)
              </label>
              <select
                id="profile-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
              >
                {!GLOBAL_TIMEZONES.some((tz) => tz.id === timezone) && timezone && (
                  <option value={timezone}>{timezone}</option>
                )}
                {GLOBAL_TIMEZONES.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-org"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Organization / Property Portfolio
              </label>
              <input
                id="profile-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Individual Resident or Agency Name"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-language"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Preferred Support Language
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-[#7A869A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-language"
                  type="text"
                  list="ps-supported-languages"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  placeholder="English, Hindi, Spanish, Tamil…"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
                />
                <datalist id="ps-supported-languages">
                  {LANGUAGE_SUGGESTIONS.map((lang) => (
                    <option key={lang} value={lang} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label
                htmlFor="profile-role"
                className="block text-xs font-medium text-[#344563] mb-1.5"
              >
                Workspace Role
              </label>
              {isDemoSession || profile.role === 'admin' ? (
                <div className="px-3 py-2 text-sm bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg text-[#526071]">
                  {humanizeLabel(profile.role)}{' '}
                  <span className="text-xs text-[#7A869A]">
                    ({isDemoSession ? 'Switch persona in top bar' : 'Locked'})
                  </span>
                </div>
              ) : (
                <select
                  id="profile-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
                >
                  <option value="landlord">Landlord</option>
                  <option value="property_manager">Property Manager</option>
                  <option value="tenant">Tenant</option>
                </select>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-[#344563] mb-1.5">
                Preferred Escalation Channel
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['email', 'phone', 'both'] as SupportPreferredChannel[]).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setSupportChannelPreference(ch)}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      supportChannelPreference === ch
                        ? 'bg-[#0E0E11] text-[#F5F3EE] border-[#0E0E11]'
                        : 'bg-white text-[#42526E] border-[#DCD8CE] hover:border-[#9A742E]'
                    }`}
                  >
                    {ch === 'email' && <Mail className="w-3.5 h-3.5" />}
                    {ch === 'phone' && <Phone className="w-3.5 h-3.5" />}
                    <span className="capitalize">{ch === 'both' ? 'Both' : ch}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {saveError && (
            <p className="text-xs text-[#B42318] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {saveError}
            </p>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 text-xs text-[#0F6B48] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] font-mono text-[#7A869A]">
              Account ID: {profile.uid}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Profile…' : 'Save Profile Details'}</span>
            </button>
          </div>
        </form>

        {/* Right Column: Verification & Mascot Support Readiness Card */}
        <aside className="lg:col-span-5 bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="shrink-0">
              <ProofSnapMascot mood="hover_smile" size={76} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-mono uppercase tracking-wider text-[#9A742E]">
                Always-On Support
              </p>
              <h2 className="text-base font-semibold text-[#0F1E36] mt-0.5">
                Snap Knows Your Account
              </h2>
              <p className="mt-1 text-xs text-[#526071] leading-relaxed">
                Whenever an issue falls outside standard categories, Snap pre-fills your name,
                email, and contact number so you can register a Case ID in one click.
              </p>
            </div>
          </div>

          <div className="border-t border-[#EFECE6] pt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Pre-filled Name</span>
              <span className="font-medium text-[#0F1E36] truncate">{displayName || '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Pre-filled Email</span>
              <span className="font-medium text-[#0F1E36] truncate">{profile.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Pre-filled Contact No.</span>
              <span className="font-mono text-[#0F1E36] tabular-nums">
                {phone || 'Not added yet'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Support Channel</span>
              <span className="font-medium text-[#0F1E36] capitalize">
                {supportChannelPreference === 'both'
                  ? 'Email & Phone'
                  : supportChannelPreference}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Language</span>
              <span className="font-medium text-[#0F1E36]">{preferredLanguage || 'English'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B778C]">Country &amp; Timezone</span>
              <span className="font-mono text-[11px] text-[#0F1E36] truncate">
                {country ? `${country} · ` : ''}
                {timezone}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSupportAgent}
            className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold border border-[#DCD8CE] hover:border-[#D6B26E] text-[#0F1E36] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#9A742E]" />
            <span>Ask Snap in Any Language or Rate Support</span>
          </button>
        </aside>
      </div>

      {/* Registered Support Cases Ledger */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1E36]">
              My Registered Support Cases ({sortedCases.length})
            </h2>
            <p className="text-xs text-[#526071] mt-0.5">
              Tracked escalations logged with official Case ID, timestamp, email, and contact number.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSupportAgent}
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-[#DCD8CE] hover:border-[#D6B26E] text-[#0F1E36] cursor-pointer"
          >
            Ask Snap / Register Case
          </button>
        </div>

        {sortedCases.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F1E36]">No escalated support cases yet</p>
            <p className="text-xs text-[#6B778C] max-w-md mx-auto">
              Click the Snap mascot at the bottom-right anytime to troubleshoot ProofSnap workflows
              in any language or open a direct Email/Phone support case.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE6]">
            {sortedCases.map((c) => (
              <div key={c.id} className="px-6 py-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#9A742E] dark:text-[#D6B26E]">
                      {c.caseNumber}
                    </span>
                    <span className="text-[#97A0AF]">·</span>
                    <span className="font-semibold text-[#0F1E36]">{c.subject}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                    <span className="text-[#0F6B48] uppercase">{humanizeLabel(c.status)}</span>
                    <span className="text-[#97A0AF]">·</span>
                    <span className="text-[#6B778C]">{formatTimestamp(c.createdAt)}</span>
                  </div>
                </div>

                <p className="text-xs text-[#42526E] leading-relaxed">{c.description}</p>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6B778C]">
                  <span>Category: {getCategoryTitle(c.category)}</span>
                  <span>·</span>
                  <span>Language: {c.detectedLanguage}</span>
                  <span>·</span>
                  <span>
                    Contact: {c.userName} ({c.userEmail}
                    {c.contactNumber ? ` / ${c.contactNumber}` : ''})
                  </span>
                  <span>·</span>
                  <span className="capitalize">
                    Channel: {c.preferredChannel === 'both' ? 'Email & Phone' : c.preferredChannel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Support Feedback History (with 5-Expression Mini Mascot) */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC]">
          <h2 className="text-base font-semibold text-[#0F1E36]">
            My Support Agent Feedback ({sortedFeedback.length})
          </h2>
          <p className="text-xs text-[#526071] mt-0.5">
            Your 1–5 star ratings and improvement suggestions submitted to Snap Customer Support.
          </p>
        </div>

        {sortedFeedback.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F1E36]">No support feedback submitted yet</p>
            <p className="text-xs text-[#6B778C]">
              Open Snap and switch to the “Rate Agent” tab to try all 5 animated mascot reactions.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE6]">
            {sortedFeedback.map((fb) => {
              const safeRating = (Math.min(5, Math.max(1, Math.round(fb.rating))) as
                | 1
                | 2
                | 3
                | 4
                | 5);
              const meta = MASCOT_RATING_META[safeRating];
              return (
                <div key={fb.id} className="px-6 py-4 flex items-start gap-4">
                  <div className="shrink-0">
                    <ProofSnapMascot mood={meta.mood} size={52} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5" aria-label={`${safeRating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= safeRating
                                  ? 'fill-[#D6B26E] text-[#D6B26E]'
                                  : 'text-[#D8D3C7]'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-semibold text-[#0F1E36]">
                          {safeRating}/5 · {fb.moodLabel || meta.label}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-[#6B778C] tabular-nums">
                        {formatTimestamp(fb.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#42526E] leading-relaxed">
                      {fb.improvementNote
                        ? fb.improvementNote
                        : 'No additional improvement notes provided.'}
                    </p>
                    {(fb.category || fb.caseNumber) && (
                      <p className="text-[11px] font-mono text-[#7A869A]">
                        {fb.category ? `Topic: ${getCategoryTitle(fb.category)}` : ''}
                        {fb.category && fb.caseNumber ? ' · ' : ''}
                        {fb.caseNumber ? `Ref: ${fb.caseNumber}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
