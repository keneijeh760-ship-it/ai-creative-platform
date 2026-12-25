import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const agentStart = css.indexOf('/* ===== Agent Panel ===== */');
const agentCss = agentStart === -1 ? '' : css.slice(agentStart);

describe('agent panel visual invariants', () => {
  it('provides button press feedback', () => {
    expect(css).toContain('.btn:active:not(:disabled)');
    expect(css).toMatch(/\.btn:active:not\(:disabled\)\s*\{[^}]*transform:\s*scale\(0\.97\)/);
  });

  it('uses a focus-visible ring on the composer input without removing focus replacement', () => {
    expect(css).toMatch(/\.agent-composer-input:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/);
    expect(css).toMatch(/\.agent-composer-input:focus:not\(:focus-visible\)\s*\{[^}]*outline:\s*none/);
  });

  it('gives the collapsed panel a hover and focus affordance', () => {
    expect(agentCss).toMatch(
      /\.agent-panel-collapsed:hover\s*\{[^}]*box-shadow:\s*inset -2px 0 0 var\(--accent\)/,
    );
    expect(agentCss).toMatch(
      /\.agent-panel-collapsed:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/,
    );
    expect(agentCss).toContain('.agent-panel-expanded');
  });

  it('styles the agent empty state distinctly', () => {
    expect(agentCss).toMatch(
      /\.agent-panel-messages \.empty-state\s*\{[^}]*border:\s*1px dashed var\(--border-strong\)/,
    );
    expect(agentCss).toContain('.agent-panel-messages:has(.empty-state)');
  });

  it('wraps and ellipsizes context chips instead of overflowing', () => {
    expect(agentCss).toMatch(/\.agent-context-chips\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(agentCss).toMatch(/\.agent-context-chip\s*\{[^}]*max-width:\s*100%/);
    expect(agentCss).toMatch(/\.agent-context-chip-value\s*\{[^}]*text-overflow:\s*ellipsis/);
  });

  it('gives the approval gate a strong hierarchy', () => {
    expect(agentCss).toMatch(/\.agent-approval-gate\s*\{[^}]*border-left:\s*3px solid var\(--accent\)/);
    expect(agentCss).toMatch(/\.agent-approval-badge\s*\{[^}]*background:\s*var\(--accent\)/);
  });

  it('honours reduced motion globally and for the streaming cursor', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation-duration: 0.01ms');
    expect(reduced).toContain('.agent-message-cursor');
    expect(reduced).toContain('animation: none');
  });

  it('keeps agent panel spacing on the 4px grid', () => {
    expect(agentCss).not.toContain('margin: 0 16px');
    expect(agentCss).not.toContain('padding-left: 18px');
    expect(agentCss).not.toContain('bottom: calc(100% + 6px)');
    expect(agentCss).toContain('margin: 0 14px');
    expect(agentCss).toContain('padding: 3px 8px');
  });

  it('styles the inline proposal block used by AgentPanel', () => {
    expect(agentCss).toContain('.agent-proposal');
    expect(agentCss).toContain('.agent-proposal-controls');
    expect(agentCss).toContain('.agent-tool-trace-list');
  });

  it('covers every required agent panel class', () => {
    const required = [
      'agent-panel',
      'agent-panel-collapsed',
      'agent-panel-expanded',
      'agent-panel-header',
      'agent-panel-title',
      'agent-panel-header-actions',
      'agent-panel-context',
      'agent-panel-context-label',
      'agent-context-chips',
      'agent-context-chip',
      'agent-context-chip-dot',
      'agent-context-chip-label',
      'agent-context-chip-value',
      'agent-panel-messages',
      'agent-message',
      'agent-message-avatar',
      'agent-message-content',
      'agent-message-text',
      'agent-message-cursor',
      'agent-message-time',
      'agent-panel-divider',
      'agent-composer',
      'agent-composer-input-wrap',
      'agent-composer-mic',
      'agent-composer-input',
      'agent-composer-error',
      'agent-composer-unsupported',
      'agent-approval-gate',
      'agent-approval-header',
      'agent-approval-title',
      'agent-approval-badge',
      'agent-approval-description',
      'agent-approval-steps',
      'agent-approval-step',
      'agent-approval-step-type',
      'agent-approval-step-desc',
      'agent-approval-step-target',
      'agent-approval-step-change',
      'agent-approval-countdown',
      'agent-approval-actions',
      'agent-panel-tool-activities',
      'agent-tool-activity',
      'agent-tool-activity-header',
      'agent-tool-activity-icon',
      'agent-tool-activity-title',
      'agent-tool-activity-status',
      'agent-tool-activity-expand',
      'agent-tool-activity-details',
      'agent-proposal',
      'agent-proposal-head',
      'agent-proposal-title',
      'agent-proposal-meta',
      'agent-proposal-rationale',
      'agent-proposal-actions-list',
      'agent-proposal-action',
      'agent-proposal-action-type',
      'agent-proposal-action-asset',
      'agent-proposal-action-clip',
      'agent-proposal-controls',
      'agent-tool-trace',
      'agent-tool-trace-list',
    ];
    for (const name of required) {
      expect(agentCss, `missing .${name}`).toContain(`.${name}`);
    }
  });
});
