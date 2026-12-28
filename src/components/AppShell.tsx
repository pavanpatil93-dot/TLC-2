import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { openModal } from '../utils/modalLifecycle';
import {
  BarChart3,
  Bookmark,
  Building2,
  Briefcase,
  Calculator,
  Calendar,
  Compass,
  Eye,
  GitCompare,
  LayoutDashboard,
  Home,
  LineChart,
  UserRound,
  Handshake,
  ListChecks,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Video,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AppRoute, PrimaryRoleCategory, VerificationStatus, InventoryTab, UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import {
  canAccessRoute,
  canApprovePublish,
  getDefaultRouteForRole,
  getPrimaryRoleCategory,
} from '../utils/permissions';
import { isReverificationRequiredProperty } from '../utils/masterSheetSync';
import { getListingsForAccount } from '../screens/RoleDashboardScreen';
import { TlcLogo } from './TlcLogo';
import { InstallAppButton } from './InstallAppButton';
import { OfflineNotice } from './OfflineNotice';
import { makePublicSearchSnapshot, serializePublicSearch } from '../utils/publicSearchUrl';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

interface MobileNavSlot {
  id: AppRoute | 'auth';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  active: boolean;
}

interface AppShellProps {
  children: React.ReactNode;
  onAddProperty: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({ children, onAddProperty }) => {
  const {
    route,
    setRoute,
    setFilter,
    resetFilter,
    filter,
    theme,
    toggleTheme,
    properties,
    ownListingSummaries = [],
    enquiries,
    shortlistIds,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    setPortalView,
    openAuthModal,
    signOut,
    startUploadProperty,
    adminSummary,
    toasts,
    dismissToast,
  } = useTlcStore();

  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerId = useId();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const drawerController = useRef<ReturnType<typeof openModal> | null>(null);
  const closeMobileDrawer = useCallback(() => {
    drawerController.current?.dispose();
    setMobileOpen(false);
  }, []);

  const rawCategory = getPrimaryRoleCategory(activeAccount.role);
  const effectiveRole: PrimaryRoleCategory =
    rawCategory === 'admin' && portalView === 'public' ? 'guest' : rawCategory;
  const isAdminView = effectiveRole === 'admin';
  const publicNavigation = effectiveRole === 'guest';
  useLayoutEffect(() => {
    if (!mobileOpen || !drawerRef.current) return;
    const dialog = drawerRef.current;
    const previousOverflow = document.body.style.overflow;
    const controller = openModal(dialog, {
      initialFocus: dialog.querySelector<HTMLElement>('[data-drawer-close]') ?? undefined,
      onDismiss: () => setMobileOpen(false),
    });
    drawerController.current = controller;
    document.body.style.overflow = 'hidden';
    return () => {
      controller.dispose();
      drawerController.current = null;
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);
  useLayoutEffect(() => {
    const wasOpen = drawerRef.current?.open;
    closeMobileDrawer();
    if (wasOpen) mainRef.current?.focus({ preventScroll: true });
  }, [route, activeAccount.id, activeAccount.role, activeAccount.status, isAuthenticated, portalView, closeMobileDrawer]);
  useLayoutEffect(() => {
    if (!mobileOpen || publicNavigation) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeAtDesktop = () => {
      if (!desktop.matches) return;
      const wasOpen = drawerRef.current?.open;
      closeMobileDrawer();
      if (wasOpen) mainRef.current?.focus({ preventScroll: true });
    };
    closeAtDesktop();
    desktop.addEventListener('change', closeAtDesktop);
    return () => desktop.removeEventListener('change', closeAtDesktop);
  }, [mobileOpen, publicNavigation, closeMobileDrawer]);

  const savedCount = useMemo(
    () => properties.filter((p) => shortlistIds.includes(p.id) || p.isFavorite).length,
    [properties, shortlistIds]
  );

  const pendingVerificationCount = useMemo(
    () =>
      properties.filter(
        (p) =>
          p.verificationStatus === VerificationStatus.PENDING ||
          p.approvalStatus === 'Pending Review'
      ).length,
    [properties]
  );

  const reverificationRequiredCount = useMemo(
    () => properties.filter(isReverificationRequiredProperty).length,
    [properties]
  );

  const myListings = useMemo(
    () => getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name),
    [ownListingSummaries, activeAccount.id, activeAccount.name]
  );

  const myListingIds = useMemo(() => new Set(myListings.map((p) => p.id)), [myListings]);

  const roleEnquiryCount = useMemo(() => {
    if (effectiveRole === 'admin') {
      return enquiries.filter((e) => e.status !== 'Closed').length;
    }
    if (effectiveRole === 'owner') {
      return enquiries.filter(
        (e) =>
          e.status !== 'Closed' &&
          (e.ownerAccountId === activeAccount.id ||
            (e.propertyId && myListingIds.has(e.propertyId)))
      ).length;
    }
    if (effectiveRole === 'broker') return enquiries.filter(e => e.status !== 'Closed').length;
    if (effectiveRole === 'client') {
      return enquiries.filter(
        (e) => e.status !== 'Closed' && e.requesterId === activeAccount.id
      ).length;
    }
    return 0;
  }, [effectiveRole, enquiries, activeAccount.id, myListingIds]);

  // Role-specific streamlined navigation: max 5 primary items per workspace; secondary actions live in contextual menus.
  const navGroups = useMemo<NavGroup[]>(() => {
    switch (effectiveRole) {
      case 'client':
        return [
          {
            label: 'Client / Investor',
            items: [
              { id: 'role-dashboard', label: 'Client Dashboard', icon: LayoutDashboard },
              { id: 'explore', label: 'Explore Properties', icon: Compass },
              { id: 'projects', label: 'Projects', icon: Building2 },
              { id: 'flex', label: 'Flex Coworking', icon: Building2 },
              {
                id: 'enquiries',
                label: 'Enquiries & Visits',
                icon: Calendar,
                badge: roleEnquiryCount || undefined,
              },
            ],
          },
          {
            label: 'More & Tools',
            items: [
              { id: 'saved', label: 'Shortlist', icon: Bookmark, badge: savedCount || undefined },
              { id: 'shorts', label: 'TLC Reels', icon: Compass },
              { id: 'services', label: 'Commercial Services', icon: Briefcase },
              { id: 'compare', label: 'Compare Properties', icon: GitCompare },
              { id: 'brokerage-calc', label: 'Commercial Calculators', icon: Calculator },
              { id: 'pune-intel', label: 'Market Intelligence', icon: LineChart },
            ],
          },
        ];

      case 'broker':
        return [
          {
            label: 'Broker Workspace',
            items: [
              { id: 'role-dashboard', label: 'Broker Dashboard', icon: LayoutDashboard },
              { id: 'explore', label: 'Explore Inventory', icon: Compass },
              {
                id: 'my-listings',
                label: 'My Listings',
                icon: ListChecks,
                badge: myListings.length || undefined,
              },
              {
                id: 'enquiries',
                label: 'Enquiries & Visits',
                icon: MessageSquare,
                badge: roleEnquiryCount || undefined,
              },
              { id: 'tlc-connect', label: 'TLC Connect', icon: Users },
            ],
          },
          {
            label: 'More & Tools',
            items: [
              { id: 'share-intake', label: '+ Add / Intake', icon: Upload },
              { id: 'pipeline', label: 'My Deals & Brokerage', icon: Briefcase },
              {
                id: 'reverification',
                label: 'Reverification Required',
                icon: ShieldAlert,
                badge: reverificationRequiredCount || undefined,
              },
              { id: 'matcher', label: 'Requirement Matcher', icon: Sparkles },
              { id: 'saved', label: 'Shortlist', icon: Bookmark, badge: savedCount || undefined },
              { id: 'projects', label: 'Projects', icon: Building2 },
              { id: 'flex', label: 'Flex Coworking', icon: Building2 },
              { id: 'shorts', label: 'TLC Reels', icon: Compass },
              { id: 'services', label: 'Commercial Services', icon: Briefcase },
              { id: 'compare', label: 'Compare Properties', icon: GitCompare },
              { id: 'brokerage-calc', label: 'Commercial Calculators', icon: Calculator },
              { id: 'pune-intel', label: 'Market Intelligence & Copy', icon: BarChart3 },
              { id: 'settings', label: 'Profile & Settings', icon: Settings },
            ],
          },
        ];

      case 'owner':
        if (activeAccount.role === UserRole.DEVELOPER) {
          return [
            {
              label: 'Developer Workspace',
              items: [
                { id: 'role-dashboard', label: 'Dashboard', icon: LayoutDashboard },
                { id: 'share-intake', label: '+ Add / Intake', icon: Upload },
                { id: 'projects', label: 'My Projects', icon: Building2 },
                {
                  id: 'my-listings',
                  label: 'Unit Stock',
                  icon: ListChecks,
                  badge: myListings.length || undefined,
                },
                {
                  id: 'enquiries',
                  label: 'Enquiries',
                  icon: MessageSquare,
                  badge: roleEnquiryCount || undefined,
                },
                { id: 'tlc-connect', label: 'TLC Connect', icon: Users },
              ],
            },
            {
              label: 'More & Tools',
              items: [
                { id: 'settings', label: 'Profile & Settings', icon: Settings },
              ],
            },
          ];
        }
        return [
          {
            label: 'Owner Workspace',
            items: [
              { id: 'role-dashboard', label: 'Owner Dashboard', icon: LayoutDashboard },
              { id: 'share-intake', label: 'List My Property', icon: Upload },
              {
                id: 'my-listings',
                label: 'My Listings',
                icon: ListChecks,
                badge: myListings.length || undefined,
              },
              {
                id: 'enquiries',
                label: 'Enquiries Received',
                icon: MessageSquare,
                badge: roleEnquiryCount || undefined,
              },
            ],
          },
        ];

      case 'admin': {
        const intakeQueueBadge =
          (adminSummary?.stats.pendingWhatsappIntake ?? 0) +
          (adminSummary?.stats.pendingPropertyApprovals ?? pendingVerificationCount);
        const primaryAdminItems: NavItem[] = [
          { id: 'role-dashboard', label: 'Overview', icon: LayoutDashboard },
          {
            id: 'share-intake',
            label: 'Intake Queue',
            icon: Upload,
            badge: intakeQueueBadge || undefined,
          },
          { id: 'explore', label: 'Inventory & Projects', icon: Compass },
          {
            id: 'enquiries',
            label: 'CRM & Enquiries',
            icon: MessageSquare,
            badge: roleEnquiryCount || undefined,
          },
          { id: 'settings', label: 'Settings', icon: Settings },
        ];
        const secondaryAdminItems: NavItem[] = [
          { id: 'projects', label: 'Projects Directory', icon: Building2 },
          {
            id: 'reverification',
            label: 'Reverification Required',
            icon: ShieldAlert,
            badge: reverificationRequiredCount || undefined,
          },
          { id: 'tlc-connect', label: 'TLC Connect', icon: Users },
          { id: 'matcher' as AppRoute, label: 'Client Matcher', icon: Sparkles },
          { id: 'pune-intel' as AppRoute, label: 'Pune Intelligence', icon: BarChart3 },
          { id: 'brokerage-calc' as AppRoute, label: 'Commercial Calculators', icon: Calculator },
        ];
        return [
          {
            label: 'Admin Console',
            items: primaryAdminItems.filter((item) => canAccessRoute(activeAccount.role, item.id)),
          },
          {
            label: 'More & Tools',
            items: secondaryAdminItems.filter((item) => canAccessRoute(activeAccount.role, item.id)),
          },
        ];
      }

      case 'guest':
      default:
        return [
          {
            label: 'Explore Real Estate',
            items: [
              { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
              { id: 'explore', label: 'Explore Properties', icon: Compass },
              { id: 'projects', label: 'Projects', icon: Building2 },
              { id: 'flex', label: 'Flex Coworking', icon: Building2 },
              { id: 'saved', label: 'Shortlist', icon: Bookmark, badge: savedCount || undefined },
            ],
          },
          {
            label: 'More & Tools',
            items: [
              { id: 'shorts', label: 'TLC Reels', icon: Compass },
              { id: 'services', label: 'Commercial Services', icon: Briefcase },
              { id: 'compare', label: 'Compare Properties', icon: GitCompare },
              { id: 'brokerage-calc', label: 'Commercial Calculators', icon: Calculator },
              { id: 'pune-intel', label: 'Market Intelligence', icon: LineChart },
            ],
          },
        ];
    }
  }, [
    effectiveRole,
    activeAccount.role,
    savedCount,
    roleEnquiryCount,
    myListings.length,
    pendingVerificationCount,
    reverificationRequiredCount,
    adminSummary,
  ]);

  const rolePortalLabel: Record<PrimaryRoleCategory, string> = {
    guest: 'theleasingcompany.in',
    client: 'Client / Investor Portal',
    broker: 'Broker Portal',
    owner: activeAccount.role === UserRole.DEVELOPER ? 'Developer Portal' : 'Owner Portal',
    admin: 'Admin Console',
  };

  const routeTitles: Record<AppRoute, string> = {
    'role-dashboard':
      effectiveRole === 'admin'
        ? 'Admin Dashboard'
        : effectiveRole === 'broker'
          ? 'Broker Dashboard'
          : effectiveRole === 'owner'
            ? activeAccount.role === UserRole.DEVELOPER
              ? 'Developer Dashboard'
              : 'Owner Dashboard'
            : 'Client Dashboard',
    dashboard: 'Pune Commercial Inventory',
    explore: effectiveRole === 'broker' || isAdminView ? 'Confirmed Inventory' : 'Explore Properties',
    reverification: 'Reverification Required Inventory',
    upload: isAdminView ? 'Manual Unit Entry' : 'Post Property',
    'share-intake': isAdminView ? 'Share Intake & Queue' : activeAccount.role === UserRole.OWNER ? 'List My Property' : '+ Add / Intake',
    'my-listings': activeAccount.role === UserRole.DEVELOPER ? 'Unit Stock' : 'My Property Listings',
    'tlc-connect': 'TLC Connect',
    enquiries:
      effectiveRole === 'owner' && activeAccount.role !== UserRole.DEVELOPER
        ? 'Enquiries Received'
        : effectiveRole === 'client'
          ? 'Enquiries & Site Visits'
          : 'Enquiries',
    projects: 'Projects & Developments',
    'project-admin': activeAccount.role === UserRole.DEVELOPER ? 'My Projects' : 'Project Governance Directory',
    'property-detail': 'Property Profile',
    'project-detail': 'Project Profile',
    calls: 'Calls',
    crm: 'CRM Workspace',
    pipeline: 'Deal Pipeline',
    matcher: 'Requirement Matcher',
    shorts: 'TLC Shorts & Reels',
    flex: 'TLC Flex Coworking',
    services: 'Commercial Services',
    compare: 'Compare Properties',
    saved: 'Shortlisted Properties',
    tenants: 'Tenants & Leases',
    'pune-intel': 'Pune Micro-Markets',
    'brokerage-calc': 'Brokerage Calculator',
    'daily-ops': 'Daily Operations',
    settings:
      isAdminView
        ? 'Settings & Administration'
        : 'Account Settings',
  };

  const quickHeaderLinks: [AppRoute, string][] = useMemo(() => {
    switch (effectiveRole) {
      case 'client':
        return [
          ['role-dashboard', 'Dashboard'],
          ['explore', 'Properties'],
          ['projects', 'Projects'],
          ['enquiries', 'Enquiries'],
        ];
      case 'broker':
        return [
          ['role-dashboard', 'Dashboard'],
          ['explore', 'Inventory'],
          ['reverification', 'Reverification'],
          ['tlc-connect', 'TLC Connect'],
        ];
      case 'owner':
        if (activeAccount.role === UserRole.DEVELOPER) {
          return [
            ['role-dashboard', 'Dashboard'],
            ['tlc-connect', 'TLC Connect'],
            ['projects', 'My Projects'],
            ['enquiries', 'Enquiries'],
          ];
        }
        return [
          ['role-dashboard', 'Dashboard'],
          ['my-listings', 'My Listings'],
          ['enquiries', 'Enquiries'],
          ['share-intake', 'List Property'],
        ];
      case 'admin':
        return [
          ['role-dashboard', 'Dashboard'],
          ['explore', 'Inventory'],
          ['projects', 'Projects'],
          ['enquiries', 'Enquiries'],
        ];
      case 'guest':
      default:
        return [
          ['dashboard', 'Home'],
          ['explore', 'Properties'],
          ['projects', 'Projects'],
          ['saved', 'Shortlist'],
        ];
    }
  }, [effectiveRole]);

  const handleNav = (id: AppRoute) => {
    const fromDrawer = drawerRef.current?.open;
    closeMobileDrawer();
    setRoute(id);
    if (fromDrawer) mainRef.current?.focus({ preventScroll: true });
  };

  const openPublicInventory = (preLeased = false) => {
    resetFilter();
    setFilter(f => ({ ...f, portfolio: 'Commercial', tab: preLeased ? InventoryTab.PRE_LEASED : 'All' }));
    handleNav('explore');
  };

  const handleBrandClick = () => {
    if (effectiveRole === 'guest') {
      handleNav('dashboard');
    } else {
      handleNav(getDefaultRouteForRole(activeAccount.role));
    }
  };

  const handlePrimaryAction = () => {
    if (effectiveRole === 'client') {
      handleNav('enquiries');
      return;
    }
    if (canAccessRoute(activeAccount.role, 'share-intake')) {
      handleNav('share-intake');
      return;
    }
    if (canAccessRoute(activeAccount.role, 'upload')) {
      closeMobileDrawer();
      startUploadProperty(null);
      return;
    }
    closeMobileDrawer();
    onAddProperty();
  };

  const primaryActionLabel =
    effectiveRole === 'client'
      ? 'Schedule Visit'
      : isAdminView
        ? 'Add / Intake'
        : activeAccount.role === UserRole.DEVELOPER
          ? 'Post Unit Stock'
          : effectiveRole === 'broker'
            ? 'List a Property'
            : 'List Property Free';

  // Only mounted, permitted destinations; posting remains a separate action.
  const mobileSlots: MobileNavSlot[] = (() => {
    const item = (id: AppRoute, label: string, icon: MobileNavSlot['icon']): MobileNavSlot => ({
      id, label, icon, onClick: () => id === 'explore' && publicNavigation ? openPublicInventory() : handleNav(id),
      active: route === id || (id === 'explore' && route === 'property-detail') || (id === 'projects' && route === 'project-detail'),
    });
    const home = item('dashboard', 'Home', Home);
    const explore = item('explore', 'Explore', Compass);
    const shorts = item('shorts', 'Shorts', Video);
    const account: MobileNavSlot = { id: 'auth', label: 'Account', icon: UserRound, onClick: () => setMobileOpen(true), active: mobileOpen };
    const enquiries = item('enquiries', 'Enquiries', MessageSquare);
    let slots: MobileNavSlot[];
    switch (effectiveRole) {
      case 'client': slots = [home, explore, shorts, item('saved', 'Saved', Bookmark), enquiries]; break;
      case 'broker': slots = [home, explore, shorts, item('my-listings', 'Inventory', ListChecks), enquiries]; break;
      case 'owner': slots = activeAccount.role === UserRole.DEVELOPER
        ? [home, item('projects', 'Projects', Building2), shorts, item('my-listings', 'Listings', ListChecks), enquiries]
        : [home, explore, shorts, item('my-listings', 'My Properties', ListChecks), enquiries]; break;
      case 'admin': slots = [
        item('role-dashboard', 'Overview', LayoutDashboard),
        ...(canAccessRoute(activeAccount.role, 'share-intake') ? [item('share-intake', 'Intake', Upload)] : []),
        item('explore', 'Inventory', Compass),
        enquiries,
        item('settings', 'Settings', Settings),
      ]; break;
      default: slots = [home, explore, shorts, item('saved', 'Saved', Bookmark), account];
    }
    return slots.filter(slot => slot.id === 'auth' || canAccessRoute(activeAccount.role, slot.id));
  })();

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#171C20] border-r border-[#E6E3DD] dark:border-[#272E34]">
      <div className="overflow-y-auto px-4 py-5">
        <div className="px-2 pb-5 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <button
            type="button"
            onClick={handleBrandClick}
            className="text-left block w-full focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <TlcLogo className="w-44" />
            <div className="mt-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {rolePortalLabel[effectiveRole]}
            </div>
          </button>
        </div>

        <nav className="mt-4 space-y-5" aria-label="Role Navigation">
          {navGroups.map((group) => {
            const isSecondary = group.label === 'More & Tools';
            const hasActiveItem = group.items.some((item) => item.id === route);
            const renderItems = () => (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => publicNavigation && item.id === 'explore' ? openPublicInventory() : handleNav(item.id)}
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
                        <span className="text-xs font-mono-num tabular-nums text-[#646D72] dark:text-[#9AA3A8] ml-2">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );

            if (isSecondary) {
              return (
                <details key={group.label} open={hasActiveItem} className="group border-t border-[#ECE9E3] dark:border-[#252C32] pt-3">
                  <summary className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#737C82] dark:text-[#8E989E] cursor-pointer list-none flex items-center justify-between hover:text-[#202629] dark:hover:text-[#F5F5F2]">
                    <span>{group.label}</span>
                    <span className="text-[10px] transition-transform group-open:rotate-180" aria-hidden="true">▾</span>
                  </summary>
                  <div className="mt-1">{renderItems()}</div>
                </details>
              );
            }

            return (
              <div key={group.label}>
                <div className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#737C82] dark:text-[#8E989E]">
                  {group.label}
                </div>
                {renderItems()}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2.5">
        {isStaffSession && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-[11px] font-semibold" aria-label="Portal view toggle">
            <button
              type="button"
              onClick={() => {
                setPortalView('public');
                closeMobileDrawer();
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
                closeMobileDrawer();
              }}
              className={`py-1.5 rounded-md transition-colors ${
                isAdminView
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Admin Console
            </button>
          </div>
        )}
        <InstallAppButton />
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
                onClick={() => handleNav('settings')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Account</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileDrawer(); void signOut(); }}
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
                onClick={() => { closeMobileDrawer(); openAuthModal('signin'); }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileDrawer(); openAuthModal('register'); }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Join</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => { closeMobileDrawer(); openAuthModal('team'); }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Lock className="w-3 h-3" />
              <span>TLC Admin Portal</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F7F4] text-[#202629] dark:bg-[#121619] dark:text-[#F5F5F2]">
      {/* Desktop Sidebar */}
      {!publicNavigation && <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <dialog
          ref={drawerRef}
          id={drawerId}
          aria-label="Navigation menu"
          className="fixed inset-y-0 left-0 right-auto m-0 w-72 max-w-[85vw] h-[100dvh] max-h-[100dvh] border-0 p-0 bg-transparent backdrop:bg-black/40 no-print"
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
              drawerController.current?.requestDismiss('backdrop');
            }
          }}
        >
          <div className="relative h-full">
            <button
              type="button"
              data-drawer-close
              onClick={() => drawerController.current?.requestDismiss('button')}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 z-10 min-h-11 min-w-11 flex items-center justify-center rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]"
            >
              <X className="w-4 h-4" />
            </button>
            {SidebarContent}
          </div>
        </dialog>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones */}
        <header className={`sticky top-0 z-30 h-14 flex items-center justify-between bg-white/95 dark:bg-[#171C20]/95 backdrop-blur border-b border-[#E6E3DD] dark:border-[#272E34] no-print ${publicNavigation ? "gap-2 px-2.5 sm:px-5 lg:px-8" : "gap-2 px-3 sm:gap-6 sm:px-6"}`}>
          {/* Zone 1: Context Breadcrumb */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileOpen}
              aria-haspopup="dialog"
              aria-controls={mobileOpen ? drawerId : undefined}
              className={`${publicNavigation ? "min-h-11 min-w-11 grid place-items-center" : "lg:hidden min-h-11 min-w-11 grid place-items-center -ml-1"} rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-[#E96932]`}
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleBrandClick}
              aria-label="The Leasing Company"
              className={`${publicNavigation ? "" : "lg:hidden"} inline-flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#E96932]`}
            >
              <TlcLogo className={publicNavigation ? "w-[76px] min-[360px]:w-24 sm:w-32 lg:w-36" : "w-[76px] min-[360px]:w-24 sm:w-28"} />
              <span className="hidden xl:inline-flex items-center border-l border-[#E6E3DD] dark:border-[#2A3138] pl-2.5 ml-2.5 text-[11px] font-semibold tracking-tight text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                India&apos;s First &amp; Only Commercial Property Portal
              </span>
            </button>
            {!publicNavigation && <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                {rolePortalLabel[effectiveRole]}
              </span>
              <span className="hidden sm:inline text-[#A2A9AD]" aria-hidden="true">
                /
              </span>
              <h1 className="hidden sm:block font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                {routeTitles[route]}
              </h1>
            </div>}
          </div>

          {/* Zone 2: Public Quick Links — max 5 primary discovery items + contextual More menu */}
          {publicNavigation && (
            <nav
              aria-label="Primary quick links"
              className="hidden lg:flex gap-1 xl:gap-2 items-center text-sm font-medium text-[#525A5F] dark:text-[#A5AEB4]"
            >
              {([
                { id: 'dashboard' as AppRoute, label: 'Home', active: route === 'dashboard', click: () => handleNav('dashboard') },
                { id: 'explore' as AppRoute, label: 'Lease', active: route === 'explore' && (filter.tab === InventoryTab.OFFICE_LEASE || filter.tab === InventoryTab.SHOP_LEASE || filter.tab === 'All'), click: () => { resetFilter(); setFilter((f) => ({ ...f, portfolio: 'Commercial', tab: 'All' })); handleNav('explore'); if (typeof window !== 'undefined') { const hash = serializePublicSearch(makePublicSearchSnapshot({ tab: 'All' }, 'All', 'Lease')); window.history.replaceState(null, '', hash ? `#${hash}` : window.location.pathname + window.location.search); } } },
                { id: 'explore' as AppRoute, label: 'Buy', active: route === 'explore' && (filter.tab === InventoryTab.OFFICE_OUTRIGHT || filter.tab === InventoryTab.SHOP_OUTRIGHT || filter.tab === InventoryTab.PRE_LEASED), click: () => { resetFilter(); setFilter((f) => ({ ...f, portfolio: 'Commercial', tab: 'All' })); handleNav('explore'); if (typeof window !== 'undefined') { const hash = serializePublicSearch(makePublicSearchSnapshot({ tab: 'All' }, 'All', 'Sale')); window.history.replaceState(null, '', hash ? `#${hash}` : window.location.pathname + window.location.search); } } },
                { id: 'projects' as AppRoute, label: 'Projects', active: route === 'projects' || route === 'project-detail', click: () => handleNav('projects') },
                { id: 'flex' as AppRoute, label: 'Coworking', active: route === 'flex', click: () => handleNav('flex') },
              ]).filter((item) => canAccessRoute(activeAccount.role, item.id)).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.click}
                  aria-current={item.active ? 'page' : undefined}
                  className={`min-h-11 rounded-lg px-2.5 xl:px-3 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#E96932] ${
                    item.active
                      ? 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <details className="relative group">
                <summary className="min-h-11 list-none cursor-pointer inline-flex items-center gap-1 rounded-lg px-2.5 xl:px-3 whitespace-nowrap hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]">
                  <span>More</span>
                  <span className="text-[10px]" aria-hidden="true">▾</span>
                </summary>
                <div className="absolute right-0 mt-1 w-44 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-md py-1 z-40">
                  {([
                    { id: 'saved' as AppRoute, label: 'Shortlist' },
                    { id: 'shorts' as AppRoute, label: 'Reels' },
                    { id: 'services' as AppRoute, label: 'Services' },
                    { id: 'compare' as AppRoute, label: 'Compare' },
                    { id: 'brokerage-calc' as AppRoute, label: 'Calculators' },
                    { id: 'pune-intel' as AppRoute, label: 'Market Intel' },
                  ]).filter((item) => canAccessRoute(activeAccount.role, item.id)).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={(e) => {
                        const details = e.currentTarget.closest('details');
                        if (details) details.open = false;
                        handleNav(item.id);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] ${
                        route === item.id
                          ? 'text-[#B84514] dark:text-[#F48A5D] bg-[#FFF1EB] dark:bg-[#2B201B]'
                          : 'text-[#202629] dark:text-[#F5F5F2]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </details>
            </nav>
          )}

          {/* Zone 3: Role / Auth + Theme + 1 Primary Action */}
          <div className={`flex items-center shrink-0 ${publicNavigation ? "gap-1 sm:gap-2" : "gap-1 sm:gap-2"}`}>
            {isStaffSession ? (
              <button
                type="button"
                onClick={() => setPortalView(isAdminView ? 'public' : 'admin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0"
              >
                {isAdminView ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>Public View</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>Admin Console</span>
                  </>
                )}
              </button>
            ) : !isAuthenticated ? (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-[#E96932]" />
                <span>Sign In</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#E96932]" />
                <span>
                  {activeAccount.name.split(' ')[0]} · {activeAccount.role}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className={`${publicNavigation ? "min-h-11 min-w-11 grid place-items-center" : "p-2"} rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[#444D52] dark:text-[#C5CDD2]`}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handlePrimaryAction}
              aria-label={primaryActionLabel}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-11 ${publicNavigation ? "px-2 sm:px-3.5" : "px-3.5 py-2"}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{primaryActionLabel}</span><span className="sm:hidden">{publicNavigation ? "List Free" : primaryActionLabel}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main ref={mainRef} tabIndex={-1} className="flex-1 min-w-0 p-3 sm:p-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-8 max-w-[1560px] w-full mx-auto">
          <OfflineNotice />
          {children}
        </main>
      </div>

      {/* Role-Based Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[calc(4rem+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur border-t border-[#E6E3DD] dark:border-[#272E34] grid no-print"
        style={{ gridTemplateColumns: `repeat(${mobileSlots.length}, minmax(0, 1fr))` }}
      >
        {mobileSlots.map((slot) => {
          const Icon = slot.icon;
          return (
            <button
              key={`${slot.id}-${slot.label}`}
              type="button"
              onClick={slot.onClick}
              aria-current={slot.active && slot.id !== "auth" ? "page" : undefined}
              aria-expanded={slot.id === "auth" && slot.label === "Account" ? mobileOpen : undefined}
              aria-haspopup={slot.id === "auth" && slot.label === "Account" ? "dialog" : undefined}
              aria-controls={slot.id === "auth" && slot.label === "Account" && mobileOpen ? drawerId : undefined}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] leading-tight font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#E96932] ${
                slot.active
                  ? 'text-[#B84514] dark:text-[#F48A5D] font-semibold'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              <span aria-hidden="true" className={`grid h-7 w-12 place-items-center rounded-full ${slot.active ? "bg-[#FFF1EB] dark:bg-[#35251E]" : ""}`}><Icon className="w-5 h-5" /></span>
              <span className="max-w-full truncate px-0.5">{slot.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-4 z-50 space-y-2 max-w-sm no-print" role="status" aria-live="polite">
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
