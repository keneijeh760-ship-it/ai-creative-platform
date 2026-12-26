import { renderToStaticMarkup } from 'react-dom/server';
import { type BuildKind, EDITOR_DOWNLOAD_MB, LEGAL, type LegalId, missingForLaunch, type Site, site as config } from './config';
import { Demo } from './DemoMarkup';
import { download } from './download';
import { how } from './how';
import { privacy, refunds, terms } from './legal';
import { Closing, limits, List, Open, type Page, PageHead, PhoneNote, Shot } from './parts';
import { pricing } from './pricing';
import { support } from './support';

/** A one minute 1080p recording at 8 megabits a second, a common phone setting. */
const CLIP_MB = 60;

const home: Page = {
  id: 'home',
  title: 'ClipAide: edit video without uploading it',
  description: 'A timeline video editor that runs in your browser. Import, cut and export an MP4 on your own computer. No upload and no account.',
  script: 'main',
  body: ({ editor }) => (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Edit video without uploading it</h1>
          <p>ClipAide is a timeline editor that runs in your browser. Import, cut and export on your own computer.</p>
          <div className="actions">
            <Open to={editor} />
            <a className="button is-quiet" href="/download/">
              Windows app
            </a>
          </div>
          <PhoneNote />
        </div>
        <Demo />
      </section>

      <section className="wrap band" aria-labelledby="data-title">
        <div className="split">
          <h2 id="data-title">Your data plan will notice</h2>
          <p>
            An editor that works on a server needs your footage first. This one comes to the footage. Opening it downloads about {EDITOR_DOWNLOAD_MB} MB, and the
            clip itself never leaves your computer.
          </p>
        </div>
        <figure className="scale">
          <div className="scale-row">
            <span>Sending a one minute 1080p clip to a server</span>
            <strong>{CLIP_MB} MB</strong>
            <i style={{ width: '100%' }} />
          </div>
          <div className="scale-row is-ours">
            <span>
              Opening ClipAide <strong>{EDITOR_DOWNLOAD_MB} MB</strong>
            </span>
            <i style={{ width: `${(EDITOR_DOWNLOAD_MB / CLIP_MB) * 100}%` }} />
          </div>
          <figcaption>Drawn to scale. The clip is one minute at 8 megabits per second. Downloading a finished video back from a server would add more.</figcaption>
        </figure>
      </section>

      <section className="stage" aria-labelledby="editor-title">
        <div className="wrap">
          <div className="split">
            <h2 id="editor-title">A full editor, in a tab</h2>
            <p>
              Several video and audio tracks, frame by frame trimming, zoom, colour and volume for every clip. Projects are saved in the browser as you work, with their
              undo history. <a href="/features/">See every feature</a>
            </p>
          </div>
          <Shot alt="The editor with four clips on a timeline, a bus crossing a bridge in the preview, and panels for media, clip settings and the assistant." />
        </div>
      </section>

      <section className="wrap band assistant" aria-labelledby="assistant-title">
        <div>
          <h2 id="assistant-title" className="beats">
            <span>Say it,</span> <span>check it,</span> <span>apply it</span>
          </h2>
          <p>
            Type a request such as “close the gaps” or “remove the silences”. You get a list of the exact changes, and nothing moves until you press Apply.
          </p>
          <p>
            In the web editor the assistant follows built-in rules. It is not an AI model and it understands a short list of requests. <a href="/how-it-works/">Agents in the Windows app</a> will use AI.
          </p>
          <figure className="before-after">
            <img src="/img/gaps-before.webp" width={1100} height={117} alt="A timeline with three gaps between four clips." loading="lazy" decoding="async" />
            <img src="/img/gaps-after.webp" width={1100} height={117} alt="The same four clips with the gaps closed." loading="lazy" decoding="async" />
            <figcaption>The timeline before and after pressing Apply</figcaption>
          </figure>
        </div>
        <img
          className="proposal"
          src="/img/proposal.webp"
          width={440}
          height={520}
          alt="The assistant listing three clips it would move, marked as a mock planner and not AI, with Reject and Apply buttons."
          loading="lazy"
          decoding="async"
        />
      </section>

      <Closing editor={editor} title="Cut your first clip" />
    </>
  ),
};

