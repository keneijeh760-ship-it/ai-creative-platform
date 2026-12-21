import { describe, expect, it } from 'vitest';
import { classifyAgentIntent, stripIntentPrefix } from './agentIntent';
import type { ProjectDetailView } from '@acp/contracts';

const base = {
  assets: [],
  brief: null,
  composition: null,
} as unknown as ProjectDetailView;

describe('classifyAgentIntent', () => {
  it('routes long descriptions without a brief to brief', () => {
    expect(classifyAgentIntent('A launch film for a solar charger aimed at students in Lagos', base)).toBe('brief');
  });

  it('honours slash commands', () => {
    expect(classifyAgentIntent('/edit add all clips in order', base)).toBe('edit');
    expect(classifyAgentIntent('/generate neon product still', base)).toBe('generate');
    expect(classifyAgentIntent('/directions', { ...base, brief: { text: 'x' } } as unknown as ProjectDetailView)).toBe('directions');
  });

  it('defaults to edit when media exists', () => {
    const withAssets = { ...base, assets: [{ id: 'a' }], brief: { text: 'saved' } } as unknown as ProjectDetailView;
    expect(classifyAgentIntent('put everything on the timeline', withAssets)).toBe('edit');
    expect(classifyAgentIntent('Tighten pacing and drop silence', base, 1)).toBe('edit');
  });
});

describe('stripIntentPrefix', () => {
  it('removes slash prefixes', () => {
    expect(stripIntentPrefix('/brief hello world')).toBe('hello world');
    expect(stripIntentPrefix('/edit: cut the intro')).toBe('cut the intro');
  });
});
