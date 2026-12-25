import { z } from 'zod';
import { AspectRatio } from './enums';

const shortText = (max: number) => z.string().trim().max(max);
const listOf = (maxItems: number, maxLen: number) => z.array(z.string().trim().min(1).max(maxLen)).max(maxItems);

export const BriefContent = z.object({
  text: z.string().trim().min(1, 'Describe what you want to create').max(8000),
  audience: shortText(500).nullable().default(null),
  tone: shortText(200).nullable().default(null),
  format: shortText(200).nullable().default(null),
  aspectRatio: AspectRatio.nullable().default(null),
  mustInclude: listOf(20, 200).default([]),
  avoid: listOf(20, 200).default([]),
});
export type BriefContent = z.infer<typeof BriefContent>;

/** Structured interpretation produced by the Creative Director. Stored as provisional until a direction is approved. */
export const BriefInterpretation = z.object({
  summary: z.string().min(1).max(2000),
  objective: z.string().min(1).max(1000),
  audience: z.string().max(500),
  tone: listOf(10, 100),
  keyElements: listOf(20, 200),
  constraints: listOf(20, 300),
  openQuestions: listOf(10, 300),
});
export type BriefInterpretation = z.infer<typeof BriefInterpretation>;

export const DirectionContent = z.object({
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(1500),
  visualStyle: z.string().trim().max(500),
  mood: z.string().trim().max(300),
  palette: listOf(8, 40),
  composition: z.string().trim().max(500),
  promptSeed: z.string().trim().min(1).max(4000),
});
export type DirectionContent = z.infer<typeof DirectionContent>;

export const DirectionProposal = DirectionContent.extend({
  rationaleSummary: z.string().trim().max(1000),
});
export type DirectionProposal = z.infer<typeof DirectionProposal>;
