import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { EDITOR_DOWNLOAD_MB, site } from './src/config';
import { pages, renderPage } from './src/pages';

const root = import.meta.dirname;
const editor = resolve(root, '../web/dist');
const inputs = Object.fromEntries(Object.entries(pages).map(([path, page]) => [page.id, join(root, path, 'index.html')]));

/** Every page is written as components and turned into plain HTML here, so the browser gets no framework. */
function staticPages(): Plugin {
  let dev = false;
  return {
    name: 'static-pages',
    configResolved(config) {
      dev = config.command === 'serve' && !config.isProduction;
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (_html, { path }) => renderPage(path.replace(/index\.html$/, '').replace(/^\/|\/$/g, ''), dev ? 'http://localhost:4310/' : '/app/'),
    },
  };
}

/** The site and the editor ship as one folder, so one free host and one address cover both. */
function includeEditor(): Plugin {
  return {
    name: 'include-editor',
    apply: 'build',
    buildStart() {
      if (!existsSync(join(editor, 'index.html'))) this.error('Build the editor first: pnpm --filter @acp/web build');
      const size = (folder: string): number =>
        readdirSync(folder, { withFileTypes: true }).reduce((sum, entry) => {
          const path = join(folder, entry.name);
          // The Firefox sound encoder only loads during an export there.
          if (entry.name.includes('aac-encoder')) return sum;
          return sum + (entry.isDirectory() ? size(path) : gzipSync(readFileSync(path)).length);
        }, 0);
      const megabytes = size(editor) / 1e6;
      if (megabytes > EDITOR_DOWNLOAD_MB) this.error(`The editor is now ${megabytes.toFixed(2)} MB. Update EDITOR_DOWNLOAD_MB, which the site quotes.`);
    },
    closeBundle() {
      cpSync(editor, join(root, 'dist/app'), { recursive: true });
      // Hosts look for /404.html. Without it, Cloudflare Pages answers an unknown address with the home page.
      cpSync(join(root, 'dist/404/index.html'), join(root, 'dist/404.html'));
      if (!site.url) return;
      const urls = Object.keys(pages).filter((path) => path !== '404').map((path) => `<url><loc>${site.url}/${path ? `${path}/` : ''}</loc></url>`);
      writeFileSync(join(root, 'dist/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
      writeFileSync(join(root, 'dist/robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
    },
  };
}

export default defineConfig({
  plugins: [staticPages(), includeEditor()],
  appType: 'mpa',
  server: { port: 4320, strictPort: true },
  preview: { port: 4321, strictPort: true },
  build: { target: 'es2022', rollupOptions: { input: inputs } },
});
