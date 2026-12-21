import React, { useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  ClipboardCheck,
  History,
  SlidersHorizontal,
  ShieldCheck,
  FileText,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { DemoAccountInfo, UserProfile } from '../types/domain';
import { humanizeLabel } from '../utils/format';

export type NavSection =
  | 'overview'
  | 'properties'
  | 'inspections'
  | 'timeline'
  | 'comparisons'
  | 'trust'
  | 'reports'
  | 'team'
  | 'settings';

interface AppShellProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  breadcrumb: string[];
  primaryAction?: { label: string; onClick: () => void };
  profile: UserProfile;
  isDemoSession?: boolean;
  demoAccounts?: DemoAccountInfo[];
  onSwitchDemoAccount?: (uid: string) => Promise<void>;
  onResetDemoData?: () => Promise<void>;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'properties', label: 'Properties', icon: Building2 },
  { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
  { id: 'timeline', label: 'Evidence Timeline', icon: History },
  { id: 'comparisons', label: 'Comparisons', icon: SlidersHorizontal },
  { id: 'trust', label: 'Trust Analyzer', icon: ShieldCheck },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'team', label: 'Team & Audit', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  onSelectNav,
  breadcrumb,
  primaryAction,
  profile,
  isDemoSession = false,
  demoAccounts = [],
  onSwitchDemoAccount,
  onResetDemoData,
  onSignOut,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#E6E3DC]">
        <button
          type="button"
          onClick={() => {
            onSelectNav('overview');
            setMobileOpen(false);
          }}
          className="text-lg font-semibold tracking-tight text-[#0F1E36] font-[var(--font-display)] whitespace-nowrap cursor-pointer"
        >
          ProofSnap 2.0
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-[#526071] hover:text-[#0F1E36]"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectNav(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#0F1E36] text-white font-medium'
                  : 'text-[#42526E] hover:bg-[#EFECE6] hover:text-[#0F1E36]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#E6E3DC] bg-[#F8F7F4]/60">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#0F1E36] truncate">{profile.displayName}</p>
          <p className="text-xs text-[#6B778C] truncate">
            {humanizeLabel(profile.role)} · {profile.email}
          </p>
          {isDemoSession && (
            <p className="mt-1 text-[11px] font-mono text-[#B45309] font-medium">
              DEMO MODE · FICTIONAL ACCOUNT
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#42526E] bg-white border border-[#E6E3DC] rounded-lg hover:bg-[#F3F1EC] hover:text-[#0F1E36] transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isDemoSession ? 'Exit Demo Mode' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E6E3DC]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F1E36]/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] bg-white border-r border-[#E6E3DC] z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-[#E6E3DC] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#42526E] hover:text-[#0F1E36]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              {breadcrumb.map((part, i) => (
                <React.Fragment key={`${part}-${i}`}>
                  {i > 0 && <span className="text-[#97A0AF]">/</span>}
                  <span
                    className={
                      i === breadcrumb.length - 1
                        ? 'font-semibold text-[#0F1E36] truncate'
                        : 'text-[#6B778C] truncate'
                    }
                  >
                    {part}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{primaryAction.label}</span>
            </button>
          )}
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 max-w-[1280px] w-full mx-auto">
          {isDemoSession && (
            <div className="mb-6 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-[#92400E] leading-relaxed">
                <span className="font-mono font-semibold">DEMO DATA · ISOLATED SANDBOX</span> — All
                accounts, timestamps (Asia/Kolkata), synthetic photographs, and reports are
                demonstration data and never touch production Firestore records.
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onSwitchDemoAccount && demoAccounts.length > 0 && (
                  <select
                    aria-label="Switch demo persona"
                    value={profile.uid}
                    onChange={(e) => onSwitchDemoAccount(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-[#F59E0B]/50 text-[#0F1E36] rounded-lg"
                  >
                    {demoAccounts.map((a) => (
                      <option key={a.uid} value={a.uid}>
                        {a.name} ({humanizeLabel(a.role)})
                      </option>
                    ))}
                  </select>
                )}
                {onResetDemoData &&
                  (profile.role === 'property_manager' || profile.role === 'landlord') && (
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={async () => {
                        setResetting(true);
                        try {
                          await onResetDemoData();
                        } finally {
                          setResetting(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#92400E] bg-white border border-[#F59E0B]/50 hover:bg-[#FEF3C7] rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{resetting ? 'Resetting…' : 'Reset Demo'}</span>
                    </button>
                  )}
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};

