import { useTraffic } from './lib/traffic';
import React, { useState } from 'react';
import { DirectoryProject, PropertyItem } from './types/tlc';
import { TlcProvider, useTlcStore } from './store/useTlcStore';
import { AppShell } from './components/AppShell';
import { PropertyDetailDrawer } from './components/PropertyDetailDrawer';
import { AddEditPropertyModal } from './components/AddEditPropertyModal';
import { AuthModal } from './components/AuthModal';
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
import { ShortsFeedView } from './features/shorts/ShortsFeedView';
import { createShortsHttpLoader } from './features/shorts/shortsHttpLoader';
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
  const {isStaffSession, selectedProjectSlug, selectedPropertySlug, portalView, activeAccount, inventoryLoadError, shortlistIds, openPropertyPage, toggleShortlist}=useTlcStore();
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
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'dashboard':
        return (
          <DashboardScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'explore':
        return (
          <ExploreScreen
            key={JSON.stringify([activeAccount.id, activeAccount.role, portalView])}
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'reverification':
        return (
          <ReverificationRequiredScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
          />
        );
      case 'upload':
        return <PropertyUploadScreen key={JSON.stringify([activeAccount.id, activeAccount.role, portalView])} onOpenProperty={(p) => setDetailPropertyId(p.id)} />;
      case 'my-listings':
        return (
          <MyListingsScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'tlc-connect':
        return (
          <TlcConnectScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'enquiries':
        return <RoleEnquiriesScreen onOpenProperty={(p) => setDetailPropertyId(p.id)} />;
      case 'projects':
        return (
          <ProjectDirectoryScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProject={openShareProjectModal}
          />
        );
      case 'property-detail':
        return (
          <PropertyDetailPage
            key={`${selectedPropertySlug || ''}:${isStaffSession && portalView === 'admin'}`}
            onShareWhatsApp={(p) => openShareProperties([p])}
            onEditProperty={openEditModal}
          />
        );
      case 'project-detail':
        return (
          <ProjectDetailPage
            key={`${selectedProjectSlug || ''}:${isStaffSession && portalView === 'admin'}`}
            onShareProject={openShareProjectModal}
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
          />
        );
      case 'calls':
        return <CallIntelligenceScreen />;
      case 'crm':
        return (
          <CrmWorkspaceScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'pipeline':
        return <DealPipelineScreen />;
      case 'matcher':
        if(!(isStaffSession && portalView==='admin'))return <PublicRequirementRecommendations key={activeAccount.id} inventory={properties} inventoryLoadError={inventoryLoadError} shortlistIds={shortlistIds} onOpenProperty={openPropertyPage} onToggleShortlist={toggleShortlist}/>;
        return (
          <ClientMatcherScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'shorts':
        return <ShortsFeedView loadPage={createShortsHttpLoader()} />;
      case 'flex':
        return <FlexCoworkingScreen />;
      case 'services':
        return <CommercialServicesScreen />;
      case 'compare':
        return (
          <CompareScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
      case 'saved':
        return (
          <SavedScreen
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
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
            onOpenProperty={(p) => setDetailPropertyId(p.id)}
            onShareProperties={(list) => setShareProperties(list)}
          />
        );
    }
  };

  return (
    <AppShell onAddProperty={openAddModal}>
      {renderScreen()}

      <PropertyDetailDrawer
        property={detailProperty}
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
    <TlcProvider>
      <TlcWorkspaceRouter />
    </TlcProvider>
  );
}

export default App;
