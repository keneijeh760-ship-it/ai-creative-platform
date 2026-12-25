import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

export type WorkspaceId = 'media' | 'cut' | 'edit' | 'fusion' | 'color' | 'fairlight' | 'deliver' | 'project' | 'ai-studio';

export interface WorkspaceDefinition {
  id: WorkspaceId;
  label: string;
  icon: string;
  enabled: boolean;
}

export const WORKSPACE_DEFINITIONS: WorkspaceDefinition[] = [
  { id: 'media', label: 'Media', icon: 'film', enabled: true },
  { id: 'cut', label: 'Cut', icon: 'scissors', enabled: false },
  { id: 'edit', label: 'Edit', icon: 'edit', enabled: true },
  { id: 'fusion', label: 'Fusion', icon: 'layers', enabled: false },
  { id: 'color', label: 'Color', icon: 'palette', enabled: false },
  { id: 'fairlight', label: 'Fairlight', icon: 'audio', enabled: false },
  { id: 'deliver', label: 'Deliver', icon: 'export', enabled: true },
  { id: 'project', label: 'Project', icon: 'folder', enabled: true },
  { id: 'ai-studio', label: 'AI Studio', icon: 'sparkles', enabled: false },
];

export interface WorkspaceState {
  activeWorkspace: WorkspaceId;
  previousWorkspace: WorkspaceId | null;
}

export interface WorkspaceContextValue {
  state: WorkspaceState;
  setActiveWorkspace: (id: WorkspaceId) => void;
  isEnabled: (id: WorkspaceId) => boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children, initialWorkspace = 'edit' }: { children: ReactNode; initialWorkspace?: WorkspaceId }) {
  const [state, setState] = useState<WorkspaceState>({
    activeWorkspace: initialWorkspace,
    previousWorkspace: null,
  });

  const setActiveWorkspace = useCallback((id: WorkspaceId) => {
    const def = WORKSPACE_DEFINITIONS.find((w) => w.id === id);
    if (!def || !def.enabled) return;
    setState((prev) => ({
      activeWorkspace: id,
      previousWorkspace: prev.activeWorkspace,
    }));
  }, []);

  const isEnabled = useCallback((id: WorkspaceId) => {
    return WORKSPACE_DEFINITIONS.find((w) => w.id === id)?.enabled ?? false;
  }, []);

  return (
    <WorkspaceContext.Provider value={{ state, setActiveWorkspace, isEnabled }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}

export function WorkspaceBar() {
  const { state, setActiveWorkspace, isEnabled } = useWorkspace();
  return (
    <nav className="workspace-bar" role="tablist" aria-label="Workspaces">
      {WORKSPACE_DEFINITIONS.map((ws) => (
        <button
          key={ws.id}
          role="tab"
          aria-selected={state.activeWorkspace === ws.id}
          disabled={!ws.enabled}
          onClick={() => setActiveWorkspace(ws.id)}
          className={`workspace-tab ${state.activeWorkspace === ws.id ? 'active' : ''} ${!ws.enabled ? 'disabled' : ''}`}
        >
          <span className="workspace-icon">{ws.icon}</span>
          <span className="workspace-label">{ws.label}</span>
        </button>
      ))}
    </nav>
  );
}
