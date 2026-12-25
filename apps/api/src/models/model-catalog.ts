import type { AspectRatio, ModelOperation } from '@acp/contracts';

export interface CatalogModel {
  key: string;
  provider: string;
  displayName: string;
  description: string;
  operations: ModelOperation[];
  aspectRatios: AspectRatio[];
  maxVariations: number;
  /** Provisional engineering weight per delivered output. Not a price; pricing is an open product decision. */
  creditWeight: number;
  qualityScore: number;
  reliabilityScore: number;
  medianLatencyMs: number;
  isMock: boolean;
  verified: boolean;
  requiresEnv: string | null;
}

const ALL_RATIOS: AspectRatio[] = ['1:1', '16:9', '9:16', '4:3', '3:4'];

/** Static capability registry seeded into `ai_models`. Observed performance data will refine scores later. */
export const MODEL_CATALOG: CatalogModel[] = [
  {
    key: 'mock-image-v1',
    provider: 'mock',
    displayName: 'Mock image generator',
    description: 'Development mock. Produces labelled abstract placeholder images, not AI output.',
    operations: ['TEXT_TO_IMAGE'],
    aspectRatios: ALL_RATIOS,
    maxVariations: 4,
    creditWeight: 1,
    qualityScore: 0.2,
    reliabilityScore: 0.99,
    medianLatencyMs: 1500,
    isMock: true,
    verified: true,
    requiresEnv: null,
  },
  {
    key: 'mock-creative-director-v1',
    provider: 'mock',
    displayName: 'Mock Creative Director',
    description: 'Development mock. Builds structured directions from the brief with templates, not an LLM.',
    operations: ['BRIEF_INTERPRETATION'],
    aspectRatios: [],
    maxVariations: 1,
    creditWeight: 0,
    qualityScore: 0.2,
    reliabilityScore: 0.99,
    medianLatencyMs: 1000,
    isMock: true,
    verified: true,
    requiresEnv: null,
  },
  {
    key: 'mock-edit-agent-v1',
    provider: 'mock',
    displayName: 'Mock edit agent',
    description: 'Development mock. Proposes inspectable timeline edit commands from a natural-language instruction.',
    operations: ['TIMELINE_EDIT'],
    aspectRatios: [],
    maxVariations: 1,
    creditWeight: 0,
    qualityScore: 0.2,
    reliabilityScore: 0.99,
    medianLatencyMs: 800,
    isMock: true,
    verified: true,
    requiresEnv: null,
  },
  {
    key: 'openai-image',
    provider: 'openai',
    displayName: 'OpenAI image model (unverified)',
    description: 'Real provider adapter. Not yet verified against the live API; requires OPENAI_API_KEY and ALLOW_UNVERIFIED_MODELS.',
    operations: ['TEXT_TO_IMAGE'],
    aspectRatios: ['1:1'],
    maxVariations: 4,
    creditWeight: 4,
    qualityScore: 0.8,
    reliabilityScore: 0.9,
    medianLatencyMs: 20000,
    isMock: false,
    verified: false,
    requiresEnv: 'OPENAI_API_KEY',
  },
  {
    key: 'openai-creative-director',
    provider: 'openai',
    displayName: 'OpenAI Creative Director (unverified)',
    description: 'Real LLM adapter for brief interpretation. Not yet verified against the live API.',
    operations: ['BRIEF_INTERPRETATION'],
    aspectRatios: [],
    maxVariations: 1,
    creditWeight: 0,
    qualityScore: 0.8,
    reliabilityScore: 0.9,
    medianLatencyMs: 8000,
    isMock: false,
    verified: false,
    requiresEnv: 'OPENAI_API_KEY',
  },
];
