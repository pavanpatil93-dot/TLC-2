import { useTraffic } from './lib/traffic';
import React, { useState } from 'react';
import { DirectoryProject, PropertyItem, UserRole } from './types/tlc';
import { TlcProvider, useTlcStore } from './store/useTlcStore';
import { AppShell } from './components/AppShell';
import { PropertyDetailDrawer } from './components/PropertyDetailDrawer';
import { AddEditPropertyModal } from './components/AddEditPropertyModal';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { DashboardScreen } from './screens/DashboardScreen';
import { RoleDashboardScreen } from './screens/RoleDashboardScreen';
import { RoleEnquiriesScreen } from './screens/RoleEnquiriesScreen';
import { MyListingsScreen } from './screens/MyListingsScreen';
import { TlcConnectScreen } from './screens/TlcConnectScreen';
import { ReverificationRequiredScreen } from './screens/ReverificationRequiredScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { PropertyUploadScreen } from './screens/PropertyUploadScreen';
import { CompareScreen } from './screens/CompareScreen';
import { ClientMatcherScreen } from './screens/ClientMatcherScreen';
import { PublicRequirementRecommendations } from './components/PublicRequirementRecommendations';
import { SavedScreen } from './screens/SavedScreen';
import { FlexCoworkingScreen } from './screens/FlexCoworkingScreen';
import { CommercialServicesScreen } from './screens/CommercialServicesScreen';
import { ShortsScreen } from './screens/ShortsScreen';
import { ProjectDirectoryScreen } from './screens/ProjectDirectoryScreen';
import { CrmWorkspaceScreen } from './screens/CrmWorkspaceScreen';
import { DealPipelineScreen } from './screens/DealPipelineScreen';
import { CallIntelligenceScreen } from './screens/CallIntelligenceScreen';
import { TenantsLeasesScreen } from './screens/TenantsLeasesScreen';
import { PuneIntelligenceScreen } from './screens/PuneIntelligenceScreen';
import { BrokerageCalculatorScreen } from './screens/BrokerageCalculatorScreen';
import { DailyOpsScreen } from './screens/DailyOpsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { PropertyDetailPage } from './screens/PropertyDetailPage';
import { ProjectDetailPage } from './screens/ProjectDetailPage';
import { AdminProjectManagementWorkspace } from './components/AdminProjectManagementWorkspace';
import { DeveloperProjectsWorkspace } from './components/DeveloperProjectsWorkspace';
import { canAccessRoute } from './utils/permissions';

export const TlcWorkspaceRouter: React.FC = () => {
  const { route, filter, properties, startUploadProperty, openAuthModal } = useTlcStore();

  const [detailPropertyId, setDetailPropertyId] = useState<string | null>(null);
  const [addEditOpen, setAddEditOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertyItem | null>(null);
  const [shareProperties, setShareProperties] = useState<PropertyItem[]>([]);
  const [shareProject, setShareProject] = useState<{
    project: DirectoryProject;
    verifiedUnitsCount: number;
  } | null>(null);

  const detailProperty = properties.find((p) => p.id === detailPropertyId) ?? null;
  const {isStaffSession, isAuthenticated, selectedProjectSlug, selectedPropertySlug, portalView, activeAccount, inventoryLoadError, shortlistIds, openPropertyPage, openProjectPage, toggleShortlist, setRoute}=useTlcStore();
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
    switch (route) {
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
        if (!isAuthenticated || !canAccessRoute(activeAccount.role, 'project-admin')) {
          return (
            <ProjectDirectoryScreen
              onOpenProperty={openDetailDrawer}
              onShareProject={openShareProjectModal}
            />
          );
        }
        if (activeAccount.role === UserRole.DEVELOPER) {
          return (
            <DeveloperProjectsWorkspace
              onOpenUnitStock={() => setRoute('my-listings')}
              onOpenTlcConnect={() => setRoute('tlc-connect')}
              onOpenPublicPreview={(prj) => openProjectPage(prj)}
            />
          );
        }
        return (
          <AdminProjectManagementWorkspace
            onOpenPublicPreview={(prj) => openProjectPage(prj)}
            onSwitchToPublicView={() => setRoute('projects')}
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
        return <SettingsScreen />;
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
        {renderScreen()}
      </ErrorBoundary>

      <PropertyDetailDrawer
        key={activeAccount.id}
        property={canViewPropertyDetails ? detailProperty : null}
        areaBasis={filter.areaBasis}
        onClose={() => setDetailPropertyId(null)}
        onEdit={openEditModal}
        onShareWhatsApp={(p) => openShareProperties([p])}
      />

      <AddEditPropertyModal
        open={addEditOpen}
        editing={editingProperty}
        onClose={() => {
          setAddEditOpen(false);
          setEditingProperty(null);
        }}
      />

      <WhatsAppShareModal
        open={shareProperties.length > 0 || Boolean(shareProject)}
        properties={shareProperties}
        project={shareProject?.project ?? null}
        projectUnitsCount={shareProject?.verifiedUnitsCount ?? 0}
        areaBasis={filter.areaBasis}
        onClose={() => {
          setShareProperties([]);
          setShareProject(null);
        }}
      />

      <AuthModal />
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
