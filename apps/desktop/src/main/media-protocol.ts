import { createReadStream, promises as fs, type ReadStream } from 'node:fs';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_FRAME_NAME = /^[\w.-]+\.jpe?g$/i;

export type ByteRange = { start: number; end: number };

/**
 * Parses a Range header against a known size. `null` means serve the whole file: the header is absent, malformed,
 * uses another unit, or asks for several ranges (RFC 9110 lets a server ignore those).
 */
export function parseByteRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  const match = header ? /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header) : null;
  if (!match) return null;
  const [, first, last] = match;
  if (!first && !last) return null;
  if (!first) {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (last && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}

/** Lets only the renderer origin read local media (WebAudio needs CORS approval). Applied to every response, errors included. */
export function localMediaHeaders(rendererOrigin: string, extra: Record<string, string> = {}): Headers {
  return new Headers({
    'Access-Control-Allow-Origin': rendererOrigin,
    'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
}

export function localMediaError(status: number, message: string, rendererOrigin: string): Response {
  return new Response(message, {
    status,
    headers: localMediaHeaders(rendererOrigin, { 'Content-Type': 'text/plain' }),
  });
}

/** Serves one file with HTTP range support so media elements can seek without buffering the whole source. */
export async function serveMediaFile(
  request: Pick<Request, 'method' | 'headers'>,
  absolutePath: string,
  contentType: string,
  rendererOrigin: string,
  openStream: (path: string, range: ByteRange) => ReadStream = (path, range) => createReadStream(path, range),
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: localMediaHeaders(rendererOrigin, {
        'Access-Control-Allow-Methods': 'GET, HEAD',
        'Access-Control-Allow-Headers': 'Range',
      }),
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return localMediaError(405, 'Method not allowed', rendererOrigin);
  const stat = await fs.stat(absolutePath).catch(() => null);
  if (!stat?.isFile()) return localMediaError(404, 'Not found', rendererOrigin);

  const size = stat.size;
  // No validators are ever sent, so an If-Range can never match and the full file is the correct answer.
  const range = request.headers.get('if-range') ? null : parseByteRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: localMediaHeaders(rendererOrigin, {
        'Content-Range': `bytes */${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': '0',
      }),
    });
  }
  const span = range ?? { start: 0, end: size - 1 };
  const headers = localMediaHeaders(rendererOrigin, {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(span.end - span.start + 1),
    ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {}),
  });
  const body =
    request.method === 'HEAD' || size === 0 ? null : streamBody(() => openStream(absolutePath, span));
  return new Response(body, { status: range ? 206 : 200, headers });
}

/** Opens the file on first read and destroys it as soon as the consumer cancels (every seek cancels the previous request). */
function streamBody(open: () => ReadStream): ReadableStream<Uint8Array> {
  let source: ReadStream | null = null;
  let chunks: AsyncIterator<Buffer> | null = null;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (!chunks) {
          source = open();
          chunks = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
        }
        const next = await chunks.next();
        if (next.done) controller.close();
        else controller.enqueue(new Uint8Array(next.value));
      },
      cancel() {
        source?.destroy();
      },
    },
    { highWaterMark: 0 },
  );
}

/** Splits `acplocal://frame/<assetId>/<file>`; null unless both parts are plain names that cannot leave the cache folder. */
export function parseFrameRequest(pathPart: string): { assetId: string; fileName: string } | null {
  const [assetId, fileName, ...rest] = pathPart.split('/');
  if (!assetId || !fileName || rest.length > 0 || !UUID.test(assetId)) return null;
  if (basename(fileName) !== fileName || !SAFE_FRAME_NAME.test(fileName)) return null;
  return { assetId, fileName };
}

/** Decodes a URL path; null when the percent-encoding is malformed or hides a NUL byte. */
export function decodeUrlPath(pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.includes('\0') ? null : decoded;
  } catch {
    return null;
  }
}

/** Resolves a decoded URL path below `root`; null when it would escape. */
export function resolveInside(root: string, urlPath: string): string | null {
  const target = resolve(root, `.${sep}${urlPath.replace(/^[\\/]+/, '')}`);
  const rel = relative(resolve(root), target);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return target;
}
