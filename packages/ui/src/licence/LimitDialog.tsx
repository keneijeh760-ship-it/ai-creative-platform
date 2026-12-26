import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Modal, Notice, Spinner } from '../components/primitives';
import { describeError } from '../errors';
import { LICENCE_QUERY } from './LicenceDialog';
import type { LicenceApi, LicenceView } from './types';

type Limit = NonNullable<LicenceView['limit']>;

export const LIMIT_TITLE: Record<Limit['kind'], string> = {
  month: 'You have used your AI for this month',
  day: 'You have used your AI for today',
  service: 'AI is very busy right now',
};

/** In the user's own time, with the day only when it is not today. */
export function resetText({ resetsAt }: Pick<Limit, 'resetsAt'>, now = Date.now()): string {
  const at = new Date(resetsAt);
  const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(resetsAt).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  return `on ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
}

export function packText({ price, months }: NonNullable<LicenceView['credits']>): string {
  const size = months === 1 ? 'one month' : months > 1 ? `${Number(months.toFixed(1))} months` : `${Math.round(months * 100)}% of a month`;
  return `${price} gives you as much AI as ${size} of your plan. Credits have no end date.`;
}

/** The one place that says the AI is used up: wait, or buy more. */
export function LimitDialog({ api, limit, credits, onClose }: { api: LicenceApi; limit: Limit; credits: LicenceView['credits']; onClose: () => void }) {
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const check = useQuery({ queryKey: ['licence-after-payment'], queryFn: () => api.get(true), enabled: paying, refetchInterval: 5_000, gcTime: 0 });
  const added = paying && check.data !== undefined && check.data.limit === null && check.data.aiReady;
  useEffect(() => {
    if (added) queryClient.setQueryData(LICENCE_QUERY, check.data);
  }, [added, check.data, queryClient]);
  const buy = async () => {
    setError(null);
    try {
      await api.open('credits');
      setPaying(true);
    } catch (failure) {
      setError(describeError(failure));
    }
  };
  if (added) {
    return (
      <Modal title="Your credits are added" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Go on</Button>}>
        <p>Send your request again.</p>
      </Modal>
    );
  }
  return (
    <Modal
      title={LIMIT_TITLE[limit.kind]}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {credits ? 'Wait' : 'Close'}
          </Button>
          {credits ? (
            <Button variant="primary" onClick={() => void buy()}>
              {paying ? 'Open the payment page again' : 'Buy more credits'}
            </Button>
          ) : null}
        </>
      }
    >
      <p>It starts again {resetText(limit)}. Everything else in the editor still works.</p>
      {credits ? <p>{packText(credits)}</p> : null}
      {paying ? (
        <p role="status">
          <Spinner label="Waiting for the payment" /> Finish the payment in your browser. This window notices it by itself.
        </p>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Modal>
  );
}