const FEATURES: [string, string[]][] = [
  ['Cut', ['Split, trim, move and delete clips', 'Drag the edge of a clip, or type an exact time', 'Snap to the playhead and to other clips', 'Link clips so they move together', 'Keyboard shortcuts for the whole job']],
  ['Layer', ['Add video and audio tracks', 'Put a second shot over your main one', 'Reorder, rename, lock and mute tracks']],
  ['Picture', ['Zoom from 100% and choose the part to show', 'Nine looks to choose with one tap, or set brightness, contrast and saturation yourself']],
  ['Sound', ['Eighteen sound effects that come with the editor', 'Volume for every clip', 'Waveforms on the timeline', 'Lower music under a second shot']],
  ['Save', ['Projects save in the browser after each edit', 'Undo still works after you close the tab', 'Checkpoints you can make yourself']],
  ['Export', ['MP4 with H.264 picture and AAC sound', '30 frames per second', 'Made on your computer, from the same cut you see in the preview']],
];

/** Shown when `newFeatures` is on. Check the words against the merged work first. */
const NEW_FEATURES: [string, string[]] = ['Shape and captions', ['Wide, vertical, portrait and square projects', 'Caption letters for Yoruba, Igbo and Hausa, and the ₦ sign', 'Captions made from English speech, on your computer, in the Windows app', 'Correct the words of a caption']];

