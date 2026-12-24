import type {
  AgentSeatId,
  AgentSeatSnapshot,
  BoardStatus,
  ConditionClassification,
  CvSubAgentTrace,
  DiffRegion,
} from '../../src/types/domain';

/**
 * Exact 7-field structured handoff protocol inherited from
 * plugins/six-seat-team/skills/team-board/SKILL.md
 */
export interface SixSeatHandoff {
  from: AgentSeatId;
  to: AgentSeatId | 'human_review';
  objective: string;
  artifacts: string[];
  decisions: string[];
  openQuestions: string[];
  nextGate: string;
}

export interface OrchestrationImageInput {
  id: string;
  roomId: string;
  roomName: string;
  roomType: string;
  surfaceTag: string;
  viewpointLabel: string;
  storageKey: string;
  sha256: string;
  dHash?: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  serverUploadedAt: string;
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  isDuplicate: boolean;
}

export interface OrchestrationRoomInput {
  id: string;
  name: string;
  roomType: string;
  fixtures: string[];
  checklistItems: string[];
}

export interface OrchestrationRequest {
  propertyId: string;
  propertyName: string;
  inspectionId: string;
  inspectionType: 'move_in' | 'periodic' | 'maintenance' | 'move_out';
  rooms: OrchestrationRoomInput[];
  baselineImages: OrchestrationImageInput[];
  currentImages: OrchestrationImageInput[];
  useGemini?: boolean;
}

export interface GeneratedFindingDraft {
  id: string;
  roomId: string;
  baselineImageId?: string;
  currentImageId: string;
  heatmapUrl?: string;
  heatmapStorageKey?: string;
  classification: ConditionClassification;
  surface: string;
  observation: string;
  uncertaintyNote?: string;
  confidence: number;
  ssimScore: number;
  alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
  regions: DiffRegion[];
  cvSubAgents?: CvSubAgentTrace[];
  auditStatus: 'pass' | 'flagged' | 'fail';
  auditNotes: string;
}

export interface SeatEventOutput {
  seat: AgentSeatId;
  task: string;
  status: BoardStatus | 'Failed';
  durationMs: number;
  retries: number;
  outputSummary: string;
  errorDetail?: string;
  handoff: SixSeatHandoff;
}

export interface OrchestrationResponse {
  runId: string;
  boardStatus: BoardStatus;
  modelUsed: string;
  totalDurationMs: number;
  geminiCallsCount: number;
  retryCount: number;
  summary: string;
  seatStatuses: Record<AgentSeatId, AgentSeatSnapshot>;
  events: SeatEventOutput[];
  findings: GeneratedFindingDraft[];
  missingChecklistByRoom: Record<string, string[]>;
  retakeRequiredImageIds: string[];
}
