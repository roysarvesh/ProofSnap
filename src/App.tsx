import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signOutUser, testFirestoreConnection } from './services/firebase';
import {
  acceptTenantPropertyInvite,
  createDemoWorkspaceForUser,
  createInspectionRecord,
  createPropertyRecord,
  createRoomRecord,
  finalizeAndSealInspection,
  getOrCreateUserProfile,
  inviteTenantToProperty,
  loadWorkspaceData,
  persistOrchestrationResults,
  postInspectionComment,
  raiseFindingDispute,
  resolveDisputeRecord,
  saveGeneratedReportMetadata,
  saveInspectionImageRecord,
  signInspectionRecord,
  updateFindingReviewStatus,
  updateUserProfile,
  type WorkspaceData,
} from './services/firestoreService';
import {
  fetchServerHealth,
  generateInspectionPdf,
  runSixSeatAnalysis,
  sealEvidenceManifest,
  uploadInspectionPhoto,
  type ServerHealthStatus,
} from './services/apiClient';
import type {
  Inspection,
  InspectionType,
  Property,
  PropertyType,
  RoomType,
  UserProfile,
  UserRole,
  VisualFinding,
} from './types/domain';
import { AuthScreen } from './components/AuthScreen';
import { AppShell, type NavSection } from './layouts/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { InspectionWorkspacePage } from './pages/InspectionWorkspacePage';
import {
  ComparisonsPage,
  ReportsPage,
  SettingsPage,
  TeamPage,
  TimelinePage,
} from './pages/SecondaryPages';

