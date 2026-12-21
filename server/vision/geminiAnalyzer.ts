import { GoogleGenAI } from '@google/genai';
import type { ConditionClassification, DiffRegion } from '../../src/types/domain';

export interface GeminiVisualFindingOutput {
  classification: ConditionClassification;
  surface: string;
  observation: string;
  uncertaintyNote: string;
  confidence: number;
}

export interface GeminiPairAnalysisResult {
  findings: GeminiVisualFindingOutput[];
  roomSummary: string;
  modelUsed: string;
  retries: number;
}

const DEFAULT_MODEL = 'gemini-helium';

export function getConfiguredGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_MODEL;
}

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

const SYSTEM_INSTRUCTION = `You are the Visual Analysis & Condition Classification Specialist for ProofSnap 2.0, a neutral rental property evidence intelligence platform.

STRICT EVIDENCE RULES:
1. Report only observable visual evidence in the photographs (walls, ceilings, flooring, windows, doors, cabinets, appliances, fixtures, furniture).
2. NEVER attribute legal blame or fault (never state "the tenant broke", "tenant negligence", or "landlord failed to maintain"). Describe physical observations neutrally.
3. Account for normal lighting differences, afternoon shadows, minor camera shifts, furniture repositioning, and compression artifacts—do NOT treat lighting or shadow shifts as damage.
4. Distinguish observations from assumptions. If camera angle, occlusion, or blur makes a condition ambiguous, classify it as UNCERTAIN and explain why in uncertaintyNote.
5. Classify every finding strictly into one of:
   NEW_DAMAGE, EXISTING_DAMAGE, NORMAL_WEAR, CLEANLINESS_ISSUE, MISSING_ITEM, FIXTURE_CHANGE, NO_SIGNIFICANT_CHANGE, UNCERTAIN.
6. Keep observations concise, factual, and grounded in visible surfaces.`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    roomSummary: {
      type: 'string',
      description: 'Concise neutral 1-2 sentence summary of visible room conditions.',
    },
    findings: {
      type: 'array',
      description: '1 to 4 structured visual condition observations for this room.',
      items: {
        type: 'object',
        properties: {
          classification: {
            type: 'string',
            enum: [
              'NEW_DAMAGE',
              'EXISTING_DAMAGE',
              'NORMAL_WEAR',
              'CLEANLINESS_ISSUE',
              'MISSING_ITEM',
              'FIXTURE_CHANGE',
              'NO_SIGNIFICANT_CHANGE',
              'UNCERTAIN',
            ],
          },
          surface: {
            type: 'string',
            description: 'Affected surface or fixture (e.g., Left Plaster Wall, Oak Flooring, Kitchen Ceiling).',
          },
          observation: {
            type: 'string',
            description: 'Neutral factual description of what is visually observed without fault attribution.',
          },
          uncertaintyNote: {
            type: 'string',
            description: 'Any angle, lighting, occlusion, or baseline limitation; empty string if clear.',
          },
          confidence: {
            type: 'number',
            description: 'Calibrated confidence between 0.0 and 1.0.',
          },
        },
        required: ['classification', 'surface', 'observation', 'uncertaintyNote', 'confidence'],
      },
    },
  },
  required: ['roomSummary', 'findings'],
};

async function callWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  timeoutMs = 35000,
): Promise<{ result: T; retries: number }> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= maxRetries) {
    try {
      const result = await Promise.race<T>([
        fn(),
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error(`Gemini request timed out after ${timeoutMs}ms`)), timeoutMs),
        ),
      ]);
      return { result, retries: attempt };
    } catch (err) {
      lastError = err;
      attempt++;
      if (attempt <= maxRetries) {
        await new Promise((r) => setTimeout(r, 700 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function analyzeRoomPairWithGemini(params: {
  roomName: string;
  roomType: string;
  inspectionType: string;
  surfaceTag: string;
  fixtures: string[];
  baselineBuffer?: Buffer;
  baselineMimeType?: string;
  currentBuffer: Buffer;
  currentMimeType: string;
  cvContext?: {
    ssimScore: number;
    alignmentStatus: string;
    alignmentCorrelation: number;
    lightingDelta: number;
    changedAreaPercent: number;
    regions: DiffRegion[];
  };
}): Promise<GeminiPairAnalysisResult> {
  const ai = getGeminiClient();
  const model = getConfiguredGeminiModel();

  const inputBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  if (params.baselineBuffer && params.baselineMimeType) {
    inputBlocks.push({
      type: 'image',
      mime_type: params.baselineMimeType,
      data: params.baselineBuffer.toString('base64'),
    });
  }

  inputBlocks.push({
    type: 'image',
    mime_type: params.currentMimeType,
    data: params.currentBuffer.toString('base64'),
  });

  const promptText = params.baselineBuffer
    ? `Compare Image 1 (earlier BASELINE condition) against Image 2 (current ${params.inspectionType.toUpperCase()} condition).
Room: ${params.roomName} (${params.roomType})
Target Surface / Viewpoint: ${params.surfaceTag}
Registered Fixtures: ${params.fixtures.join(', ') || 'None specified'}
Deterministic CV Pre-Analysis:
- Structural Similarity (SSIM): ${params.cvContext?.ssimScore ?? 'N/A'}
- Alignment Status: ${params.cvContext?.alignmentStatus ?? 'N/A'} (NCC ${params.cvContext?.alignmentCorrelation ?? 'N/A'})
- Lighting Mean Shift: ${params.cvContext?.lightingDelta ?? 0} luma units
- Highlighted Structural Change Regions: ${JSON.stringify(params.cvContext?.regions ?? [])}

Identify any concrete physical changes (cracks, water stains, deep floor scratches, broken glass, missing fixtures, cleanliness issues, normal wear) versus unchanged surfaces. Ignore shadows, daylight changes, and minor viewpoint shifts. Return structured JSON.`
    : `Analyze this single ${params.inspectionType.toUpperCase()} baseline photograph of ${params.roomName} (${params.roomType}).
Target Surface / Viewpoint: ${params.surfaceTag}
Registered Fixtures: ${params.fixtures.join(', ') || 'None specified'}

Document baseline surface conditions objectively. Note any pre-existing damage (EXISTING_DAMAGE), cleanliness issues (CLEANLINESS_ISSUE), or confirm clean baseline condition (NO_SIGNIFICANT_CHANGE). Return structured JSON.`;

  inputBlocks.push({ type: 'text', text: promptText });

  const { result, retries } = await callWithRetry(async () => {
    const interaction = await ai.interactions.create({
      model,
      input: inputBlocks,
      system_instruction: SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty visual analysis response.');
    }
    const parsed = JSON.parse(rawText) as {
      roomSummary?: string;
      findings?: GeminiVisualFindingOutput[];
    };
    return {
      roomSummary: parsed.roomSummary || 'Visual inspection completed.',
      findings: Array.isArray(parsed.findings) ? parsed.findings : [],
    };
  });

  return {
    findings: result.findings,
    roomSummary: result.roomSummary,
    modelUsed: model,
    retries,
  };
}
