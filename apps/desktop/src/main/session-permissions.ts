export interface SessionPolicy {
  rendererOrigin: string;
  rendererDevUrl: string | null;
  csp: string;
  /** True for the moment after somebody chose a screen or window to record. */
  screenChosen?: () => boolean;
}

/** Compares protocol and host directly because `URL.origin` is "null" for the app:// scheme. */
export function hasOrigin(url: string, origin: string): boolean {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}` === origin;
  } catch {
    return false;
  }
}

/** Denies every web permission except camera, microphone and a screen that was just chosen, and only for our own page. */
export function hardenSessions(
  ses: Electron.Session,
  { rendererOrigin, rendererDevUrl, csp, screenChosen = () => false }: SessionPolicy,
): void {
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const own = details.isMainFrame && hasOrigin(details.requestingUrl, rendererOrigin);
    const devices = permission === 'media' && 'mediaTypes' in details && (details.mediaTypes?.length ?? 0) > 0;
    callback(own && (devices || (permission === 'display-capture' && screenChosen())));
  });

  // Chromium reports this origin with a trailing slash, so it cannot be compared as plain text.
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    if (!hasOrigin(requestingOrigin, rendererOrigin)) return false;
    if (permission === 'media') return details.mediaType === 'audio' || details.mediaType === 'video';
    return (permission as string) === 'display-capture' && screenChosen();
  });

  if (rendererDevUrl) {
    ses.webRequest.onHeadersReceived({ urls: [`${rendererDevUrl}/*`] }, (details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
    });
  }
}
