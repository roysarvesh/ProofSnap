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
  attemptDeleteEvidencePhoto,
  createDemoSession,
  fetchAuditChainVerification,
  fetchDemoAccounts,
  fetchDemoWorkspace,
  fetchServerHealth,
  generateDemoDisputePdf,
  generateInspectionPdf,
  postDemoComment,
  raiseDemoDispute,
  replaceEvidencePhoto,
  requestDemoDisputeManualReview,
  resetDemoWorkspace,
  resolveDemoDispute,
  reviewDemoFinding,
  runSixSeatAnalysis,
  sealEvidenceManifest,
  setInMemoryDemoToken,
  toggleAdminDemoMode,
  uploadInspectionPhoto,
  type ServerHealthStatus,
} from './services/apiClient';
import type {
  AuditChainVerification,
  DemoAccountInfo,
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
import { ImageTrustAnalyzerPage } from './components/ImageTrustAnalyzerPanel';
import { AppShell, type NavSection } from './layouts/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { InspectionWorkspacePage } from './pages/InspectionWorkspacePage';
import { EvidenceTimelinePage } from './pages/EvidenceTimelinePage';
import {
  ComparisonsPage,
  ReportsPage,
  SettingsPage,
  TeamPage,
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

  // Isolated Demo Mode state (in-memory only, never mixed with Firebase Auth / Firestore)
  const [demoModeEnabled, setDemoModeEnabled] = useState(true);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);
  const [demoAccount, setDemoAccount] = useState<DemoAccountInfo | null>(null);
  const [auditVerification, setAuditVerification] = useState<AuditChainVerification | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const [loadingData, setLoadingData] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [health, setHealth] = useState<ServerHealthStatus | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);
  const [showCreatePropertyModal, setShowCreatePropertyModal] = useState(false);

  const isDemoSession = Boolean(demoAccount);

  // Startup Firestore connection check, server health, and demo account directory
  useEffect(() => {
    testFirestoreConnection();
    fetchServerHealth()
      .then((h) => {
        setHealth(h);
        setDemoModeEnabled(h.demoModeEnabled);
      })
      .catch(() => {});
    fetchDemoAccounts()
      .then((res) => {
        setDemoModeEnabled(res.demoModeEnabled);
        setDemoAccounts(res.accounts);
      })
      .catch(() => {});
  }, []);

  const refreshDemoWorkspace = useCallback(async () => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const data = await fetchDemoWorkspace();
      setWorkspace(data);
      setAuditVerification(data.auditVerification);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load demo workspace.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshWorkspace = useCallback(async (user: User) => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const data = await loadWorkspaceData(user.uid, user.email || '');
      setWorkspace(data);
      fetchAuditChainVerification()
        .then((v) => setAuditVerification(v.verification))
        .catch(() => {});
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleDemoLogin = useCallback(
    async (uid: string) => {
      setGlobalError(null);
      const session = await createDemoSession(uid);
      setDemoAccount(session.account);
      setProfile({
        uid: session.account.uid,
        email: session.account.email,
        displayName: session.account.name,
        role: session.account.role,
        organization: session.account.organization || 'ProofSnap Demo Sandbox',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSelectedPropertyId(null);
      setSelectedInspectionId(null);
      setActiveNav('overview');
      await refreshDemoWorkspace();
    },
    [refreshDemoWorkspace],
  );

  const handleExitDemoOrSignOut = async () => {
    if (isDemoSession) {
      setInMemoryDemoToken(null);
      setDemoAccount(null);
      setProfile(null);
      setWorkspace(EMPTY_WORKSPACE);
      setAuditVerification(null);
      setSelectedPropertyId(null);
      setSelectedInspectionId(null);
      setActiveNav('overview');
      return;
    }
    await signOutUser();
  };

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        // Exit any demo session cleanly when signing into a real Firebase account
        setInMemoryDemoToken(null);
        setDemoAccount(null);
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
      } else if (!demoAccount) {
        setProfile(null);
        setWorkspace(EMPTY_WORKSPACE);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [preferredRole, refreshWorkspace, demoAccount]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center">
        <p className="text-sm text-[#526071] font-mono">Loading ProofSnap 2.0…</p>
      </div>
    );
  }

  if (!firebaseUser && !isDemoSession) {
    return (
      <AuthScreen
        preferredRole={preferredRole}
        onPreferredRoleChange={setPreferredRole}
        demoModeEnabled={demoModeEnabled}
        demoAccounts={demoAccounts}
        onDemoLogin={handleDemoLogin}
      />
    );
  }

  if (firebaseUser && !isDemoSession && !firebaseUser.emailVerified) {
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
    if (!firebaseUser) return;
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

  const handleResetDemoData = async () => {
    await resetDemoWorkspace();
    if (isDemoSession) {
      await refreshDemoWorkspace();
    }
  };

  // Breadcrumb + Primary Contextual Action
  const sectionLabels: Record<NavSection, string> = {
    overview: 'Overview',
    properties: 'Properties',
    inspections: 'Inspections',
    timeline: 'Evidence Timeline',
    comparisons: 'Comparisons',
    trust: 'Image Trust Analyzer',
    reports: 'Reports',
    team: 'Team & Audit',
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
    !isDemoSession && (activeNav === 'overview' || activeNav === 'properties') && profile.role !== 'tenant'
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
      isDemoSession={isDemoSession}
      demoAccounts={demoAccounts}
      onSwitchDemoAccount={handleDemoLogin}
      onResetDemoData={handleResetDemoData}
      onSignOut={handleExitDemoOrSignOut}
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
              images={workspace.images}
              findings={workspace.findings}
              comments={workspace.comments}
              disputes={workspace.disputes}
              reports={workspace.reports}
              isDemoSession={isDemoSession}
              seedingDemo={seedingDemo}
              onLoadDemo={handleLoadDemo}
              onAcceptInvite={async (prop) => {
                if (!firebaseUser) return;
                await acceptTenantPropertyInvite(prop, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onOpenInspection={openInspection}
              onOpenProperty={openProperty}
              onOpenTimeline={() => setActiveNav('timeline')}
              onOpenTrustAnalyzer={() => setActiveNav('trust')}
              onOpenReports={() => setActiveNav('reports')}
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
                if (isDemoSession || !firebaseUser) {
                  setGlobalError('Creating new properties is available in Production Firebase accounts.');
                  return;
                }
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
                if (isDemoSession || !firebaseUser) return;
                await createRoomRecord({
                  ...input,
                  actorUid: profile.uid,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onInviteTenant={async (property, email) => {
                if (isDemoSession || !firebaseUser) return;
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onCreateInspection={async (input: {
                property: Property;
                type: InspectionType;
                title: string;
                baselineInspectionId?: string;
              }) => {
                if (isDemoSession || !firebaseUser) return;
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
                  captureMethod: params.captureMethod,
                  includeGpsConsent: params.includeGpsConsent,
                  clientCapturedAt: new Date(params.file.lastModified).toISOString(),
                  existingHashes: params.existingHashes,
                });
                if (isDemoSession) {
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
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
                }
              }}
              onReplacePhoto={async (params) => {
                const res = await replaceEvidencePhoto({
                  originalImageId: params.originalImage.id,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                  previousVersion: params.originalImage.version ?? 1,
                  file: params.file,
                  reason: params.reason,
                  captureMethod: params.captureMethod,
                });
                if (isDemoSession) {
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
                  await saveInspectionImageRecord({
                    property: params.property,
                    inspectionId: params.inspection.id,
                    roomId: params.originalImage.roomId,
                    uploadedBy: profile.uid,
                    surfaceTag: params.originalImage.surfaceTag,
                    viewpointLabel: `${params.originalImage.viewpointLabel} (v${res.replacement.version})`,
                    upload: res.replacement,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onAttemptDeletePhoto={async (params) => {
                const res = await attemptDeleteEvidencePhoto({
                  imageId: params.image.id,
                  propertyId: params.property.id,
                  inspectionId: params.inspection.id,
                });
                if (isDemoSession) {
                  await refreshDemoWorkspace();
                }
                return { rejected: res.rejected, message: res.message };
              }}
              onRunAnalysis={async (params) => {
                const res = await runSixSeatAnalysis(params);
                if (isDemoSession) {
                  setWorkspace((prev) => ({
                    ...prev,
                    findings: [
                      ...prev.findings.filter((f) => f.inspectionId !== params.inspection.id),
                      ...res.findings.map((f) => ({
                        ...f,
                        propertyId: params.property.id,
                        inspectionId: params.inspection.id,
                        ownerId: params.property.ownerId,
                        participantIds: params.property.participantIds,
                        reviewStatus: 'pending' as const,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      })),
                    ],
                  }));
                } else if (firebaseUser) {
                  await persistOrchestrationResults({
                    property: params.property,
                    inspection: params.inspection,
                    actorUid: profile.uid,
                    result: res,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onReviewFinding={async (property, finding, status) => {
                if (isDemoSession) {
                  await reviewDemoFinding(finding.id, status);
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
                  await updateFindingReviewStatus({
                    property,
                    finding,
                    reviewStatus: status,
                    reviewerUid: profile.uid,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRaiseDispute={async (property, finding, reason) => {
                if (isDemoSession) {
                  await raiseDemoDispute({
                    propertyId: property.id,
                    inspectionId: finding.inspectionId,
                    findingId: finding.id,
                    reason,
                  });
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
                  await raiseFindingDispute({
                    property,
                    finding,
                    raisedBy: profile.uid,
                    raisedByRole: profile.role,
                    reason,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onRequestManualReview={
                isDemoSession
                  ? async (dispute) => {
                      await requestDemoDisputeManualReview(dispute.id);
                      await refreshDemoWorkspace();
                    }
                  : undefined
              }
              onGenerateDisputePdf={
                isDemoSession
                  ? async (dispute) => {
                      const rpt = await generateDemoDisputePdf(dispute.id);
                      await refreshDemoWorkspace();
                      return rpt.downloadUrl;
                    }
                  : undefined
              }
              onResolveDispute={async (property, dispute, note) => {
                if (isDemoSession) {
                  await resolveDemoDispute(dispute.id, note);
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
                  await resolveDisputeRecord({
                    property,
                    dispute,
                    resolvedBy: profile.uid,
                    resolutionNote: note,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onPostComment={async (property, inspectionId, body, findingId) => {
                if (isDemoSession) {
                  await postDemoComment({
                    propertyId: property.id,
                    inspectionId,
                    findingId,
                    body,
                  });
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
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
                }
              }}
              onSignInspection={async (property, inspection, side) => {
                if (isDemoSession || !firebaseUser) return;
                await signInspectionRecord({
                  property,
                  inspection,
                  signerUid: profile.uid,
                  signerSide: side,
                });
                await refreshWorkspace(firebaseUser);
              }}
              onFinalizeInspection={async (property, inspection, inspImages, inspFindings) => {
                if (isDemoSession || !firebaseUser) return;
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
                if (!isDemoSession && firebaseUser) {
                  await saveGeneratedReportMetadata({
                    property,
                    inspection,
                    generatedBy: profile.uid,
                    ...pdf,
                  });
                  await refreshWorkspace(firebaseUser);
                }
                return pdf.downloadUrl;
              }}
            />
          )}

          {activeNav === 'timeline' && (
            <EvidenceTimelinePage
              properties={workspace.properties}
              rooms={workspace.rooms}
              inspections={workspace.inspections}
              images={workspace.images}
              findings={workspace.findings}
              comments={workspace.comments}
              onOpenInspection={openInspection}
              onStartFollowupComparison={
                !isDemoSession && firebaseUser
                  ? async (property: Property, baseline: Inspection) => {
                      const created = await createInspectionRecord({
                        property,
                        createdBy: profile.uid,
                        type: 'move_out',
                        title: `Comparison vs. ${baseline.title}`,
                        baselineInspectionId: baseline.id,
                      });
                      await refreshWorkspace(firebaseUser);
                      openInspection(created.id);
                    }
                  : undefined
              }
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
                if (isDemoSession) {
                  await reviewDemoFinding(finding.id, status);
                  await refreshDemoWorkspace();
                } else if (firebaseUser) {
                  await updateFindingReviewStatus({
                    property,
                    finding,
                    reviewStatus: status,
                    reviewerUid: profile.uid,
                  });
                  await refreshWorkspace(firebaseUser);
                }
              }}
              onOpenInspection={openInspection}
            />
          )}

          {activeNav === 'trust' && <ImageTrustAnalyzerPage images={workspace.images} />}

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
              auditVerification={auditVerification}
              agentRuns={workspace.agentRuns}
              isDemoSession={isDemoSession}
              onInviteTenant={async (property, email) => {
                if (isDemoSession || !firebaseUser) return;
                await inviteTenantToProperty(property, email, profile.uid);
                await refreshWorkspace(firebaseUser);
              }}
              onRefreshAuditVerification={async () => {
                const res = await fetchAuditChainVerification();
                setAuditVerification(res.verification);
              }}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsPage
              profile={profile}
              health={health}
              isDemoSession={isDemoSession}
              demoModeEnabled={demoModeEnabled}
              onToggleAdminDemoMode={async (enabled) => {
                const res = await toggleAdminDemoMode(enabled);
                setDemoModeEnabled(res.demoModeEnabled);
              }}
              onResetDemoData={handleResetDemoData}
              onSaveProfile={async (updates) => {
                if (isDemoSession) return;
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

