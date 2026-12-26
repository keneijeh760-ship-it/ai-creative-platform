import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PlatformAdapter } from '../platform';
import { SessionProvider } from '../session';
import { AgentPanel } from './AgentPanel';
import { decisionText, money, sendingText } from './agentText';
import type { AgentOverview, AgentTaskView } from './types';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const overview = (over: Partial<AgentOverview> = {}): AgentOverview => ({
  setup: { ready: true, problem: null, scripted: false, provider: 'Vercel AI Gateway', vendors: ['OpenAI', 'Anthropic'], model: 'openai/gpt-6-luna', pricesCheckedOn: '2026-12-25', pricesAreOld: false },
  budget: { todayUsd: 0.012, dailyCapUsd: 0.5, totalUsd: 1.2, totalCapUsd: 15, taskCapUsd: 0.1 },
  folders: [{ id: 'f', name: 'Scripts', access: 'read', rules: ['send_content'] }],
  approvals: [],
  tasks: [],
  changes: {},
  ...over,
});
const task = (over: Partial<AgentTaskView> = {}): AgentTaskView => ({
  id: 't', projectId: PROJECT, instruction: 'Tidy up', status: 'finished', error: null, canResume: false, plan: [], steps: [], notices: [],
  report: { summary: 'All done', leftUndone: [], checks: [{ label: 'a.txt', ok: false, note: 'The file is not there.' }] },
  costUsd: 0.002, capUsd: 0.1, models: ['openai/gpt-6-luna'], scripted: false, folders: [], createdAt: '', ...over,
});
const render = (value: AgentOverview | null, error: string | null = null) =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(SessionProvider, {
        platform: { kind: 'desktop', apiBaseUrl: '', appVersion: '' } as PlatformAdapter,
        children: createElement(AgentPanel, { projectId: PROJECT, onClose: () => undefined, agents: { api: null, overview: value, error, clearError: () => undefined, run: async () => true } }),
      }),
    ),
  );

describe('agent panel', () => {
  it('says who receives what, before a task starts', () => {
    expect(sendingText(overview().setup)).toContain('go to OpenAI or Anthropic through Vercel AI Gateway');
    expect(render(overview())).toContain('sent only after you allow it');
  });

  it('offers no way to start when AI is not set up, and says why', () => {
    const html = render(overview({ setup: { ...overview().setup, ready: false, problem: 'AI is not set up on this computer.' } }));
    expect(html).toContain('AI is not set up on this computer.');
    expect(html).not.toContain('Start task');
  });

  it('names the test model everywhere its output is shown', () => {
    const html = render(overview({ setup: { ...overview().setup, scripted: true }, tasks: [task({ scripted: true })] }));
    expect(html).toContain('Test model, not AI');
    expect(html).toContain('the scripted test model, not AI');
    expect(html).toContain('nothing is charged');
    expect(html).not.toContain('go to OpenAI');
  });

  it('shows only the answers the main process allows, with the exact action', () => {
    const html = render(overview({ approvals: [{ id: 'a', taskId: 't', kind: 'delete', title: 'Move Scripts/a.txt to the recycle bin', details: ['5 bytes'], preview: null, allowed: ['once', 'deny'], folderName: 'Scripts', readFiles: ['Scripts/evil.txt'] }] }));
    expect(html).toContain('Move Scripts/a.txt to the recycle bin?');
    expect(html).toContain('Move to recycle bin</button>');
    expect(html).not.toContain('Always allow');
    expect(html).toContain('This task has read Scripts/evil.txt');
    expect(decisionText('folder', { folderName: 'Scripts' })).toBe('Always allow in Scripts');
  });

  it('keeps the checks of the app apart from the words of the model', () => {
    const html = render(overview({ tasks: [task()] }));
    expect(html).toContain('Written by openai/gpt-6-luna. The checks below were made by the app.');
    expect(html).toContain('aria-label="Failed"');
  });

  it('never rounds a cost down to nothing', () => {
    expect([0, 0.00001, 0.00215, 0.0456, 1.234].map(money)).toEqual(['$0', 'under $0.0001', '$0.0022', '$0.046', '$1.23']);
  });

  it('escapes what comes from files and models', () => {
    expect(render(overview({ tasks: [task({ instruction: '<img src=x onerror=alert(1)>' })] }))).not.toContain('<img');
  });
});

describe('agent styles', () => {
  it('only use tokens that exist', () => {
    const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
    const tokens = new Set([...read('../styles.css').matchAll(/--([\w-]+):/g)].map((match) => match[1]));
    expect([...read('./agent.css').matchAll(/var\(--([\w-]+)/g)].map((match) => match[1]).filter((name) => !tokens.has(name))).toEqual([]);
  });
});
