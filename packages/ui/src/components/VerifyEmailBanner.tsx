import { useState } from 'react';
import { describeError } from '../errors';
import { useApi, useMe, useSession } from '../session';
import { Button, Notice } from './primitives';

export function VerifyEmailBanner() {
  const api = useApi();
  const me = useMe();
  const { setMe } = useSession();
  const [state, setState] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  if (me.emailVerified) return null;

  const resend = async () => {
    setState({ busy: true, message: null });
    try {
      const r = await api.resendVerification();
      if (r.alreadyVerified) setMe(await api.me());
      setState({ busy: false, message: r.sent ? 'Sent. Check your inbox.' : 'Could not send the email right now. Try again shortly.' });
    } catch (err) {
      setState({ busy: false, message: describeError(err) });
    }
  };

  const recheck = async () => setMe(await api.me());

  return (
    <Notice
      tone="warning"
      action={
        <>
          <Button variant="ghost" onClick={() => void recheck()}>
            I have verified
          </Button>
          <Button onClick={() => void resend()} busy={state.busy}>
            Resend link
          </Button>
        </>
      }
    >
      Verify <strong>{me.email}</strong> to run AI jobs. You can set up projects and briefs in the meantime.
      {state.message ? <span className="notice-detail"> {state.message}</span> : null}
    </Notice>
  );
}
