import { canEncodeVideo } from 'mediabunny';

export interface Capabilities {
  /** Why the editor cannot open at all, in words for the person using it. */
  blocked: string | null;
  /** Why this browser can edit but not export. */
  noExport: string | null;
}

export async function checkCapabilities(): Promise<Capabilities> {
  if (!window.isSecureContext) return { blocked: 'The editor needs a secure page. Open it with an address that starts with https.', noExport: null };
  if (typeof indexedDB === 'undefined' || !navigator.storage?.getDirectory || !navigator.locks)
    return { blocked: 'This browser cannot store projects. Use an up to date version of Edge, Chrome, Firefox or Safari.', noExport: null };
  try {
    await navigator.storage.getDirectory();
  } catch {
    return {
      blocked: 'The browser is not letting this page store files. Private windows and blocked site data both cause this. Open the editor in a normal window, or allow site data for this address.',
      noExport: null,
    };
  }
  if (typeof VideoDecoder === 'undefined' || typeof AudioDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined')
    return { blocked: 'This browser is missing the video tools the editor needs. Use an up to date version of Edge or Chrome on a computer.', noExport: null };
  const canExport =
    typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc', { width: 1920, height: 1080, bitrate: 8_000_000, frameRate: 30 }).catch(() => false));
  return {
    blocked: null,
    noExport: canExport ? null : 'You can edit here, but this browser cannot create MP4 files. To export, use the latest Edge or Chrome on a computer.',
  };
}
