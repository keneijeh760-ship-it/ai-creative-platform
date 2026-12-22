import { LoginRequest, RegisterRequest } from '@acp/contracts';
import { type FormEvent, useState } from 'react';
import { describeError } from '../errors';
import { useApi, useSession } from '../session';
import { Button, Field, Notice, TextInput } from '../components/primitives';

type Mode = 'signIn' | 'register';

export function AuthScreen({ notice, onBack }: { notice: string | null; onBack?: () => void }) {
  const api = useApi();
  const { signIn, platform } = useSession();
  const [mode, setMode] = useState<Mode>('signIn');
  const [form, setForm] = useState({ email: '', password: '', displayName: '' });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = mode === 'register' ? RegisterRequest.safeParse(form) : LoginRequest.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const tokens = mode === 'register' ? await api.register(parsed.data as RegisterRequest) : await api.login(parsed.data);
      await signIn(tokens);
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={(e) => void submit(e)} noValidate>
        <div className="brand brand-large">
          <span className="brand-mark" aria-hidden="true" />
          <span>Creative Studio</span>
        </div>
        {onBack ? (
          <Button variant="ghost" onClick={onBack}>
            Back to local projects
          </Button>
        ) : null}
        <h1>{mode === 'signIn' ? 'Sign in' : 'Create your account'}</h1>
        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {mode === 'register' ? (
          <Field label="Your name" error={fieldErrors.displayName}>
            {(id) => <TextInput id={id} name="displayName" autoComplete="name" value={form.displayName} onChange={set('displayName')} />}
          </Field>
        ) : null}
        <Field label="Email" error={fieldErrors.email}>
          {(id) => <TextInput id={id} name="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Password" error={fieldErrors.password} hint={mode === 'register' ? 'At least 10 characters.' : undefined}>
          {(id) => (
            <TextInput
              id={id}
              name="password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={form.password}
              onChange={set('password')}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          {mode === 'signIn' ? 'Sign in' : 'Create account'}
        </Button>
        <p className="auth-switch">
          {mode === 'signIn' ? 'New here?' : 'Already have an account?'}{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode(mode === 'signIn' ? 'register' : 'signIn');
              setError(null);
              setFieldErrors({});
            }}
          >
            {mode === 'signIn' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
        {!platform.persistsSession ? (
          <p className="field-hint">Secure storage is unavailable on this device, so you will need to sign in each time the app starts.</p>
        ) : null}
      </form>
    </main>
  );
}
