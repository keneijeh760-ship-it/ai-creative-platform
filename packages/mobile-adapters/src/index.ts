/**
 * Re-export mobile engine contracts so native app scaffolds depend on one package.
 * Implementations live in the iOS/Android repos; this package must stay free of FFmpeg.
 */
export {
  AvFoundationMediaEngine,
  Media3MediaEngine,
  type MediaEngine,
  type MediaEngineCapabilities,
  type NativePlatform,
} from '@acp/media-local';

/** Documented first vertical-slice steps shared by both platforms. */
export const MOBILE_VERTICAL_SLICE = [
  'register-local-only-asset',
  'build-portable-media-index',
  'run-bounded-director',
  'apply-timeline-commands',
  'render-via-platform-engine',
] as const;
