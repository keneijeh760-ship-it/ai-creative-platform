import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { type BuildKind, EDITOR_DOWNLOAD_MB, site } from './src/config';
import { launchProblems, pages, renderPage, sitemap } from './src/pages';

const root = import.meta.dirname;
const editor = resolve(root, '../web/dist');
const inputs = Object.fromEntries(Object.entries(pages).map(([path, page]) => [page.id, join(root, path, 'index.html')]));

/** Every page is written as components and turned into plain HTML here, so the browser gets no framework. */
function staticPages(kind: BuildKind): Plugin {
  let dev = false;
  return {
    name: 'static-pages',
    configResolved(config) {
      dev = config.command === 'serve' && !config.isProduction;
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (_html, { path }) => renderPage(path.replace(/index\.html$/, '').replace(/^\/|\/$/g, ''), dev ? 'http://localhost:4310/' : '/app/', dev ? 'drafts' : kind),
    },
  };
}

/** The site and the editor ship as one folder, so one free host and one address cover both. */
function includeEditor(kind: BuildKind, folder: string): Plugin {
  return {
    name: 'include-editor',
    apply: 'build',
    buildStart() {
      const problems = kind === 'live' ? launchProblems() : [];
      if (problems.length > 0) this.error(`The site is not ready to go live. Fix these in apps/site/src/config.ts:\n- ${problems.join('\n- ')}`);
      if (!existsSync(join(editor, 'index.html'))) this.error('Build the editor first: pnpm --filter @acp/web build');
      if (kind === 'live' && !existsSync(join(editor, 'speech'))) this.error('The speech model is missing. Run node apps/web/scripts/speech-files.mjs and build the editor again.');
      const size = (folder: string): number =>
        readdirSync(folder, { withFileTypes: true }).reduce((sum, entry) => {
          const path = join(folder, entry.name);
          // The speech model and its program are downloaded only when someone asks for captions from speech.
          if (entry.name.startsWith('speech') || entry.name.startsWith('ort-wasm')) return sum;
          if (entry.isDirectory()) return sum + size(path);
          const file = readFileSync(path);
          // Not part of opening the editor: the Firefox sound encoder loads during an export there, a caption font
          // with the first caption, and a sound effect when it is chosen.
          if (entry.name.includes('aac-encoder') || entry.name.endsWith('.ttf') || file.subarray(0, 60).includes('data:audio/')) return sum;
          return sum + gzipSync(file).length;
        }, 0);
      const megabytes = size(editor) / 1e6;
      if (megabytes > EDITOR_DOWNLOAD_MB) this.error(`The editor is now ${megabytes.toFixed(2)} MB. Update EDITOR_DOWNLOAD_MB, which the site quotes.`);
    },
    closeBundle() {
      cpSync(editor, join(root, folder, 'app'), { recursive: true });
      // Static hosts look for this file at the top. Without it some of them answer every wrong address with the home page.
      cpSync(join(root, folder, '404/index.html'), join(root, folder, '404.html'));
      if (kind === 'drafts') return writeFileSync(join(root, folder, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
      if (!site.url) return;
      writeFileSync(join(root, folder, 'sitemap.xml'), sitemap(site));
      writeFileSync(join(root, folder, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const kind: BuildKind = mode === 'drafts' || mode === 'live' ? mode : 'normal';
  // A review copy gets its own folder, so nobody uploads it in place of the site.
  const outDir = kind === 'drafts' ? 'dist-drafts' : 'dist';
  return {
    plugins: [staticPages(kind), includeEditor(kind, outDir)],
    appType: 'mpa',
    server: { port: 4320, strictPort: true },
    preview: { port: 4321, strictPort: true },
    build: { target: 'es2022', outDir, rollupOptions: { input: inputs } },
  };
});
