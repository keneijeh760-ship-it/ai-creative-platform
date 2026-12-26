import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { money } from '../agent/agentText';
import { Button, Field, Modal, Notice, Spinner, TextInput } from '../components/primitives';
import { describeError } from '../errors';
import type { LicenceApi, LicenceView } from './types';

export const LICENCE_QUERY = ['licence'];

const day = (time: number): string => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** One plain sentence about the plan. */
export function planText(view: LicenceView): string {
  const until = view.paidUntil === null ? '' : day(view.paidUntil);
  switch (view.state) {
    case 'none':
      return 'You have no licence key in this app.';
    case 'active':
      return view.renews ? `Your plan is active and renews around ${until}.` : `Your plan is active until ${until}. It does not renew by itself.`;
    case 'grace':
      return `The last payment ended on ${until}. AI goes on for a few days while Paystack tries again.`;
    case 'ended':
      return `Your plan ended${until ? ` on ${until}` : ''}.`;
    case 'off':
      return 'This licence key is not valid any more.';
    case 'unchecked':
      return 'Your plan could not be checked for some time, because the server was not reached.';
  }
}

export function LicenceDialog({ api, onClose }: { api: LicenceApi; onClose: () => void }) {
  const licence = useQuery({ queryKey: LICENCE_QUERY, queryFn: () => api.get(true), staleTime: 0 });
  return (
    <Modal title="AI and licence" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {licence.isPending ? <Spinner label="Checking your plan" /> : null}
      {licence.isError ? <Notice tone="error">{describeError(licence.error)}</Notice> : null}
      {licence.data ? <LicenceSettings api={api} view={licence.data} /> : null}
    </Modal>
  );
}

export function LicenceSettings({ api, view }: { api: LicenceApi; view: LicenceView }) {
  const queryClient = useQueryClient();
  const [key, setKey] = useState('');
  const change = useMutation({
    mutationFn: (work: () => Promise<LicenceView | void>) => work(),
    onSuccess: async (next) => {
      if (next) queryClient.setQueryData(LICENCE_QUERY, next);
      await queryClient.invalidateQueries({ queryKey: ['local-director-status'] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate(async () => {
      const next = await api.setKey(key);
      setKey('');
      return next;
    });
  };
  const { usage } = view;
  return (
    <>
      <p>Projects, editing and export work without a plan and without a connection. Only AI needs one.</p>
      {change.isError ? <Notice tone="error">{describeError(change.error)}</Notice> : null}
      {!view.offered ? <Notice tone="info">{view.problem}</Notice> : null}
      {view.offered ? <p>{planText(view)}</p> : null}
      {view.keyEnding ? (
        <>
          {view.problem ? <Notice tone="warning">{view.problem}</Notice> : null}
          {view.onlyUntilClosed ? <Notice tone="warning">Windows could not store the key safely, so the app forgets it when you close it.</Notice> : null}
          <label>
            <input type="checkbox" checked={view.aiWanted} disabled={change.isPending} onChange={(event) => change.mutate(() => api.setAiWanted(event.target.checked))} /> Use AI in this app
          </label>
          <p>
            {view.aiWanted
              ? 'Your requests, the timeline, names of clips and files, and small still frames go through our server to the AI provider. Our server keeps no copy of requests. It keeps each answer, locked with your key, for less than half an hour in case the connection drops.'
              : 'Nothing is sent to an AI provider. Built-in rules answer simple requests.'}
          </p>
          {usage ? (
            <p>
              AI used this month: {money(usage.month.usedUsd)} of {money(usage.month.limitUsd)}. Today: {money(usage.day.usedUsd)} of {money(usage.day.limitUsd)}. The month starts again on {day(usage.month.resetsAt)} if your plan is running.
            </p>
          ) : null}
          <p>Licence key ending in {view.keyEnding}</p>
          <div className="agent-actions">
            {view.canManage ? <Button onClick={() => change.mutate(() => api.open('manage'))}>Change card or cancel</Button> : null}
            {view.state === 'ended' ? <Button onClick={() => change.mutate(() => api.open('buy'))}>Renew</Button> : null}
            <Button variant="ghost" busy={change.isPending} onClick={() => change.mutate(() => api.removeKey())}>
              Remove key from this app
            </Button>
          </div>
        </>
      ) : null}
      {view.offered && (!view.keyEnding || view.state === 'off') ? (
        <form onSubmit={submit}>
          <Field label="Licence key">{(id) => <TextInput id={id} value={key} maxLength={60} autoComplete="off" spellCheck={false} placeholder="CS-" onChange={(event) => setKey(event.target.value)} />}</Field>
          <div className="agent-actions">
            <Button variant="primary" type="submit" busy={change.isPending} disabled={!key.trim()}>
              Add key
            </Button>
            <Button variant="ghost" onClick={() => change.mutate(() => api.open('buy'))}>
              See the plan
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}
