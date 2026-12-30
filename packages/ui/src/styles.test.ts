import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const tokens = read('./styles.css');
const editor = read('./editor.css');

function token(name: string): string {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();
  if (!value) throw new Error(`Missing token --${name}`);
  const alias = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
  return alias ? token(alias) : value;
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((hex) => {
    const [r, g, bl] = channels(hex).map((c) =>
      c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  }) as [number, number];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('design tokens', () => {
  it('keeps text readable on every surface it is used on (WCAG AA)', () => {
    for (const surface of ['s0', 's1', 's2']) {
      for (const text of ['text', 'text-muted', 'text-dim', 'accent', 'danger', 'warning']) {
        expect(contrast(token(text), token(surface)), `--${text} on --${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
    expect(contrast(token('text-muted'), token('s3'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('accent-ink'), token('accent'))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps clip names readable on each clip colour', () => {
    for (const track of ['track-video', 'track-audio', 'track-image']) {
      expect(contrast('#f1f4f7', token(track)), track).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('uses neutral surfaces with no colour cast', () => {
    for (const surface of ['s0', 's1', 's2', 's3', 'hover']) {
      const rgb = channels(token(surface));
      expect(Math.max(...rgb) - Math.min(...rgb), `--${surface}`).toBeLessThanOrEqual(4);
    }
  });
});

describe('stylesheets', () => {
  it('only refer to tokens that exist', () => {
    const css = tokens + editor;
    // Set from React as inline styles.
    const inline = [
      'fill',
      'from',
      'to',
      'ratio',
      'progress',
      'head',
      'media-w',
      'inspector-w',
      'assistant-w',
      'timeline-h',
      'box',
      'edge',
      'swatch',
    ];
    const defined = new Set([...css.matchAll(/--([\w-]+):/g)].map((match) => match[1]!).concat(inline));
    const missing = [...css.matchAll(/var\(--([\w-]+)/g)]
      .map((match) => match[1]!)
      .filter((name) => !defined.has(name));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('stops movement for people who ask for less of it', () => {
    const reduced = tokens.slice(tokens.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation-duration: 0.01ms !important');
    expect(reduced).toContain('transition-duration: 0.01ms !important');
  });

  it('never animates layout properties in the editor', () => {
    const animated = [...editor.matchAll(/transition:([^;]+);/g)].map((match) => match[1]!).join(' ');
    expect(animated).not.toMatch(/\b(all|width|height|top|left|margin|padding)\b/);
  });
});
