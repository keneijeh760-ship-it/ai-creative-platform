import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { Spinner } from './components/primitives';
import { VerifyEmailBanner } from './components/VerifyEmailBanner';
import type { PlatformAdapter } from './platform';
import { AuthScreen } from './screens/AuthScreen';
import { LocalEditorScreen } from './screens/LocalEditorScreen';
import { LocalProjectsScreen, localProjectsAvailable } from './screens/LocalProjectsScreen';
import { ProjectScreen } from './screens/project/ProjectScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SessionProvider, useSession } from './session';
import { isApiError } from './api/client';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        refetchOnWindowFocus: true,
        retry: (count, err) => count < 2 && (isApiError(err, 'NETWORK_ERROR') || (isApiError(err) && err.status >= 500)),
      },
    },
  });
}

export function App({ platform }: { platform: PlatformAdapter }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider platform={platform}>
        <Root />
      </SessionProvider>
    </QueryClientProvider>
  );
}

type Route =
  | { name: 'projects' }
  | { name: 'project'; projectId: string }
  | { name: 'localProjects' }
  | { name: 'localProject'; projectId: string };

function Root() {
  const { state, platform } = useSession();
  const [route, setRoute] = useState<Route>({ name: 'projects' });
  const [signedOutView, setSignedOutView] = useState<'home' | 'auth' | { projectId: string }>('home');

  useEffect(() => {
    if (state.status === 'signedOut') setSignedOutView('home');
  }, [state.status]);

  if (state.status === 'restoring') {
    return (
      <div className="splash">
        <Spinner label="Starting" />
      </div>
    );
  }
  if (state.status === 'signedOut') {
    if (!localProjectsAvailable(platform)) return <AuthScreen notice={state.notice} />;
    if (signedOutView === 'auth') {
      return <AuthScreen notice={state.notice} onBack={() => setSignedOutView('home')} />;
    }
    if (signedOutView !== 'home') {
      return <LocalEditorScreen projectId={signedOutView.projectId} onClose={() => setSignedOutView('home')} />;
    }
    return (
      <LocalProjectsScreen
        notice={state.notice}
        onSignIn={platform.apiBaseUrl ? () => setSignedOutView('auth') : undefined}
        onOpen={(projectId) => setSignedOutView({ projectId })}
      />
    );
  }

  const home = () => setRoute({ name: 'projects' });
  if (route.name === 'localProjects' || route.name === 'localProject') {
    if (route.name === 'localProject') {
      return <LocalEditorScreen projectId={route.projectId} onClose={() => setRoute({ name: 'localProjects' })} />;
    }
    return (
      <LocalProjectsScreen
        notice={null}
        onBack={home}
        onOpen={(projectId) => setRoute({ name: 'localProject', projectId })}
      />
    );
  }
  return (
    <div className={`app${route.name === 'project' ? ' app-nle' : ''}`}>
      {route.name === 'projects' ? <AppHeader onHome={home} /> : null}
      <div className="app-banners">
        <VerifyEmailBanner />
      </div>
      {route.name === 'projects' ? (
        <ProjectsScreen
          onOpen={(projectId) => setRoute({ name: 'project', projectId })}
          onOpenLocalProjects={localProjectsAvailable(platform) ? () => setRoute({ name: 'localProjects' }) : undefined}
        />
      ) : (
        <ProjectScreen key={route.projectId} projectId={route.projectId} onClose={home} />
      )}
    </div>
  );
}