const features: Page = {
  id: 'features',
  title: 'Features | ClipAide',
  description: 'What the ClipAide video editor can do today, what it cannot do yet, and which files and browsers it works with.',
  script: 'plain',
  body: ({ site, editor }) => (
    <>
      <PageHead title="What it does today">
        <p>{site.newFeatures ? 'Everything listed here works in the browser editor now, unless the line names the Windows app.' : 'Everything listed here works in the browser editor now.'} What is missing is on this page too.</p>
      </PageHead>
      <div className="wrap feature-list">
        {(site.newFeatures ? [...FEATURES, NEW_FEATURES] : FEATURES).map(([name, items]) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="stage" aria-labelledby="look-title">
        <div className="wrap">
          <h2 id="look-title" className="only-read">
            The editor
          </h2>
          <Shot alt="The editor with a selected clip, its zoom, colour and timing settings, and the timeline below." />
        </div>
      </section>
      <div className="wrap band columns">
        <section>
          <h2>What it cannot do yet</h2>
          <List items={limits(site)} />
        </section>
        <section>
          <h2>Files you can import</h2>
          <dl>
            <dt>Video</dt>
            <dd>MP4, MOV, MKV, WebM, M4V</dd>
            <dt>Sound</dt>
            <dd>MP3, WAV, AAC, M4A, FLAC</dd>
            <dt>Pictures</dt>
            <dd>PNG, JPEG, WebP</dd>
          </dl>
          <p>Your browser does the decoding. If it cannot read a file, such as some H.265 phone recordings, the editor tells you when you import it.</p>
        </section>
      </div>
      <Closing editor={editor} title="Try it on a real clip" />
    </>
  ),
};

const editorPage: Page = {
  id: 'editor',
  title: 'Web editor | ClipAide',
  description: 'Open the ClipAide video editor in Edge, Chrome or Firefox. What you need, where your projects are kept and how to keep them safe.',
  script: 'plain',
  body: ({ editor }) => (
    <>
      <PageHead title="The web editor">
        <p>It opens in a tab and works with files on your computer.</p>
        <div className="actions">
          <Open to={editor} />
        </div>
        <PhoneNote />
      </PageHead>
      <div className="wrap band columns">
        <section>
          <h2>What you need</h2>
          <ul>
            <li>A laptop or desktop with a window at least 960 pixels wide</li>
            <li>An up to date Edge, Chrome or Firefox</li>
            <li>Free disk space for a copy of each clip</li>
          </ul>
          <p>We have tested Edge, Chrome and Firefox on Windows. In Firefox, colours in the preview can differ slightly from the exported file. Safari has not been tested.</p>
        </section>
        <section>
          <h2>Where projects live</h2>
          <p>
            Projects and media are kept inside this browser, on this computer. They do not follow you to another browser or device, and clearing site data deletes them.
            Keep your original files, and save finished videos to your own folders.
          </p>
          <p>Private windows are not suitable, because the browser throws everything away when you close them.</p>
        </section>
      </div>
    </>
  ),
};

const missing: Page = {
  id: 'missing',
  title: 'Page not found | ClipAide',
  description: 'This page does not exist.',
  script: 'plain',
  body: ({ editor }) => (
    <PageHead title="There is nothing at this address">
      <p>The link may be old, or it may have a typing mistake.</p>
      <div className="actions">
        <a className="button" href="/">
          Go to the home page
        </a>
        <Open to={editor} quiet />
      </div>
    </PageHead>
  ),
};

export const pages: Record<string, Page> = {
  '': home,
  features,
  'how-it-works': how,
  editor: editorPage,
  pricing,
  download,
  support,
  terms,
  refunds,
  privacy,
  '404': missing,
};

const NAV: [string, string][] = [
  ['features', 'Features'],
  ['how-it-works', 'How it works'],
  ['pricing', 'Pricing'],
  ['download', 'Download'],
  ['support', 'Support'],
];

/** Search engines should not list a missing page or a legal page that says "not published yet". */
const isListed = (page: Page, site: Site): boolean => page !== missing && !(LEGAL.includes(page.id as LegalId) && !site.legal.approved[page.id as LegalId]);

export function sitemap(site: Site): string {
  const urls = Object.entries(pages)
    .filter(([, page]) => isListed(page, site))
    .map(([path]) => `<url><loc>${site.url}/${path ? `${path}/` : ''}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
}

function Document({ path, page, editor, kind, site }: { path: string; page: Page; editor: string; kind: BuildKind; site: Site }) {
  const listed = kind !== 'drafts' && isListed(page, site);
  const address = site.url && listed ? `${site.url}/${path ? `${path}/` : ''}` : null;
  const facts = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: site.name,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Windows',
    browserRequirements: 'Edge, Chrome or Firefox on a computer',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'NGN' },
  };
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{page.title}</title>
        <meta name="description" content={page.description} />
        <meta name="theme-color" content="#f5c451" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={site.name} />
        <meta property="og:title" content={page.title} />
        <meta property="og:description" content={page.description} />
        {address ? (
          <>
            <link rel="canonical" href={address} />
            <meta property="og:url" content={address} />
            <meta property="og:image" content={`${site.url}/img/share.jpg`} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:image:alt" content="ClipAide: edit video without uploading it, above a picture of the editor's timeline" />
            <meta name="twitter:card" content="summary_large_image" />
          </>
        ) : null}
        {!listed ? <meta name="robots" content="noindex" /> : null}
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossOrigin="" />
        {page === home ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts) }} /> : null}
        <script type="module" src={`/src/${page.script}.ts`} />
      </head>
      <body className={page === home ? 'is-home' : undefined}>
        <a className="skip" href="#content">
          Skip to the content
        </a>
        {kind === 'drafts' ? (
          <aside className="draft-bar" aria-label="Review copy">
            Review copy with unapproved legal pages. Do not publish it.
          </aside>
        ) : null}
        <header className="top">
          <div className="wrap">
            <a className="brand" href="/" aria-label={`${site.name}, home`} aria-current={path === '' ? 'page' : undefined}>
              <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
                <rect width="32" height="32" rx="6" fill="#161617" />
                <path d="M7 10h10v5H7zM13 17h12v5H13z" fill="#f5c451" />
                <path d="M20 6h2v20h-2z" fill="#e7e7e8" />
              </svg>
              {site.name}
            </a>
            <nav aria-label="Main">
              {NAV.map(([to, label]) => (
                <a key={to} href={`/${to}/`} aria-current={path === to ? 'page' : undefined}>
                  {label}
                </a>
              ))}
            </nav>
            <Open to={editor} />
          </div>
        </header>
        <main id="content">{page.body({ site, editor, drafts: kind === 'drafts' })}</main>
        <footer className="foot">
          <div className="wrap">
            <p>
              {site.name}. The footage on this site is drawn by code. The type is Archivo, used under the{' '}
              <a href="/fonts/OFL.txt">SIL Open Font License</a>.
            </p>
            <nav aria-label="Footer">
              <a href="/editor/">Web editor</a>
              <a href="/download/">Windows app</a>
              <a href="/support/">Support</a>
              <a href="/terms/">Terms</a>
              <a href="/refunds/">Refunds</a>
              <a href="/privacy/">Privacy</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

export function renderPage(path: string, editor: string, kind: BuildKind = 'normal', site: Site = config): string {
  const page = pages[path] ?? missing;
  return `<!doctype html>${renderToStaticMarkup(<Document path={path} page={page} editor={editor} kind={kind} site={site} />)}`;
}

/** Everything that must be fixed before the site can go live, from the config and from the text of the pages. */
export function launchProblems(site: Site = config): string[] {
  const gaps = Object.keys(pages).flatMap((path) =>
    [...renderPage(path, '/app/', 'drafts', site).matchAll(/<mark data-missing="">\[To fill in: (.*?)\]<\/mark>/g)].map((match) => `/${path}/ still needs: ${match[1]}`),
  );
  return [...missingForLaunch(site), ...new Set(gaps)];
}
