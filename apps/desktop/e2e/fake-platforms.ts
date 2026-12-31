import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * TikTok, YouTube and Instagram made up on this computer, for tests only. Every request comes as /<host>/<path>, and what
 * arrives is kept so that a test can look at it. The rules checked here are the ones in the documents of the platforms.
 */
export interface FakeCall {
  at: string;
  headers: IncomingMessage['headers'];
  body: string;
}
export async function startFakePlatforms(port = 0) {
  const calls: FakeCall[] = [];
  const files: Record<string, Buffer> = { tiktok: Buffer.alloc(0), youtube: Buffer.alloc(0), instagram: Buffer.alloc(0) };
  const state = {
    tiktok: { privacy: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'], stitchOff: true, longest: 600, fail: '' },
    /** Answers with 503 so many times. */
    failures: 0,
    /** Tokens that are good at the moment. */
    generation: 1,
    lasts: 86_400,
    accept: true,
  };
  const server = createServer((request, response) => {
    void (async () => {
      const parts: Buffer[] = [];
      for await (const chunk of request) parts.push(chunk as Buffer);
      const data = Buffer.concat(parts);
      const { headers } = request;
      const url = new URL(request.url!, origin);
      const at = `${request.method} ${url.pathname.slice(1)}`;
      const form = new URLSearchParams(data.length < 20_000 ? data.toString() : '');
      calls.push({ at, headers, body: data.length < 20_000 ? data.toString() : `${data.length} bytes` });
      const reply = (body: object | null, status = 200, more: Record<string, string> = {}) => response.writeHead(status, { 'content-type': 'application/json', ...more }).end(body && JSON.stringify(body));
      const upload = /upload/.test(at);
      if (upload && request.method === 'PUT' && state.failures > 0) {
        state.failures--;
        return reply({}, 503);
      }
      const tokens = (name: string) => ({ access_token: `${name}-access-${state.generation}`, refresh_token: `${name}-refresh-${state.generation}`, expires_in: state.lasts });
      const known = [headers.authorization ?? ''].some((given) => new RegExp(`^(Bearer|OAuth) \\w+-access-${state.generation}$`).test(given));

      if (at === 'POST open.tiktokapis.com/v2/oauth/token/' || at === 'POST oauth2.googleapis.com/token') {
        const name = at.includes('tiktok') ? 'tiktok' : 'youtube';
        if (form.get('grant_type') === 'refresh_token') {
          if (!state.accept || form.get('refresh_token') !== `${name}-refresh-${state.generation}`) return reply({ error: 'invalid_grant' }, 400);
          state.generation++;
          state.lasts = 86_400;
        }
        return reply(tokens(name));
      }
      if (/\/revoke\/?$/.test(at)) return reply({});
      if (at === 'POST graph.facebook.com/v27.0/oauth/access_token') return reply({ access_token: `instagram-access-${state.generation}`, expires_in: 5_184_000 });
      if (at === 'DELETE graph.facebook.com/v27.0/me/permissions') return reply({ success: true });

      // TikTok
      if (at.startsWith('PUT upload.tiktokapis.com/')) {
        const [, from, to, size] = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers['content-range'] ?? '')!.map(Number);
        if (from !== files.tiktok!.length || to! - from! + 1 !== data.length) return reply({}, 416);
        files.tiktok = Buffer.concat([files.tiktok!, data]);
        return reply(null, files.tiktok.length === size ? 201 : 206);
      }
      if (at.includes('open.tiktokapis.com')) {
        const ok = (body: object) => reply({ data: body, error: { code: 'ok', message: '' } });
        const no = (code: string) => reply({ data: {}, error: { code, message: 'x' } });
        if (!known) return no('access_token_invalid');
        if (at.endsWith('creator_info/query/'))
          return ok({ creator_username: 'test.maker', creator_nickname: 'Test Maker', privacy_level_options: state.tiktok.privacy, comment_disabled: false, duet_disabled: false, stitch_disabled: state.tiktok.stitchOff, max_video_post_duration_sec: state.tiktok.longest });
        if (at.endsWith('video/init/')) {
          files.tiktok = Buffer.alloc(0);
          return ok({ publish_id: 'v_pub_file~1', upload_url: 'https://upload.tiktokapis.com/video/?upload_id=1&upload_token=x' });
        }
        if (at.endsWith('status/fetch/')) {
          if (state.tiktok.fail) return ok({ status: 'FAILED', fail_reason: state.tiktok.fail });
          // A number too long for JavaScript, as TikTok sends it.
          return response.writeHead(200).end('{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7012345678901234567]},"error":{"code":"ok"}}');
        }
      }

      // YouTube
      if (at.includes('googleapis.com/')) {
        if (!known) return reply({ error: { errors: [{ reason: 'authError' }] } }, 401);
        if (at.endsWith('youtube/v3/channels')) return reply({ items: [{ id: 'UC-test', snippet: { title: 'Test Channel' } }] });
        if (request.method === 'POST') {
          files.youtube = Buffer.alloc(0);
          return reply(null, 200, { location: 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=1' });
        }
        const [, from, , size] = /^bytes (\d+|\*)(?:-(\d+))?\/(\d+)$/.exec(headers['content-range'] ?? '')!.map(Number);
        if (Number.isFinite(from) && from === files.youtube!.length) files.youtube = Buffer.concat([files.youtube!, data]);
        if (files.youtube!.length === size) return reply({ id: 'abcdefghijk' }, 201);
        return reply(null, 308, files.youtube!.length ? { range: `bytes=0-${files.youtube!.length - 1}` } : {});
      }

      // Instagram
      if (at.startsWith('POST rupload.facebook.com/')) {
        if (!known || !headers.authorization!.startsWith('OAuth ')) return reply({ error: { code: 190 } }, 401);
        files.instagram = Buffer.concat([files.instagram!.subarray(0, Number(headers.offset)), data]);
        return reply({ success: files.instagram.length === Number(headers.file_size) });
      }
      if (at.includes('graph.facebook.com')) {
        if (!known) return reply({ error: { code: 190 } }, 400);
        if (at.endsWith('/me/accounts')) return reply({ data: [{}, { instagram_business_account: { id: '1784', username: 'test.maker' } }] });
        if (at.endsWith('/1784/media')) {
          files.instagram = Buffer.alloc(0);
          return reply({ id: '555', uri: 'https://rupload.facebook.com/ig-api-upload/v27.0/555' });
        }
        if (at.endsWith('/1784/media_publish')) return reply({ id: '777' });
        if (at.endsWith('/555')) return reply({ status_code: 'FINISHED' });
        if (at.endsWith('/777')) return reply({ permalink: 'https://www.instagram.com/reel/ABC_123/' });
        if (at.endsWith('/1784')) return reply({ username: 'test.maker' });
      }
      return reply({ error: { message: `Nothing at ${at}` } }, 404);
    })().catch((error: unknown) => {
      console.error(error);
      response.writeHead(500).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, calls, files, state, close: () => void (server.closeAllConnections(), server.close()) };
}
