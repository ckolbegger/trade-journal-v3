// The release harness server (D1 A15): serves one built release folder at a time on one origin,
// with Cloudflare-Pages-like caching headers, so switching release looks to the browser like a
// deploy. Used only by tests and the critic.
// npm run serve:releases [-- <release>]: starts on v1 (or the named release); press 1 (v1),
// 2 (v2), 3 (v2-corrupt), 4 (d1), 5 (d2) or f (the faults build, dist-faults) to switch; q to quit.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { RELEASES, RELEASES_DIR, type ReleaseName } from './build-releases.ts';

export const HARNESS_PORT = 5175;

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
};

// Cloudflare Pages revalidates everything by default; A15 makes sw.js and inventory.json no-cache
// and the content-hashed assets immutable.
function cacheControl(pathname: string): string {
  if (pathname === '/sw.js' || pathname === '/inventory.json') return 'no-cache';
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=0, must-revalidate';
}

async function fileAt(dir: string, pathname: string): Promise<string | undefined> {
  const file = path.join(dir, path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, ''));
  if (!file.startsWith(dir + path.sep)) return undefined;
  const info = await stat(file).catch(() => undefined);
  return info?.isFile() ? file : undefined;
}

// A release is a built folder under the root: a harness release (v1, v2, v2-corrupt, d1, d2, d4, d5r2, d6) by
// default, or, with the project folder as root, `dist-releases/<name>` or another build such as
// dist-faults.
export interface ReleaseServer {
  readonly url: string;
  current(): string;
  use(release: ReleaseName | (string & {})): void;
  close(): Promise<void>;
}

// The release a request's lane is served from, when one server is shared by parallel test workers (`lanes`, a folder). A request
// names its lane in the `tj-lane` cookie, which every request of a worker's browser carries, its service worker's included; the
// file named after the lane holds its release, or nothing while that lane's server is "closed" (its requests get no answer, as from
// a stopped server). A request with no lane is served the server's own release. So every worker uses the one origin and port, and a
// release switch or a stop never reaches another worker's pages.
export const LANE_COOKIE = 'tj-lane';
function laneRelease(lanes: string, request: { headers: { cookie?: string } }): string | null | undefined {
  const lane = /(?:^|;\s*)tj-lane=(\w+)/.exec(request.headers.cookie ?? '')?.[1];
  if (!lane) return undefined;
  try {
    const chosen = readFileSync(path.join(lanes, lane), 'utf8');
    return chosen === '' ? null : chosen;
  } catch {
    return undefined;
  }
}

export async function startReleaseServer(
  options: { release?: string; port?: number; root?: string; lanes?: string } = {},
): Promise<ReleaseServer> {
  const root = options.root ?? RELEASES_DIR;
  let release = options.release ?? 'v1';
  // The served files don't change while a server runs, so each is read and hashed once.
  const bodies = new Map<string, Promise<{ body: Buffer; etag: string }>>();
  const bodyOf = (file: string) => {
    if (!bodies.has(file)) {
      bodies.set(file, readFile(file).then((body) => ({ body, etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 32)}"` })));
      bodies.get(file)!.catch(() => bodies.delete(file));
    }
    return bodies.get(file)!;
  };
  const server = createServer((request, response) => {
    void (async () => {
      const chosen = options.lanes ? laneRelease(options.lanes, request) : undefined;
      if (chosen === null) {
        request.socket.destroy();
        return;
      }
      const dir = path.join(root, chosen ?? release);
      const pathname = new URL(request.url ?? '/', 'http://harness').pathname;
      // Single-page fallback: a path with no file is served the release's index document.
      const file = (await fileAt(dir, pathname === '/' ? '/index.html' : pathname)) ?? path.join(dir, 'index.html');
      const served = file === path.join(dir, 'index.html') ? '/index.html' : pathname;
      const { body, etag } = await bodyOf(file);
      const headers = {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': cacheControl(served),
        ETag: etag,
        'X-Content-Type-Options': 'nosniff',
      };
      if (request.headers['if-none-match'] === etag) {
        response.writeHead(304, headers).end();
        return;
      }
      response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : body);
    })().catch(() => response.writeHead(500).end());
  });
  const port = options.port ?? HARNESS_PORT;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: `http://localhost:${port}`,
    current: () => release,
    use: (next) => {
      release = next;
    },
    // Safe to call again once closed.
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// A worker's handle on a shared server (`startReleaseServer({ lanes })`): its lane's release, switched and "closed" for that lane alone.
export function laneServer(lanes: string, lane: string, release = 'dist-faults'): ReleaseServer {
  const file = path.join(lanes, lane);
  writeFileSync(file, release);
  return {
    url: `http://localhost:${HARNESS_PORT}`,
    current: () => readFileSync(file, 'utf8'),
    use: (next) => writeFileSync(file, next),
    close: () => {
      writeFileSync(file, '');
      return Promise.resolve();
    },
  };
}

if (import.meta.main) {
  // The project folder is the root, so the faults build is served from the same origin as the
  // harness releases: an update from d1 can land on it (C2.9).
  const folders: Readonly<Record<string, string>> = {
    ...Object.fromEntries(RELEASES.map((name, index) => [String(index + 1), `dist-releases/${name}`])),
    f: 'dist-faults',
  };
  const start = process.argv[2] ?? 'v1';
  const harness = await startReleaseServer({ root: process.cwd(), release: `dist-releases/${start}` });
  const keys = Object.entries(folders)
    .map(([key, folder]) => `${key} ${path.basename(folder)}`)
    .join(', ');
  const show = () => console.log(`Serving ${harness.current()} at ${harness.url}  (${keys}, q quit)`);
  show();
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.on('data', (key) => {
    const pressed = key.toString();
    const chosen = folders[pressed];
    if (chosen) {
      harness.use(chosen);
      show();
    } else if (pressed === 'q' || pressed === '\u0003') {
      void harness.close().then(() => process.exit(0));
    }
  });
}
