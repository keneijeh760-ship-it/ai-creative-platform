import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { describeDirector } from '../editor/AssistantPanel';
import { LicenceSettings, planText } from './LicenceDialog';
import { LimitDialog, resetText } from './LimitDialog';
import type { LicenceApi, LicenceView } from './types';

const view = (over: Partial<LicenceView> = {}): LicenceView => ({
  offered: true, keyEnding: '6789', onlyUntilClosed: false, aiWanted: true, state: 'active', aiReady: true, problem: null, paidUntil: Date.UTC(2027, 0, 25, 12), renews: true, canManage: true,
  limit: null, credits: { price: '₦2,500', months: 1 }, checkedAt: 0, ...over,
});
const render = (value: LicenceView) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(LicenceSettings, { api: {} as LicenceApi, view: value })));

describe('AI and licence', () => {
  it('shows the plan and what is sent, and never an amount of money used', () => {
    const html = render(view());
    expect(html).not.toContain('$');
    expect(html).toContain('Buy more credits');
    expect(html).toContain('through our server to the AI provider');
    expect(html).toContain('Change card or cancel');
    expect(html).toContain('ending in 6789');
  });

  it('says that an ended plan locks nothing, and offers to renew', () => {
    const html = render(view({ state: 'ended', aiReady: false, problem: 'Your plan has ended, so AI is not available.'}));
    expect(html).toContain('Projects, editing and export work without a plan');
    expect(html).toContain('Your plan has ended');
    expect(html).toContain('Renew');
  });

  it('offers no key field in a build without an AI service', () => {
    const html = render(view({ offered: false, keyEnding: null, state: 'none', aiReady: false, problem: 'This version of the app has no AI service.' }));
    expect(html).toContain('no AI service');
    expect(html).not.toContain('Add key');
  });

  it('says when a plan stops by itself', () => {
    expect(planText(view({ renews: false }))).toContain('does not renew by itself');
  });

  it('names built-in rules as rules, and no model or price to the user', () => {
    const status = { mode: 'vision' as const, modelKey: 'openai/gpt-6-luna', credentialsConfigured: true, fallbackToMock: true };
    const off = describeDirector({ ...status, problem: 'You switched AI off.' });
    expect([off.ai, off.note]).toEqual([false, 'You switched AI off. Simple edits are done by built-in rules, which are not AI.']);
    const on = describeDirector(status);
    expect(on.ai).toBe(true);
    expect(on.note).not.toContain('gpt');
  });

  it('says when AI starts again, in days a person uses', () => {
    const now = new Date(2026, 11, 26, 22).getTime();
    expect(resetText({ resetsAt: new Date(2026, 11, 26, 23).getTime() }, now)).toMatch(/^today at /);
    expect(resetText({ resetsAt: new Date(2026, 11, 27, 1).getTime() }, now)).toMatch(/^tomorrow at /);
    expect(resetText({ resetsAt: new Date(2027, 0, 25, 1).getTime() }, now)).toMatch(/^on .*25/);
  });

  it('offers to wait or to buy when the AI is used up, and only to wait when buying would not help', () => {
    const dialog = (kind: 'month' | 'service', credits: LicenceView['credits']) =>
      renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(LimitDialog, { api: {} as LicenceApi, limit: { kind, resetsAt: Date.now() + 1e9 }, credits, onClose: () => undefined })));
    const month = dialog('month', { price: '₦2,500', months: 1 });
    expect(month).toContain('You have used your AI for this month');
    expect(month).toContain('₦2,500 gives you as much AI as one month of your plan');
    expect(month).toContain('Buy more credits');
    expect(dialog('service', null)).not.toContain('Buy');
  });
});
