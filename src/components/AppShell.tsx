import React, { useState } from 'react';
import {
  Bookmark,
  Building2,
  Calculator,
  ClipboardList,
  Compass,
  Eye,
  GitCompare,
  Kanban,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PhoneCall,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  Users,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { AppRoute, UserRole, VerificationStatus } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { canAccessRoute } from '../utils/permissions';

interface NavGroup {
  label: string;
  items: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[];
}

interface AppShellProps {
  children: React.ReactNode;
  onAddProperty: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({ children, onAddProperty }) => {
  const {
    route,
    setRoute,
    theme,
    toggleTheme,
    calls,
    compareIds,
    properties,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    setPortalView,
    openAuthModal,
    signOut,
    startUploadProperty,
    toasts,
    dismissToast,
  } = useTlcStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdminView = isStaffSession && portalView === 'admin';
  const unloggedCallsCount = calls.filter((c) => c.status === 'Unlogged').length;
  const savedCount = properties.filter((p) => p.isFavorite).length;
  const pendingUploadCount = properties.filter(
    (p) =>
      p.verificationStatus === VerificationStatus.PENDING ||
      p.approvalStatus === 'Pending Review'
  ).length;

  const adminNavGroups: NavGroup[] = [
    {
      label: 'Admin Operations',
      items: [
        { id: 'dashboard', label: 'Admin Dashboard', icon: LayoutDashboard },
        { id: 'explore', label: 'Inventory', icon: Compass },
        { id: 'upload', label: 'Upload & Review', icon: Upload, badge: pendingUploadCount || undefined },
        { id: 'projects', label: 'Projects', icon: Building2 },
        { id: 'calls', label: 'Calls', icon: PhoneCall, badge: unloggedCallsCount || undefined },
        { id: 'crm', label: 'CRM Leads', icon: Users },
      ],
    },
    {
      label: 'Deals & Matching',
      items: [
        { id: 'pipeline', label: 'Deal Pipeline', icon: Kanban },
        { id: 'matcher', label: 'Client Matcher', icon: Sparkles },
        { id: 'compare', label: 'Compare', icon: GitCompare, badge: compareIds.length || undefined },
        { id: 'saved', label: 'Saved', icon: Bookmark, badge: savedCount || undefined },
      ],
    },
    {
      label: 'Management & Controls',
      items: [
        { id: 'tenants', label: 'Tenants & Leases', icon: UserCheck },
        { id: 'pune-intel', label: 'Pune Intelligence', icon: MapPin },
        { id: 'brokerage-calc', label: 'Brokerage Math', icon: Calculator },
        { id: 'daily-ops', label: 'Daily POA / EOD', icon: ClipboardList },
        { id: 'settings', label: 'Settings & Users', icon: Settings },
      ],
    },
  ];

  const publicNavGroups: NavGroup[] = [
    {
      label: 'Explore Real Estate',
      items: [
        { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
        { id: 'explore', label: 'Properties', icon: Compass },
        { id: 'projects', label: 'New Projects', icon: Building2 },
        { id: 'matcher', label: 'Find a Property', icon: Sparkles },
      ],
    },
    {
      label: 'Shortlist & Tools',
      items: [
        { id: 'compare', label: 'Compare', icon: GitCompare, badge: compareIds.length || undefined },
        { id: 'saved', label: 'Saved', icon: Bookmark, badge: savedCount || undefined },
        { id: 'pune-intel', label: 'Pune Locations', icon: MapPin },
        { id: 'brokerage-calc', label: 'ROI & EMI Tools', icon: Calculator },
      ],
    },
    ...(canAccessRoute(activeAccount.role, 'upload')
      ? [
          {
            label: 'Partner Portal',
            items: [{ id: 'upload' as AppRoute, label: 'Submit Property', icon: Upload }],
          },
        ]
      : []),
  ];

  const navGroups = isAdminView
    ? adminNavGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => canAccessRoute(activeAccount.role, item.id)),
        }))
        .filter((group) => group.items.length > 0)
    : publicNavGroups;

  const routeTitles: Record<AppRoute, string> = {
    dashboard: isAdminView ? 'Admin & Team Operations' : 'The Leasing Company — Pune Real Estate',
    explore: isAdminView ? 'Inventory Explorer' : 'Properties in Pune',
    upload: isAdminView ? 'Property Upload & Approval Studio' : 'List Your Property',
    projects: 'Projects & Developments',
    calls: 'Call Intelligence',
    crm: 'CRM Workspace',
    pipeline: 'Deal Pipeline',
    matcher: isAdminView ? 'Client Requirement Matcher' : 'Property Requirement Matcher',
    compare: 'Side-by-Side Comparison',
    saved: 'Saved Shortlist',
    tenants: 'Tenants, Leases & Vendors',
    'pune-intel': 'Pune Real Estate Guide',
    'brokerage-calc': isAdminView ? 'Brokerage & Deal Calculator' : 'ROI & Brokerage Calculator',
    'daily-ops': 'Daily POA & EOD Ops',
    settings: 'Workspace Settings & User Accounts',
  };

  const handleNav = (id: AppRoute) => {
    setRoute(id);
    setMobileOpen(false);
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#171C20] border-r border-[#E6E3DD] dark:border-[#272E34]">
      <div className="overflow-y-auto px-4 py-5">
        <div className="px-2 pb-5 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <div className="text-[15px] font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
              The Leasing Company
            </div>
            <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {isAdminView ? 'Admin & Team Portal' : 'theleasingcompany.in'}
            </div>
          </button>

          {isStaffSession && (
            <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setPortalView('public');
                  setMobileOpen(false);
                }}
                className={`py-1.5 rounded-md transition-colors ${
                  !isAdminView
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                Public Site
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalView('admin');
                  setMobileOpen(false);
                }}
                className={`py-1.5 rounded-md transition-colors ${
                  isAdminView
                    ? 'bg-[#E96932] text-[#121619]'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                Admin Portal
              </button>
            </div>
          )}
        </div>

        <nav className="mt-4 space-y-6" aria-label="Workspace Navigation">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#737C82] dark:text-[#8E989E]">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                          : 'text-[#444D52] hover:bg-[#F4F2EE] hover:text-[#202629] dark:text-[#B4BDC2] dark:hover:bg-[#20272C] dark:hover:text-[#F5F5F2]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8] ml-2">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="p-4 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2.5">
        {isAuthenticated ? (
          <>
            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
              <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                {activeAccount.name}
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                {activeAccount.role}
                {activeAccount.status !== 'Active' ? ` · ${activeAccount.status}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openAuthModal(isStaffSession ? 'team' : 'signin')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{isStaffSession ? 'Team Session' : 'Account'}</span>
              </button>
              <button
                type="button"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
                className="p-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#FEE2E2] hover:text-[#DC2626] dark:hover:bg-[#2F1515]"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Join</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal('team')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Lock className="w-3 h-3" />
              <span>TLC Team &amp; Admin Portal</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const quickHeaderLinks: [AppRoute, string][] = isAdminView
    ? [
        ['explore', 'Inventory'],
        ['upload', 'Upload'],
        ['crm', 'CRM'],
        ['matcher', 'Matcher'],
      ]
    : [
        ['explore', 'Properties'],
        ['projects', 'Projects'],
        ['matcher', 'Find Space'],
        ['pune-intel', 'Pune Guide'],
      ];

  return (
    <div className="min-h-screen flex bg-[#F8F7F4] text-[#202629] dark:bg-[#121619] dark:text-[#F5F5F2]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]"
            >
              <X className="w-4 h-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-6 px-4 sm:px-6 bg-white/95 dark:bg-[#171C20]/95 backdrop-blur border-b border-[#E6E3DD] dark:border-[#272E34] no-print">
          {/* Zone 1: Breadcrumb / Context Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                {isAdminView ? 'Admin Portal' : 'theleasingcompany.in'}
              </span>
              <span className="hidden sm:inline text-[#A2A9AD]" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                {routeTitles[route]}
              </h1>
            </div>
          </div>

          {/* Zone 2: Quick Primary Views */}
          <nav className="hidden xl:flex items-center gap-6 text-sm font-medium text-[#525A5F] dark:text-[#A5AEB4]">
            {quickHeaderLinks
              .filter(([id]) => canAccessRoute(activeAccount.role, id))
              .map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRoute(id)}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#202629] dark:hover:text-[#F5F5F2] ${
                    route === id
                      ? 'text-[#202629] dark:text-[#F5F5F2] underline underline-offset-4 decoration-[#E96932]'
                      : ''
                  }`}
                >
                  {label}
                </button>
              ))}
          </nav>

          {/* Zone 3: Auth + View Toggle + Theme + Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            {isStaffSession ? (
              <button
                type="button"
                onClick={() => setPortalView(isAdminView ? 'public' : 'admin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap"
              >
                {isAdminView ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>View Public Site</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>Admin Portal</span>
                  </>
                )}
              </button>
            ) : !isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#202629] dark:border-[#F5F5F2] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
                >
                  <span>Create Account</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#E96932]" />
                <span>{activeAccount.name.split(' ')[0]} · {activeAccount.role}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className="p-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[#444D52] dark:text-[#C5CDD2]"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (canAccessRoute(activeAccount.role, 'upload')) {
                  startUploadProperty(null);
                } else {
                  onAddProperty();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAdminView ? 'Upload Property' : 'List Property'}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-[#171C20] border-t border-[#E6E3DD] dark:border-[#272E34] grid grid-cols-5 no-print"
      >
        {(
          (isAdminView
            ? [
                ['dashboard', 'Admin', LayoutDashboard],
                ['explore', 'Inventory', Compass],
                ['upload', 'Upload', Upload],
                ['crm', 'CRM', Users],
                ['matcher', 'Matcher', Sparkles],
              ]
            : [
                ['dashboard', 'Home', LayoutDashboard],
                ['explore', 'Properties', Compass],
                ['projects', 'Projects', Building2],
                ['matcher', 'Match', Sparkles],
                ['saved', 'Saved', Bookmark],
              ]) as [AppRoute, string, React.ComponentType<{ className?: string }>][]
        ).map(([id, label, Icon]) => {
          const active = route === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNav(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-[#E96932]'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-5 right-4 z-50 space-y-2 max-w-sm no-print">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#1C2226] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] shadow-sm"
            >
              <span>{t.title}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#646D72] hover:text-[#202629] dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
