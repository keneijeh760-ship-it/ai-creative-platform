import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { Spinner } from './components/primitives';
import { VerifyEmailBanner } from './components/VerifyEmailBanner';
import type { PlatformAdapter } from './platform';
import { AuthScreen } from './screens/AuthScreen';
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

type Route = { name: 'projects' } | { name: 'project'; projectId: string };

function Root() {
  const { state } = useSession();
  const [route, setRoute] = useState<Route>({ name: 'projects' });

  if (state.status === 'restoring') {
    return (
      <div className="splash">
        <Spinner label="Starting" />
      </div>
    );
  }
  if (state.status === 'signedOut') return <AuthScreen notice={state.notice} />;

  const home = () => setRoute({ name: 'projects' });
  return (
    <div className={`app${route.name === 'project' ? ' app-nle' : ''}`}>
      {route.name === 'projects' ? <AppHeader onHome={home} /> : null}
      <div className="app-banners">
        <VerifyEmailBanner />
      </div>
      {route.name === 'projects' ? (
        <ProjectsScreen onOpen={(projectId) => setRoute({ name: 'project', projectId })} />
      ) : (
        <ProjectScreen key={route.projectId} projectId={route.projectId} onClose={home} />
      )}
    </div>
  );
}
