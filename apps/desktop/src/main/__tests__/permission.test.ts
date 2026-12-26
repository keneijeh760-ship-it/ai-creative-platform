import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hardenSessions as harden } from '../session-permissions';

const TRUSTED_URL = 'app://acp/index.html';
const TRUSTED_ORIGIN = 'app://acp';
const UNTRUSTED_URL = 'https://evil.com/';
const UNTRUSTED_ORIGIN = 'https://evil.com';
const hardenSessions = (session: Electron.Session) => harden(session, { rendererOrigin: TRUSTED_ORIGIN, rendererDevUrl: null, csp: '' });

function makeMockSession() {
  let requestHandler: ((wc: unknown, permission: string, cb: (g: boolean) => void, details: unknown) => void) | null = null;
  let checkHandler: ((wc: unknown, permission: string, origin: string, details: unknown) => boolean) | null = null;

  const session = {
    setPermissionRequestHandler: (handler: (wc: unknown, permission: string, cb: (g: boolean) => void, details: unknown) => void) => {
      requestHandler = handler;
    },
    setPermissionCheckHandler: (handler: (wc: unknown, permission: string, origin: string, details: unknown) => boolean) => {
      checkHandler = handler;
    },
    webRequest: { onHeadersReceived: () => {} },
  } as unknown as Electron.Session;

  const triggerRequest = (permission: string, details: unknown): boolean => {
    let result = false;
    requestHandler!.call(null, null, permission, (g: boolean) => { result = g; }, details);
    return result;
  };

  const triggerCheck = (permission: string, origin: string, details: unknown): boolean => {
    return checkHandler!.call(null, null, permission, origin, details);
  };

  return { session, triggerRequest, triggerCheck };
}

describe('hardenSessions permission handler', () => {
  it('allows microphone (audio) media permission for trusted renderer origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('media', { mediaTypes: ['audio'], requestingUrl: TRUSTED_URL, isMainFrame: true }), true);
  });

  it('denies microphone (audio) media permission for untrusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('media', { mediaTypes: ['audio'], requestingUrl: UNTRUSTED_URL, isMainFrame: true }), false);
  });

  it('denies camera (video) media permission even for trusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('media', { mediaTypes: ['video'], requestingUrl: TRUSTED_URL, isMainFrame: true }), false);
  });

  it('denies combined audio+video media permission for trusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('media', { mediaTypes: ['audio', 'video'], requestingUrl: TRUSTED_URL, isMainFrame: true }), false);
  });

  it('denies geolocation permission for trusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('geolocation', { requestingUrl: TRUSTED_URL, isMainFrame: true }), false);
  });

  it('denies notifications permission for trusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerRequest('notifications', { requestingUrl: TRUSTED_URL, isMainFrame: true }), false);
  });

  it('denies all other permissions for trusted origin', () => {
    const { session, triggerRequest } = makeMockSession();
    hardenSessions(session);
    for (const permission of ['camera', 'microphone', 'midiSysex', 'pointerLock', 'fullscreen', 'openExternal', 'captureScreen', 'clipboard-read', 'persistent-storage']) {
      assert.equal(triggerRequest(permission, { requestingUrl: TRUSTED_URL, isMainFrame: true }), false);
    }
  });

  it('permission check handler allows audio from trusted origin', () => {
    const { session, triggerCheck } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerCheck('media', TRUSTED_ORIGIN, { mediaType: 'audio' }), true);
    assert.equal(triggerCheck('media', `${TRUSTED_ORIGIN}/`, { mediaType: 'audio' }), true);
  });

  it('permission check handler denies audio from untrusted origin', () => {
    const { session, triggerCheck } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerCheck('media', UNTRUSTED_ORIGIN, { mediaType: 'audio' }), false);
  });

  it('permission check handler denies video from trusted origin', () => {
    const { session, triggerCheck } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerCheck('media', TRUSTED_ORIGIN, { mediaType: 'video' }), false);
  });

  it('permission check handler denies non-media permissions', () => {
    const { session, triggerCheck } = makeMockSession();
    hardenSessions(session);
    assert.equal(triggerCheck('geolocation', TRUSTED_ORIGIN, { mediaType: 'unknown' }), false);
    assert.equal(triggerCheck('notifications', TRUSTED_ORIGIN, { mediaType: 'unknown' }), false);
  });
});
