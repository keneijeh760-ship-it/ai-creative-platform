import type { WorkspaceMode } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { describeError } from '../errors';
import { queryKeys } from '../queryKeys';
import { useApi, useMe, useSession } from '../session';
import { Button } from './primitives';

const MODES: { value: WorkspaceMode; label: string; description: string }[] = [
  { value: 'SIMPLE', label: 'Simple', description: 'Describe it, approve a direction, get images.' },
  { value: 'GUIDED', label: 'Guided', description: 'Step-by-step brief, directions and review with explanations.' },
  { value: 'ADVANCED', label: 'Advanced', description: 'Full control: models, negative prompts, history and technical details.' },
];

export function WorkspaceModeSwitch() {
  const { setMe } = useSession();
  const api = useApi();
  const me = useMe();
  const [modeError, setModeError] = useState<string | null>(null);

  const setMode = async (workspaceMode: WorkspaceMode) => {
    setModeError(null);
    try {
      setMe(await api.updatePreferences({ workspaceMode }));
    } catch (err) {
      setModeError(describeError(err));
    }
  };

  return (
    <>
      <div className="mode-switch" role="radiogroup" aria-label="Workspace mode">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={me.workspaceMode === m.value}
            title={m.description}
            className={me.workspaceMode === m.value ? 'active' : ''}
            onClick={() => void setMode(m.value)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {modeError ? <span className="header-error">{modeError}</span> : null}
    </>
  );
}

export function AppHeader({ onHome, title }: { onHome: () => void; title?: string }) {
  const { signOut } = useSession();
  const api = useApi();
  const me = useMe();
  const accounts = useQuery({ queryKey: queryKeys.billing, queryFn: api.billingAccounts, refetchInterval: 15_000 });
  const personal = accounts.data?.find((a) => a.owner.type === 'USER');

  return (
    <header className="app-header">
      <button type="button" className="brand" onClick={onHome} aria-label="All projects">
        <span className="brand-mark" aria-hidden="true" />
        <span>Creative Studio</span>
      </button>
      {title ? <span className="header-title">{title}</span> : null}
      <div className="header-spacer" />
      <WorkspaceModeSwitch />
      {personal ? (
        <span className="credits" title={`${personal.reservedCredits} credits reserved for running jobs`}>
          <strong>{personal.availableCredits}</strong> credits
        </span>
      ) : null}
      <span className="user-name" title={me.email}>
        {me.displayName}
      </span>
      <Button variant="ghost" onClick={() => void signOut()}>
        Sign out
      </Button>
    </header>
  );
}