const EMPTY_WORKSPACE: WorkspaceData = {
  properties: [],
  rooms: [],
  inspections: [],
  images: [],
  findings: [],
  evidenceRecords: [],
  agentRuns: [],
  agentEvents: [],
  comments: [],
  disputes: [],
  reports: [],
  auditLogs: [],
  invitedProperties: [],
};

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [preferredRole, setPreferredRole] = useState<UserRole>('landlord');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const [loadingData, setLoadingData] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [health, setHealth] = useState<ServerHealthStatus | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);
  const [showCreatePropertyModal, setShowCreatePropertyModal] = useState(false);

  // Startup Firestore connection check & server health
  useEffect(() => {
    testFirestoreConnection();
    fetchServerHealth().then(setHealth).catch(() => {});
  }, []);

  const refreshWorkspace = useCallback(async (user: User) => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const data = await loadWorkspaceData(user.uid, user.email || '');
      setWorkspace(data);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        if (!user.emailVerified) {
          setProfile(null);
          setAuthReady(true);
          return;
        }
        try {
          const userProf = await getOrCreateUserProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'User',
            preferredRole,
          });
          setProfile(userProf);
          await refreshWorkspace(user);
        } catch (err) {
          setGlobalError(err instanceof Error ? err.message : 'Account initialization failed.');
        }
      } else {
        setProfile(null);
        setWorkspace(EMPTY_WORKSPACE);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [preferredRole, refreshWorkspace]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center">
        <p className="text-sm text-[#526071] font-mono">Loading ProofSnap 2.0…</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthScreen
        preferredRole={preferredRole}
        onPreferredRoleChange={setPreferredRole}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E6E3DC] rounded-xl p-8 space-y-4">
          <h1 className="text-lg font-semibold text-[#0F1E36]">Verify your email address</h1>
          <p className="text-sm text-[#526071]">
            Evidence integrity rules require a verified email address before accessing or signing
            inspection records. Check your inbox for {firebaseUser.email}, verify your account, and
            reload.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] rounded-lg cursor-pointer"
            >
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-4 py-2 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center">
        <p className="text-sm text-[#526071] font-mono">Initializing workspace profile…</p>
      </div>
    );
  }

  const openProperty = (propertyId: string) => {
    setSelectedPropertyId(propertyId);
    setActiveNav('properties');
  };

  const openInspection = (inspectionId: string) => {
    setSelectedInspectionId(inspectionId);
    setActiveNav('inspections');
  };

  const handleLoadDemo = async () => {
    setSeedingDemo(true);
    setGlobalError(null);
    try {
      const propId = await createDemoWorkspaceForUser(profile.uid, profile.displayName);
      await refreshWorkspace(firebaseUser);
      setSelectedPropertyId(propId);
      setActiveNav('properties');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to create demo workspace.');
    } finally {
      setSeedingDemo(false);
    }
  };

  // Breadcrumb + Primary Contextual Action
  const sectionLabels: Record<NavSection, string> = {
    overview: 'Overview',
    properties: 'Properties',
    inspections: 'Inspections',
    timeline: 'Evidence Timeline',
    comparisons: 'Comparisons',
    reports: 'Reports',
    team: 'Team',
    settings: 'Settings',
  };

  const breadcrumb = ['ProofSnap', sectionLabels[activeNav]];
  if (activeNav === 'properties' && selectedPropertyId) {
    const p = workspace.properties.find((item) => item.id === selectedPropertyId);
    if (p) breadcrumb.push(p.name);
  }
  if (activeNav === 'inspections' && selectedInspectionId) {
    const ins = workspace.inspections.find((item) => item.id === selectedInspectionId);
    if (ins) breadcrumb.push(ins.title);
  }

  const primaryAction =
    activeNav === 'overview' || activeNav === 'properties'
      ? {
          label: 'Register Property',
          onClick: () => {
            setSelectedPropertyId(null);
            setActiveNav('properties');
            setShowCreatePropertyModal(true);
          },
        }
      : undefined;

  return (
    <AppShell
      activeNav={activeNav}
      onSelectNav={(nav) => {
        setActiveNav(nav);
        if (nav !== 'properties') setSelectedPropertyId(null);
        if (nav !== 'inspections') setSelectedInspectionId(null);
      }}
      breadcrumb={breadcrumb}
      primaryAction={primaryAction}
      profile={profile}
      onSignOut={() => signOutUser()}
    >
      {globalError && (
        <div className="mb-6 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <span className="break-words">{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            className="text-[#991B1B] font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loadingData && workspace.properties.length === 0 ? (
        <div className="space-y-4">
          <div className="h-24 bg-white border border-[#E6E3DC] rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-[#E6E3DC] rounded-xl animate-pulse" />
        </div>
      ) : (
        <>
          {activeNav === 'overview' && (
            <OverviewPage
              profile={profile}
              properties={workspace.properties}
              invitedProperties={workspace.invitedProperties}
              inspections={workspace.inspections}
              findings={workspace.findings}
              disputes={workspace.disputes}
              seedingDemo={seedingDemo}
              onLoadDemo={handleLoadDemo}
              onAcceptInvite={async (prop) => {
                await acceptTenantPropertyInvite(prop, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onOpenInspection={openInspection}
              onOpenProperty={openProperty}
              onCreatePropertyNav={() => {
                setSelectedPropertyId(null);
                setActiveNav('properties');
                setShowCreatePropertyModal(true);
              }}
            />
          )}

          {activeNav === 'properties' && (
            <PropertiesPage
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              findings={workspace.findings}
              selectedPropertyId={selectedPropertyId}
              currentUid={profile.uid}
              showCreateModal={showCreatePropertyModal}
              onToggleCreateModal={setShowCreatePropertyModal}
              onSelectProperty={setSelectedPropertyId}
              onCreateProperty={async (input: {
                name: string;
                address: string;
                unitNumber?: string;
                propertyType: PropertyType;
                tenantEmail?: string;
              }) => {
                const created = await createPropertyRecord({
                  ownerId: profile.uid,
                  ...input,
                });
                await refreshWorkspace(firebaseUser);
                setSelectedPropertyId(created.id);
              }}
              onAddRoom={async (input: {
                property: Property;
                name: string;
                roomType: RoomType;
                description: string;
                fixtures: string[];
              }) => {
                await createRoomRecord({
                  ...input,
                  actorUid: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onInviteTenant={async (property, email) => {
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onCreateInspection={async (input: {
                property: Property;
                type: InspectionType;
                title: string;
                baselineInspectionId?: string;
              }) => {
                const created = await createInspectionRecord({
                  ...input,
                  createdBy: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
                openInspection(created.id);
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'inspections' && (
            <InspectionWorkspacePage
              profile={profile}
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              evidenceRecords={workspace.evidenceRecords}
              agentRuns={workspace.agentRuns}
              agentEvents={workspace.agentEvents}
              comments={workspace.comments}
              disputes={workspace.disputes}
              selectedInspectionId={selectedInspectionId}
              onSelectInspection={setSelectedInspectionId}
              onUploadPhoto={async (params) => {
                const uploaded = await uploadInspectionPhoto({
                  file: params.file,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                  roomId: params.roomId,
                  surfaceTag: params.surfaceTag,
                  viewpointLabel: params.viewpointLabel,
                  clientCapturedAt: new Date(params.file.lastModified).toISOString(),
                  existingHashes: params.existingHashes,
                });
                await saveInspectionImageRecord({
                  property: params.property,
                  inspectionId: params.inspection.id,
                  roomId: params.roomId,
                  uploadedBy: profile.uid,
                  surfaceTag: params.surfaceTag,
                  viewpointLabel: params.viewpointLabel,
                  upload: uploaded,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onRunAnalysis={async (params) => {
                const res = await runSixSeatAnalysis(params);
                await persistOrchestrationResults({
                  property: params.property,
                  inspection: params.inspection,
                  actorUid: profile.uid,
                  result: res,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onReviewFinding={async (property, finding, status) => {
                await updateFindingReviewStatus({
                  property,
                  finding,
                  reviewStatus: status,
                  reviewerUid: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onRaiseDispute={async (property, finding, reason) => {
                await raiseFindingDispute({
                  property,
                  finding,
                  raisedBy: profile.uid,
                  raisedByRole: profile.role,
                  reason,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onResolveDispute={async (property, dispute, note) => {
                await resolveDisputeRecord({
                  property,
                  dispute,
                  resolvedBy: profile.uid,
                  resolutionNote: note,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onPostComment={async (property, inspectionId, body, findingId) => {
                await postInspectionComment({
                  property,
                  inspectionId,
                  findingId,
                  authorId: profile.uid,
                  authorName: profile.displayName,
                  authorRole: profile.role,
                  body,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onSignInspection={async (property, inspection, side) => {
                await signInspectionRecord({
                  property,
                  inspection,
                  signerUid: profile.uid,
                  signerSide: side,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onFinalizeInspection={async (property, inspection, inspImages, inspFindings) => {
                const sealed = await sealEvidenceManifest({
                  propertyId: property.id,
                  inspectionId: inspection.id,
                  version: inspection.version,
                  imageHashes: inspImages.map((i) => i.sha256),
                  findingIds: inspFindings.map((f) => f.id),
                });
                await finalizeAndSealInspection({
                  property,
                  inspection,
                  actorUid: profile.uid,
                  manifestSha256: sealed.manifestSha256,
                  imageCount: inspImages.length,
                  findingCount: inspFindings.length,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onGeneratePdf={async (
                property,
                inspection,
                propRooms,
                allImgs,
                inspFindings,
                inspComments,
                inspDisputes,
                manifestSha256,
              ) => {
                const pdf = await generateInspectionPdf({
                  property,
                  inspection,
                  rooms: propRooms,
                  images: allImgs,
                  findings: inspFindings,
                  comments: inspComments,
                  disputes: inspDisputes,
                  manifestSha256,
                });
                await saveGeneratedReportMetadata({
                  property,
                  inspection,
                  generatedBy: profile.uid,
                  ...pdf,
                });
                await refreshWorkspace(firebaseUser);
                return pdf.downloadUrl;
              }}
            />
          )}

          {activeNav === 'timeline' && (
            <TimelinePage
              properties={workspace.properties}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              onOpenInspection={openInspection}
              onStartFollowupComparison={async (property: Property, baseline: Inspection) => {
                const created = await createInspectionRecord({
                  property,
                  createdBy: profile.uid,
                  type: 'move_out',
                  title: `Comparison vs. ${baseline.title}`,
                  baselineInspectionId: baseline.id,
                });
                await refreshWorkspace(firebaseUser);
                openInspection(created.id);
              }}
            />
          )}

          {activeNav === 'comparisons' && (
            <ComparisonsPage
              properties={workspace.properties}
              rooms={workspace.rooms}
              images={workspace.images}
              findings={workspace.findings}
              onReviewFinding={async (
                property: Property,
                finding: VisualFinding,
                status: 'accepted' | 'disputed' | 'resolved',
              ) => {
                await updateFindingReviewStatus({
                  property,
                  finding,
                  reviewStatus: status,
                  reviewerUid: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsPage
              properties={workspace.properties}
              inspections={workspace.inspections}
              reports={workspace.reports}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'team' && (
            <TeamPage
              profile={profile}
              properties={workspace.properties}
              auditLogs={workspace.auditLogs}
              agentRuns={workspace.agentRuns}
              onInviteTenant={async (property, email) => {
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsPage
              profile={profile}
              health={health}
              onSaveProfile={async (updates) => {
                await updateUserProfile(profile.uid, updates);
                setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
              }}
            />
          )}
        </>
      )}
    </AppShell>
  );
}

export default App;
