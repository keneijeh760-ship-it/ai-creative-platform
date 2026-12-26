export interface SessionPolicy {
  rendererOrigin: string;
  rendererDevUrl: string | null;
  csp: string;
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

/** Denies every web permission except the microphone, and only for our own renderer. */
export function hardenSessions(
  ses: Electron.Session,
  { rendererOrigin, rendererDevUrl, csp }: SessionPolicy,
): void {
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (
      permission === 'media' &&
      'mediaTypes' in details &&
      details.mediaTypes!.includes('audio') &&
      !details.mediaTypes!.includes('video') &&
      hasOrigin(details.requestingUrl, rendererOrigin)
    ) {
      callback(true);
      return;
    }
    callback(false);
  });

  // Chromium reports this origin with a trailing slash, so it cannot be compared as plain text.
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    if (
      permission === 'media' &&
      details.mediaType === 'audio' &&
      hasOrigin(requestingOrigin, rendererOrigin)
    ) {
      return true;
    }
    return false;
  });

  if (rendererDevUrl) {
    ses.webRequest.onHeadersReceived({ urls: [`${rendererDevUrl}/*`] }, (details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
    });
  }
}
