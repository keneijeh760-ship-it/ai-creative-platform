import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { describeDirector } from '../editor/AssistantPanel';
import { LicenceSettings, planText } from './LicenceDialog';
import type { LicenceApi, LicenceView } from './types';

const view = (over: Partial<LicenceView> = {}): LicenceView => ({
  offered: true, keyEnding: '6789', onlyUntilClosed: false, aiWanted: true, state: 'active', aiReady: true, problem: null, paidUntil: Date.UTC(2027, 0, 25, 12), renews: true, canManage: true,
  usage: { month: { usedUsd: 0.25, limitUsd: 1, resetsAt: Date.UTC(2027, 0, 25, 12) }, day: { usedUsd: 0, limitUsd: 0.25 } }, checkedAt: 0, ...over,
});
const render = (value: LicenceView) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(LicenceSettings, { api: {} as LicenceApi, view: value })));

describe('AI and licence', () => {
  it('shows the plan, what is used and what is sent', () => {
    const html = render(view());
    expect(html).toContain('$0.25 of $1.00');
    expect(html).toContain('through our server to the AI provider');
    expect(html).toContain('Change card or cancel');
    expect(html).toContain('ending in 6789');
  });

  it('says that an ended plan locks nothing, and offers to renew', () => {
    const html = render(view({ state: 'ended', aiReady: false, problem: 'Your plan has ended, so AI is not available.', usage: null }));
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

  it('names built-in rules as rules in the assistant when AI is used up', () => {
    const status = { mode: 'vision' as const, modelKey: 'openai/gpt-6-luna', credentialsConfigured: true, fallbackToMock: true };
    expect(describeDirector({ ...status, problem: 'Your AI allowance for today is used up.' })).toEqual({
      label: 'Built-in rules', model: false, detail: 'Your AI allowance for today is used up. Built-in rules, which are not AI, answer simple requests.',
    });
    expect(describeDirector(status).model).toBe(true);
  });
});
