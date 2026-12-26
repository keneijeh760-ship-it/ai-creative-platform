import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentTurn } from './AgentTurn';
import { decisionText } from './agentText';
import type { AgentApprovalView, AgentTaskView } from './types';

const task = (over: Partial<AgentTaskView> = {}): AgentTaskView => ({
  id: 't', projectId: 'p', instruction: 'Tidy up', status: 'finished', error: null, canResume: false, plan: [], steps: [],
  report: { summary: 'All done', leftUndone: [], checks: [{ label: 'a.txt', ok: false, note: 'The file is not there.' }, { label: 'b.txt', ok: true, note: 'It is there.' }] },
  scripted: false, folders: [], createdAt: '', ...over,
});
const remove: AgentApprovalView = { id: 'a', taskId: 't', kind: 'delete', title: 'Move Scripts/a.txt to the recycle bin', details: ['5 bytes'], preview: null, allowed: ['once', 'deny'], folderName: 'Scripts', readFiles: ['Scripts/evil.txt'] };
const render = (value: AgentTaskView, approvals: AgentApprovalView[] = []) => renderToStaticMarkup(createElement(AgentTurn, { task: value, approvals, run: async () => true }));

describe('a job in the conversation', () => {
  it('says what it is doing now in one line', () => {
    const steps = [
      { id: '1', label: 'Read the timeline', status: 'done' as const, note: null, at: '' },
      { id: '2', label: 'Remove the silences', status: 'running' as const, note: null, at: '' },
    ];
    const html = render(task({ status: 'running', report: null, steps }));
    expect(html.match(/Remove the silences/g)).toHaveLength(1);
    expect(html).toContain('Read the timeline');
  });

  it('shows only the answers the main process allows, with the exact action', () => {
    const html = render(task({ status: 'waiting', report: null }), [remove]);
    expect(html).toContain('Move Scripts/a.txt to the recycle bin?');
    expect(html).toContain('Move to recycle bin</button>');
    expect(html).not.toContain('Always allow');
    expect(html).toContain('The AI has read Scripts/evil.txt');
    expect(decisionText('folder', { folderName: 'Scripts' })).toBe('Always allow in Scripts');
  });

  it('puts a failed check in the open, and says who made the checks', () => {
    const steps = [{ id: '1', label: 'Create b.txt', status: 'done' as const, note: null, at: '' }];
    const html = render(task({ steps }));
    expect(html.indexOf('The file is not there.')).toBeLessThan(html.indexOf('<details'));
    expect(html).toContain('Checked by the app, not by the AI');
  });

  it('escapes what comes from files and models', () => {
    expect(render(task({ instruction: '<img src=x onerror=alert(1)>' }))).not.toContain('<img');
  });
});

describe('agent styles', () => {
  it('only use tokens that exist', () => {
    const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
    const tokens = new Set([...read('../styles.css').matchAll(/--([\w-]+):/g)].map((match) => match[1]));
    expect([...read('./agent.css').matchAll(/var\(--([\w-]+)/g)].map((match) => match[1]).filter((name) => !tokens.has(name))).toEqual([]);
  });
});
