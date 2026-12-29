import { useTraffic } from './lib/traffic';
import React, { Suspense, lazy, useState } from 'react';
import { DirectoryProject, PropertyItem, UserRole } from './types/tlc';
import { TlcProvider, useTlcStore } from './store/useTlcStore';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardScreen } from './screens/DashboardScreen';
import { canAccessRoute } from './utils/permissions';

const PropertyDetailDrawer = lazy(() =>
  import('./components/PropertyDetailDrawer').then((m) => ({ default: m.PropertyDetailDrawer }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const WhatsAppShareModal = lazy(() =>
  import('./components/WhatsAppShareModal').then((m) => ({ default: m.WhatsAppShareModal }))
);
const RoleDashboardScreen = lazy(() =>
  import('./screens/RoleDashboardScreen').then((m) => ({ default: m.RoleDashboardScreen }))
);
const RoleEnquiriesScreen = lazy(() =>
  import('./screens/RoleEnquiriesScreen').then((m) => ({ default: m.RoleEnquiriesScreen }))
);
const MyListingsScreen = lazy(() =>
  import('./screens/MyListingsScreen').then((m) => ({ default: m.MyListingsScreen }))
);
const TlcConnectScreen = lazy(() =>
  import('./screens/TlcConnectScreen').then((m) => ({ default: m.TlcConnectScreen }))
);
const ReverificationRequiredScreen = lazy(() =>
  import('./screens/ReverificationRequiredScreen').then((m) => ({ default: m.ReverificationRequiredScreen }))
);
const ExploreScreen = lazy(() =>
  import('./screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen }))
);
const PropertyUploadScreen = lazy(() =>
  import('./screens/PropertyUploadScreen').then((m) => ({ default: m.PropertyUploadScreen }))
);
const ListPropertyScreen = lazy(() =>
  import('./screens/ListPropertyScreen').then((m) => ({ default: m.ListPropertyScreen }))
);
const OfficeSpaceCalculatorScreen = lazy(() =>
  import('./screens/OfficeSpaceCalculatorScreen').then((m) => ({ default: m.OfficeSpaceCalculatorScreen }))
);
const ShortlistDeckScreen = lazy(() =>
  import('./screens/ShortlistDeckScreen').then((m) => ({ default: m.ShortlistDeckScreen }))
);
const ClientShortlistPitchScreen = lazy(() =>
  import('./screens/ClientShortlistPitchScreen').then((m) => ({ default: m.ClientShortlistPitchScreen }))
);
const LeaseCostCalculatorScreen = lazy(() =>
  import('./screens/LeaseCostCalculatorScreen').then((m) => ({ default: m.LeaseCostCalculatorScreen }))
);
const CompareLocationsScreen = lazy(() =>
  import('./screens/CompareLocationsScreen').then((m) => ({ default: m.CompareLocationsScreen }))
);
const PreLeasedCalculatorScreen = lazy(() =>
  import('./screens/PreLeasedCalculatorScreen').then((m) => ({ default: m.PreLeasedCalculatorScreen }))
);
const FitoutCalculatorScreen = lazy(() =>
  import('./screens/FitoutCalculatorScreen').then((m) => ({ default: m.FitoutCalculatorScreen }))
);
const LeaseVsBuyCalculatorScreen = lazy(() =>
  import('./screens/LeaseVsBuyCalculatorScreen').then((m) => ({ default: m.LeaseVsBuyCalculatorScreen }))
);
const ToolsHubScreen = lazy(() =>
  import('./screens/ToolsHubScreen').then((m) => ({ default: m.ToolsHubScreen }))
);
const SiteVisitPlannerScreen = lazy(() =>
  import('./screens/SiteVisitPlannerScreen').then((m) => ({ default: m.SiteVisitPlannerScreen }))
);
const DevelopersDirectoryScreen = lazy(() =>
  import('./screens/DevelopersDirectoryScreen').then((m) => ({ default: m.DevelopersDirectoryScreen }))
);
const DeveloperPortfolioScreen = lazy(() =>
  import('./screens/DeveloperPortfolioScreen').then((m) => ({ default: m.DeveloperPortfolioScreen }))
);
const RequirementsBoardScreen = lazy(() =>
  import('./screens/RequirementsBoardScreen').then((m) => ({ default: m.RequirementsBoardScreen }))
);
const LeaseCheckerScreen = lazy(() =>
  import('./screens/LeaseCheckerScreen').then((m) => ({ default: m.LeaseCheckerScreen }))
);
const VastuScannerScreen = lazy(() =>
  import('./screens/VastuScannerScreen').then((m) => ({ default: m.VastuScannerScreen }))
);
const CompareScreen = lazy(() =>
  import('./screens/CompareScreen').then((m) => ({ default: m.CompareScreen }))
);
const ClientMatcherScreen = lazy(() =>
  import('./screens/ClientMatcherScreen').then((m) => ({ default: m.ClientMatcherScreen }))
);
const PublicRequirementRecommendations = lazy(() =>
  import('./components/PublicRequirementRecommendations').then((m) => ({ default: m.PublicRequirementRecommendations }))
);
const SavedScreen = lazy(() =>
  import('./screens/SavedScreen').then((m) => ({ default: m.SavedScreen }))
);
const FlexCoworkingScreen = lazy(() =>
  import('./screens/FlexCoworkingScreen').then((m) => ({ default: m.FlexCoworkingScreen }))
);
const CommercialServicesScreen = lazy(() =>
  import('./screens/CommercialServicesScreen').then((m) => ({ default: m.CommercialServicesScreen }))
);
const ShortsScreen = lazy(() =>
  import('./screens/ShortsScreen').then((m) => ({ default: m.ShortsScreen }))
);
const ProjectDirectoryScreen = lazy(() =>
  import('./screens/ProjectDirectoryScreen').then((m) => ({ default: m.ProjectDirectoryScreen }))
);
const CrmWorkspaceScreen = lazy(() =>
  import('./screens/CrmWorkspaceScreen').then((m) => ({ default: m.CrmWorkspaceScreen }))
);
const DealPipelineScreen = lazy(() =>
  import('./screens/DealPipelineScreen').then((m) => ({ default: m.DealPipelineScreen }))
);
const CallIntelligenceScreen = lazy(() =>
  import('./screens/CallIntelligenceScreen').then((m) => ({ default: m.CallIntelligenceScreen }))
);
const TenantsLeasesScreen = lazy(() =>
  import('./screens/TenantsLeasesScreen').then((m) => ({ default: m.TenantsLeasesScreen }))
);
const PuneIntelligenceScreen = lazy(() =>
  import('./screens/PuneIntelligenceScreen').then((m) => ({ default: m.PuneIntelligenceScreen }))
);
const BrokerageCalculatorScreen = lazy(() =>
  import('./screens/BrokerageCalculatorScreen').then((m) => ({ default: m.BrokerageCalculatorScreen }))
);
const DailyOpsScreen = lazy(() =>
  import('./screens/DailyOpsScreen').then((m) => ({ default: m.DailyOpsScreen }))
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);
const ShareIntakeScreen = lazy(() =>
  import('./screens/ShareIntakeScreen').then((m) => ({ default: m.ShareIntakeScreen }))
);
const PropertyDetailPage = lazy(() =>
  import('./screens/PropertyDetailPage').then((m) => ({ default: m.PropertyDetailPage }))
);
const ProjectDetailPage = lazy(() =>
  import('./screens/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage }))
);
import { parseDeveloperRepInvitePath } from './utils/developerRepInvite';

const DeveloperInviteClaimModal = lazy(() =>
  import('./components/DeveloperInviteModal').then((m) => ({ default: m.DeveloperInviteClaimModal }))
);

export const TlcWorkspaceRouter: React.FC = () => {
  const { route, filter, properties, startUploadProperty, openAuthModal, authModalOpen, claimDeveloperRepInvite } = useTlcStore();

  const [detailPropertyId, setDetailPropertyId] = useState<string | null>(null);
  const [devRepInviteToken, setDevRepInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseDeveloperRepInvitePath(window.location.pathname)?.token ?? null;
  });
  const [shareProperties, setShareProperties] = useState<PropertyItem[]>([]);
  const [shareProject, setShareProject] = useState<{
    project: DirectoryProject;
    verifiedUnitsCount: number;
  } | null>(null);

  const detailProperty = properties.find((p) => p.id === detailPropertyId) ?? null;
  const {isStaffSession, isAuthenticated, selectedProjectSlug, selectedPropertySlug, portalView, activeAccount, inventoryLoadError, shortlistIds, openPropertyPage, toggleShortlist, setRoute}=useTlcStore();
  const canViewPropertyDetails = isAuthenticated && activeAccount.status !== 'Suspended';

  const openDetailDrawer = (p: PropertyItem) => {
    if (!canViewPropertyDetails) {
      setDetailPropertyId(null);
      openPropertyPage(p);
      return;
    }
    setDetailPropertyId(p.id);
  };
  useTraffic(detailProperty ? "property-detail" : ["dashboard","explore","projects","project-detail","compare","saved"].includes(route) ? route : "", isStaffSession,detailProperty?.id,selectedProjectSlug||"");

  const openShareProperties = (list: PropertyItem[]) => {
    setShareProject(null);
    setShareProperties(list);
  };

  const openShareProjectModal = (
    project: DirectoryProject,
    verifiedUnitsCount: number
  ) => {
    setShareProperties([]);
    setShareProject({ project, verifiedUnitsCount });
  };

  const openAddModal = () => {
    startUploadProperty();
  };

  const openEditModal = (p: PropertyItem) => {
    setDetailPropertyId(null);
    startUploadProperty(p);
  };

  const renderScreen = () => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (/^\/(add-listing|add-property|project-intake|post-property)(?:\/|$)/i.test(path)) {
        window.history.replaceState(null, '', `/share-intake${window.location.search}`);
        return <ShareIntakeScreen />;
      }
      if (/^\/(intake\/share|share-intake|intake|add)(?:\/|$)/i.test(path)) {
        return <ShareIntakeScreen />;
      }
      if (/^\/list-property(?:\/|$)/i.test(path)) {
        return <ListPropertyScreen />;
      }
      if (/^\/space-calculator(?:\/|$)/i.test(path)) {
        return <OfficeSpaceCalculatorScreen />;
      }
      const pitchSlugMatch = path.match(/^\/shortlist\/([a-z0-9]+)/i);
      if (pitchSlugMatch) {
        return <ClientShortlistPitchScreen slug={pitchSlugMatch[1].toLowerCase()} />;
      }
      if (/^\/shortlist(?:\/|$)/i.test(path)) {
        return <ShortlistDeckScreen />;
      }
      if (/^\/lease-cost-calculator(?:\/|$)/i.test(path)) {
        return <LeaseCostCalculatorScreen />;
      }
      if (/^\/compare-locations(?:\/|$)/i.test(path)) {
        return <CompareLocationsScreen />;
      }
      if (/^\/pre-leased-calculator(?:\/|$)/i.test(path)) {
        return <PreLeasedCalculatorScreen />;
      }
      if (/^\/fitout-calculator(?:\/|$)/i.test(path)) {
        return <FitoutCalculatorScreen />;
      }
      if (/^\/lease-vs-buy-calculator(?:\/|$)/i.test(path)) {
        return <LeaseVsBuyCalculatorScreen />;
      }
      if (/^\/tools(?:\/|$)/i.test(path)) {
        return <ToolsHubScreen />;
      }
      if (/^\/site-visit-planner(?:\/|$)/i.test(path)) {
        return <SiteVisitPlannerScreen />;
      }
      const devPortfolioMatch = path.match(/^\/developers\/([^/?#]+)/i);
      if (devPortfolioMatch) {
        let devSlug = devPortfolioMatch[1];
        try {
          devSlug = decodeURIComponent(devSlug);
        } catch {
          // keep raw slug segment
        }
        return <DeveloperPortfolioScreen slug={devSlug} />;
      }
      if (/^\/developers(?:\/|$)/i.test(path)) {
        return <DevelopersDirectoryScreen />;
      }
      if (/^\/requirements(?:\/|$)/i.test(path)) {
        return <RequirementsBoardScreen />;
      }
      if (/^\/lease-checker(?:\/|$)/i.test(path)) {
        return <LeaseCheckerScreen />;
      }
      if (/^\/vastu-scanner(?:\/|$)/i.test(path)) {
        return <VastuScannerScreen />;
      }
    }
    switch (route) {
      case 'share-intake':
        return <ShareIntakeScreen />;
      case 'role-dashboard':
        return (
          <RoleDashboardScreen
            key={JSON.stringify([activeAccount.id, activeAccount.role, activeAccount.status, portalView])}
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'dashboard':
        return (
          <DashboardScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'explore':
        return (
          <ExploreScreen
            key={JSON.stringify([activeAccount.id, activeAccount.role, portalView])}
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'reverification':
        return (
          <ReverificationRequiredScreen
            onOpenProperty={openDetailDrawer}
          />
        );
      case 'upload':
        return <PropertyUploadScreen key={JSON.stringify([activeAccount.id, activeAccount.role, portalView])} onOpenProperty={openDetailDrawer} />;
      case 'my-listings':
        return (
          <MyListingsScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'tlc-connect':
        return (
          <TlcConnectScreen
            key={JSON.stringify([activeAccount.id, activeAccount.role, activeAccount.status, portalView])}
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'enquiries':
        return <RoleEnquiriesScreen onOpenProperty={openDetailDrawer} />;
      case 'projects':
        return (
          <ProjectDirectoryScreen
            onOpenProperty={openDetailDrawer}
            onShareProject={openShareProjectModal}
          />
        );
      case 'property-detail':
        if (!canViewPropertyDetails) {
          return (
            <section aria-labelledby="tlc-property-login-title" className="max-w-lg mx-auto my-12 px-6 py-8 rounded-xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] space-y-4 text-center">
              <h1 id="tlc-property-login-title" className="text-2xl font-bold">Sign in to view property details</h1>
              <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">Access verified specifications, photographs and commercial terms with your TLC account.</p>
              <button type="button" className="min-h-11 w-full rounded-lg bg-[#E96932] text-[#121619] font-semibold" onClick={() => openAuthModal('signin')}>Sign in to view details</button>
              <button type="button" className="min-h-11 text-sm font-semibold underline" onClick={() => setRoute('explore')}>Back to commercial inventory</button>
            </section>
          );
        }
        return (
          <PropertyDetailPage
            key={JSON.stringify([selectedPropertySlug || '', activeAccount.id, activeAccount.role, isStaffSession && portalView === 'admin'])}
            onShareWhatsApp={(p) => openShareProperties([p])}
            onEditProperty={openEditModal}
          />
        );
      case 'project-admin':
        return (
          <ProjectDirectoryScreen
            onOpenProperty={openDetailDrawer}
            onShareProject={openShareProjectModal}
          />
        );
      case 'project-detail':
        return (
          <ProjectDetailPage
            key={`${selectedProjectSlug || ''}:${isStaffSession && portalView === 'admin'}`}
            onShareProject={openShareProjectModal}
            onOpenProperty={openDetailDrawer}
          />
        );
      case 'calls':
        return <CallIntelligenceScreen />;
      case 'crm':
        return (
          <CrmWorkspaceScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'pipeline':
        return <DealPipelineScreen />;
      case 'matcher': {
        const canUseBrokerOrStaffMatcher =
          (isStaffSession && portalView === 'admin') ||
          (isAuthenticated && activeAccount.role === UserRole.BROKER && activeAccount.status === 'Active');
        if (!canUseBrokerOrStaffMatcher) {
          return <PublicRequirementRecommendations key={activeAccount.id} inventory={properties} inventoryLoadError={inventoryLoadError} shortlistIds={shortlistIds} onOpenProperty={openPropertyPage} onToggleShortlist={toggleShortlist}/>;
        }
        return (
          <ClientMatcherScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      }
      case 'shorts':
        return <ShortsScreen key={`${activeAccount.id}:${activeAccount.role}:${activeAccount.status}`} />;
      case 'flex':
        return <FlexCoworkingScreen />;
      case 'services':
        return <CommercialServicesScreen />;
      case 'compare':
        return (
          <CompareScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'saved':
        return (
          <SavedScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'tenants':
        return <TenantsLeasesScreen />;
      case 'pune-intel':
        return <PuneIntelligenceScreen />;
      case 'brokerage-calc':
        return <BrokerageCalculatorScreen />;
      case 'daily-ops':
        return <DailyOpsScreen />;
      case 'settings':
        return <SettingsScreen key={JSON.stringify([activeAccount.id, activeAccount.role, activeAccount.status, portalView])} />;
      default:
        return (
          <DashboardScreen
            onOpenProperty={openDetailDrawer}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
    }
  };

  return (
    <AppShell onAddProperty={openAddModal}>
      <ErrorBoundary
        resetKey={`${route}:${activeAccount.id}:${activeAccount.role}:${portalView}`}
        onGoHome={() => setRoute('dashboard')}
      >
        <Suspense
          fallback={
            <div className="py-16 text-center text-sm text-[#646D72]" role="status">
              Loading workspace…
            </div>
          }
        >
          {renderScreen()}
        </Suspense>
      </ErrorBoundary>

      <Suspense fallback={null}>
        {canViewPropertyDetails && detailProperty ? (
          <PropertyDetailDrawer
            key={activeAccount.id}
            property={detailProperty}
            areaBasis={filter.areaBasis}
            onClose={() => setDetailPropertyId(null)}
            onEdit={openEditModal}
            onShareWhatsApp={(p) => openShareProperties([p])}
          />
        ) : null}

        {shareProperties.length > 0 || Boolean(shareProject) ? (
          <WhatsAppShareModal
            open={true}
            properties={shareProperties}
            project={shareProject?.project ?? null}
            projectUnitsCount={shareProject?.verifiedUnitsCount ?? 0}
            areaBasis={filter.areaBasis}
            onClose={() => {
              setShareProperties([]);
              setShareProject(null);
            }}
          />
        ) : null}

        {authModalOpen ? <AuthModal /> : null}

        {devRepInviteToken ? (
          <DeveloperInviteClaimModal
            token={devRepInviteToken}
            onActivate={claimDeveloperRepInvite}
            onDismiss={() => {
              setDevRepInviteToken(null);
              if (
                typeof window !== 'undefined' &&
                window.location.pathname.startsWith('/invite/developer/')
              ) {
                setRoute('projects');
              }
            }}
          />
        ) : null}
      </Suspense>
    </AppShell>
  );
};

export function App() {
  return (
    <ErrorBoundary
      title="Unable to load The Leasing Company"
      description="An unexpected error interrupted this page. Your account and records are safe. Click Retry View or reload the page."
    >
      <TlcProvider>
        <TlcWorkspaceRouter />
      </TlcProvider>
    </ErrorBoundary>
  );
}

export default App;
