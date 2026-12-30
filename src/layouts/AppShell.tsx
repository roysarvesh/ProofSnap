import React, { useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  ClipboardCheck,
  ShieldCheck,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
  RotateCcw,
  Link2,
  ShieldAlert,
  Banknote,
  UserCircle2,
  Globe2,
  Landmark,
  Cpu,
} from 'lucide-react';
import type { DemoAccountInfo, UserProfile } from '../types/domain';
import { humanizeLabel } from '../utils/format';
import { ProofSnapLogo } from '../components/brand/ProofSnapLogo';
import { ThemeToggleButton } from '../components/ui/ThemeToggleButton';

export type WorkspaceMode = 'rentals' | 'insurance';

export type NavSection =
  | 'admin_panel'
  | 'overview'
  | 'properties'
  | 'inspections'
  | 'rent'
  | 'deposits'
  | 'cfo'
  | 'claims'
  | 'timeline'
  | 'comparisons'
  | 'trust'
  | 'reports'
  | 'annexure'
  | 'swarm'
  | 'team'
  | 'profile'
  | 'settings';

interface AppShellProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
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

interface SidebarNavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchSections: NavSection[];
}

function getStreamlinedNavItems(
  workspaceMode: WorkspaceMode,
  role: UserProfile['role'],
): SidebarNavItem[] {
  const isAdmin = role === 'admin';

  if (workspaceMode === 'insurance') {
    const items: SidebarNavItem[] = [
      {
        id: 'claims',
        label: 'FNOL Claims Desk',
        icon: ShieldAlert,
        matchSections: ['claims'],
      },
      {
        id: 'trust',
        label: 'Trust Analyzer',
        icon: ShieldCheck,
        matchSections: ['trust'],
      },
      {
        id: 'reports',
        label: 'Audit & Exports',
        icon: FileText,
        matchSections: ['reports', 'team', 'settings'],
      },
    ];
    if (isAdmin) {
      items.unshift({
        id: 'admin_panel',
        label: 'Admin Panel',
        icon: ShieldCheck,
        matchSections: ['admin_panel'],
      });
      items.push({
        id: 'swarm',
        label: 'Agent Swarm',
        icon: Cpu,
        matchSections: ['swarm'],
      });
    }
    items.push({
      id: 'profile',
      label: 'My Profile',
      icon: UserCircle2,
      matchSections: ['profile'],
    });
    return items;
  }

  // Rental Portfolio Mode — strictly role-scoped; Agent Swarm is Master Admin only
  if (role === 'tenant') {
    return [
      {
        id: 'overview',
        label: 'Overview',
        icon: LayoutDashboard,
        matchSections: ['overview'],
      },
      {
        id: 'inspections',
        label: 'Inspections',
        icon: ClipboardCheck,
        matchSections: ['inspections', 'comparisons', 'timeline', 'properties'],
      },
      {
        id: 'rent',
        label: 'Rent & Deposits',
        icon: Banknote,
        matchSections: ['rent', 'deposits', 'cfo'],
      },
      {
        id: 'profile',
        label: 'My Profile',
        icon: UserCircle2,
        matchSections: ['profile', 'reports', 'trust', 'team', 'settings'],
      },
    ];
  }

  const items: SidebarNavItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: LayoutDashboard,
      matchSections: ['overview'],
    },
    {
      id: 'properties',
      label: 'Properties',
      icon: Building2,
      matchSections: ['properties'],
    },
    {
      id: 'inspections',
      label: 'Inspections',
      icon: ClipboardCheck,
      matchSections: ['inspections', 'comparisons', 'timeline'],
    },
    {
      id: 'rent',
      label: 'Rent & Deposits',
      icon: Banknote,
      matchSections: ['rent', 'deposits'],
    },
    {
      id: 'cfo',
      label: 'Agentic CFO',
      icon: Landmark,
      matchSections: ['cfo'],
    },
    {
      id: 'annexure',
      label: 'WhatsApp Annexures',
      icon: Link2,
      matchSections: ['annexure'],
    },
    {
      id: 'reports',
      label: 'Reports & Audit',
      icon: FileText,
      matchSections: ['reports', 'trust', 'team', 'settings'],
    },
  ];

  if (isAdmin) {
    items.unshift({
      id: 'admin_panel',
      label: 'Admin Panel',
      icon: ShieldCheck,
      matchSections: ['admin_panel'],
    });
    items.splice(6, 0, {
      id: 'swarm',
      label: 'Agent Swarm',
      icon: Cpu,
      matchSections: ['swarm'],
    });
  }

  return items;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  onSelectNav,
  workspaceMode,
  onChangeWorkspaceMode,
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

  const navItems = getStreamlinedNavItems(workspaceMode, profile.role);
  const effectiveTimezone =
    profile.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0A0A0D] text-[#F5F3EE]">
      {/* Animated Brand Logo */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
        <button
          type="button"
          onClick={() => {
            onSelectNav(
              workspaceMode === 'insurance'
                ? 'claims'
                : profile.role === 'admin'
                  ? 'admin_panel'
                  : 'overview',
            );
            setMobileOpen(false);
          }}
          className="cursor-pointer lp-focus-ring rounded"
          aria-label="ProofSnap Home"
        >
          <ProofSnapLogo size={28} showWordmark tone="dark" />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-[#A3A09A] hover:text-[#F5F3EE]"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Product Mode Switcher: Rental Portfolio vs. Insurance Claims (Sidebar-scoped, keeps top bar clean) */}
      <div className="px-3 pt-4 pb-2">
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-[#13131A] border border-white/10"
          role="tablist"
          aria-label="Workspace mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'rentals'}
            onClick={() => {
              onChangeWorkspaceMode('rentals');
              setMobileOpen(false);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[7px] text-xs font-medium transition-all cursor-pointer ${
              workspaceMode === 'rentals'
                ? 'bg-[#20202A] text-[#D6B26E] border border-[#D6B26E]/35 shadow-sm'
                : 'text-[#8E8B84] hover:text-[#F5F3EE] border border-transparent'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Rentals</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'insurance'}
            onClick={() => {
              onChangeWorkspaceMode('insurance');
              setMobileOpen(false);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[7px] text-xs font-medium transition-all cursor-pointer ${
              workspaceMode === 'insurance'
                ? 'bg-[#20202A] text-[#D6B26E] border border-[#D6B26E]/35 shadow-sm'
                : 'text-[#8E8B84] hover:text-[#F5F3EE] border border-transparent'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Insurance</span>
          </button>
        </div>
      </div>

      {/* Primary Role-Scoped Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.matchSections.includes(activeNav);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectNav(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-[13.5px] rounded-[9px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#19191F] text-[#F5F3EE] font-medium border border-[#D6B26E]/35 translate-x-0.5'
                  : 'text-[#A3A09A] hover:bg-white/[0.05] hover:text-[#F5F3EE] border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-[#D6B26E]' : 'text-[#84817B]'}`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Footer + Global Timezone + Settings Shortcut */}
      <div className="p-4 border-t border-white/10 bg-[#070709]">
        <button
          type="button"
          onClick={() => {
            onSelectNav('profile');
            setMobileOpen(false);
          }}
          className={`w-full text-left min-w-0 p-2 -mx-2 rounded-lg transition-colors cursor-pointer group ${
            activeNav === 'profile' ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
          }`}
          title="View and edit your global profile, timezone, and support cases"
        >
          <p className="text-sm font-medium text-[#F5F3EE] group-hover:text-[#D6B26E] transition-colors truncate">
            {profile.displayName}
          </p>
          <p className="text-xs text-[#9C9992] truncate">
            {humanizeLabel(profile.role)} · {profile.email}
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9C9992] truncate max-w-full">
            <Globe2 className="w-3 h-3 text-[#D6B26E] shrink-0" />
            <span className="truncate">
              {profile.country ? `${profile.country} · ` : ''}
              {effectiveTimezone}
            </span>
          </p>
          {profile.role === 'admin' && !isDemoSession && (
            <p className="mt-1 text-[11px] font-mono text-[#D6B26E] font-medium">
              MASTER ADMIN · FULL ACCESS
            </p>
          )}
          {isDemoSession && (
            <p className="mt-1 text-[11px] font-mono text-[#D6B26E] font-medium">
              SAMPLE WORKSPACE · ISOLATED
            </p>
          )}
        </button>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onSignOut}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#E5E2DA] bg-[#141419] border border-white/12 rounded-[9px] hover:bg-[#1E1E26] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isDemoSession ? 'Exit Sample' : 'Sign Out'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectNav('settings');
              setMobileOpen(false);
            }}
            className={`p-2 rounded-[9px] border transition-colors cursor-pointer ${
              activeNav === 'settings'
                ? 'bg-[#20202A] border-[#D6B26E]/40 text-[#D6B26E]'
                : 'bg-[#141419] border-white/12 text-[#A3A09A] hover:text-white hover:bg-[#1E1E26]'
            }`}
            aria-label="Workspace settings"
            title="Workspace settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="ps-workspace-canvas min-h-screen bg-[#F6F4EF] dark:bg-[#050506] text-[#0E0E11] dark:text-[#F5F3EE] flex transition-colors duration-200">
      {/* Desktop Obsidian Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-black/10 dark:border-white/10">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Top Bar with Icon-Only Global Dark/Light Button on Every Page */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0A0A0D]/95 backdrop-blur-md border-b border-[#E6E2D8] dark:border-white/10 px-4 lg:px-8 flex items-center justify-between gap-4 transition-colors duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#43434A] dark:text-[#B8B5AD] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              {breadcrumb.map((part, i) => (
                <React.Fragment key={`${part}-${i}`}>
                  {i > 0 && <span className="text-[#9E9B93] dark:text-[#66645E]">/</span>}
                  <span
                    className={
                      i === breadcrumb.length - 1
                        ? 'font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate'
                        : 'text-[#686871] dark:text-[#8E8B84] truncate'
                    }
                  >
                    {part}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:bg-[#222229] dark:hover:bg-[#E5C585] rounded-[9px] transition-colors whitespace-nowrap shrink-0 cursor-pointer lp-detent-card"
              >
                <Plus className="w-3.5 h-3.5 text-[#D6B26E] dark:text-[#070708]" />
                <span>{primaryAction.label}</span>
              </button>
            )}
            <ThemeToggleButton />
          </div>
        </header>

        {/* Main Viewport with Macro Page-Transition Animation */}
        <main className="ps-workspace-main flex-1 px-4 py-6 lg:px-8 lg:py-8 max-w-[1280px] w-full mx-auto">
          {isDemoSession && (
            <div className="mb-6 bg-[#111115] text-[#F5F3EE] border border-[#D6B26E]/35 rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-[#C8C5BD] leading-relaxed">
                <span className="font-mono font-semibold text-[#D6B26E]">SAMPLE WORKSPACE</span> —
                Fictional accounts, multi-timezone records, synthetic photographs, and reports
                are isolated from live Firestore records.
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onSwitchDemoAccount && demoAccounts.length > 0 && (
                  <select
                    aria-label="Switch sample persona"
                    value={profile.uid}
                    onChange={(e) => onSwitchDemoAccount(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-[#1A1A21] border border-white/15 text-[#F5F3EE] rounded-lg"
                  >
                    {demoAccounts.map((a) => (
                      <option key={a.uid} value={a.uid}>
                        {a.name} ({humanizeLabel(a.role)})
                      </option>
                    ))}
                  </select>
                )}
                {onResetDemoData &&
                  (profile.role === 'property_manager' ||
                    profile.role === 'landlord' ||
                    profile.role === 'admin') && (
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
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#D6B26E] bg-[#1A1A21] border border-[#D6B26E]/35 hover:bg-[#24242D] rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{resetting ? 'Resetting…' : 'Reset Sample'}</span>
                    </button>
                  )}
              </div>
            </div>
          )}
          <div key={activeNav} className="ps-page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
