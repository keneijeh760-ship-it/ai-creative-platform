import { renderToStaticMarkup } from 'react-dom/server';
import { type BuildKind, EDITOR_DOWNLOAD_MB, LEGAL, type LegalId, missingForLaunch, type Site, site as config } from './config';
import { Demo } from './DemoMarkup';
import { Film } from './FilmMarkup';
import { Layers } from './Layers';
import { Wall } from './Wall';
import { download } from './download';
import { how } from './how';
import { privacy, refunds, terms } from './legal';
import { Closing, limits, List, Open, type Page, PageHead, PhoneNote, EditorInUse, Shot } from './parts';
import { pricing } from './pricing';
import { support } from './support';

/** A one minute 1080p recording at 8 megabits a second, a common phone setting. */
const CLIP_MB = 60;

const home: Page = {
  id: 'home',
  title: 'ClipAide: say “make this good”, get a first cut',
  description: 'A video editor for Windows with an assistant that cuts pauses and adds captions, a title, movement and music. Your video stays on your computer.',
  script: 'main',
  body: ({ editor, site }) => (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Type three words. Get a first cut.</h1>
          <p>Give ClipAide your video and say “make this good”. The assistant cuts the pauses and adds captions, a title, movement and music. Then you change whatever you like.</p>
          <div className="actions">
            <a className="button" href="/download/">
              Download for Windows
            </a>
            <Open to={editor} quiet />
          </div>
          {site.windows ? <p className="small">Free beta for Windows 11. {site.windows.sizeMb} MB.</p> : null}
        </div>
        <Film />
      </section>

      <section className="room" aria-labelledby="room-title" data-scrolled="rise">
        <video data-room src="/film/desk.mp4" poster="/film/desk.webp" width={1280} height={720} muted loop playsInline preload="none" aria-hidden="true" />
        <div className="wrap">
          <h2 id="room-title">Nobody films this part</h2>
          <p>The pauses, the captions, the third export of the night. Hand that part over, and keep the decisions.</p>
        </div>
      </section>

      <Layers />

      <Wall />

      <section className="stage" aria-labelledby="editor-title">
        <div className="wrap">
          <div className="split">
            <h2 id="editor-title">It is all still yours to change</h2>
            <p>
              The assistant works on a normal timeline, not in a locked box. Move a cut, rewrite a caption, swap the music, or press undo once to take the whole edit back. <a href="/features/">See every feature</a>
            </p>
          </div>
          <div className="camera" data-scrolled="rise">
            <EditorInUse />
          </div>
          <p className="camera-note">A real recording of the app. The waiting is sped up, the edit is not touched.</p>
        </div>
      </section>

      <section className="wrap band assistant" aria-labelledby="ask-title">
        <div>
          <h2 id="ask-title">It asks before it changes anything</h2>
          <p>The question names the exact edit or file. Allow it once, allow the whole job, or say no. It only sees the folders you choose.</p>
          <p>Your whole video is never uploaded. With your permission the assistant gets the words that were said, the timing and sometimes small still pictures. <a href="/how-it-works/">What it sends, and what it gets wrong</a></p>
        </div>
        <img
          className="proposal"
          src="/img/agent-questions.webp"
          width={290}
          height={342}
          alt="A question that asks to let the AI read a file. It shows the text that would be sent, with buttons Allow and Don’t allow."
          loading="lazy"
          decoding="async"
        />
      </section>

      <section className="wrap band is-after" aria-labelledby="data-title">
        <div className="split">
          <h2 id="data-title">Your data plan will notice</h2>
          <p>An editor that works on a server needs your footage first. ClipAide does the cutting and the export on your own computer.</p>
        </div>
        <figure className="scale" data-scrolled>
          <div className="scale-row">
            <span>Sending a one minute 1080p clip to a server</span>
            <strong>{CLIP_MB} MB</strong>
            <i style={{ width: '100%' }} />
          </div>
          <div className="scale-row is-ours">
            <span>
              Opening ClipAide in a browser <strong>{EDITOR_DOWNLOAD_MB} MB</strong>
            </span>
            <i style={{ width: `${(EDITOR_DOWNLOAD_MB / CLIP_MB) * 100}%` }} />
          </div>
          <figcaption>Drawn to scale. The clip is one minute at 8 megabits per second. The Windows app is a larger download, once.</figcaption>
        </figure>
      </section>

      <section className="closing" aria-labelledby="closing-title">
        <div className="wrap">
          <h2 id="closing-title">Your next video is already filmed</h2>
          <div>
            <p>The beta is free. The editor works without an account, and testers get a key for the assistant from us.</p>
            <div className="actions">
              <a className="button" href="/download/">
                Download for Windows
              </a>
              {site.supportEmail ? (
                <a className="button is-quiet" href={`mailto:${site.supportEmail}?subject=${encodeURIComponent('I would like to test ClipAide')}`}>
                  Ask for a tester key
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </>
  ),
};

const FEATURES: [string, string[]][] = [
  ['Assistant', ['In the Windows app: say what you want in your own words', 'Cuts pauses, writes captions, and adds a title, movement and music', 'Learns your style from a folder of your finished videos', 'One undo takes back everything it did']],
  ['Text', ['35 fonts, or your own font file', '30 ways for a title or caption to come in', 'Captions of one word at a time, with the spoken word in another color']],
  ['Cut', ['Split, trim, move and delete clips', 'Drag the edge of a clip, or type an exact time', 'Snap to the playhead and to other clips', 'Link clips so they move together', 'Keyboard shortcuts for the whole job']],
  ['Layer', ['Add video and audio tracks', 'Put a second shot over your main one', 'Reorder, rename, lock and mute tracks']],
  ['Picture', ['Zoom from 100% and choose the part to show', 'Looks to choose with one tap, or set brightness, contrast and saturation yourself', '30 transitions, and effects such as glow, film grain and glitch', 'Slow motion, speed curves and playing backwards', 'Green screen, crop, and covering a face that should not be seen']],
  ['Sound', ['50 sound effects and 20 music tracks that come with the editor', 'Record a voice-over on the timeline', 'Quieter music while someone talks', 'Volume for every clip', 'Waveforms on the timeline', 'Lower music under a second shot']],
  ['Save', ['Projects save in the browser after each edit', 'Undo still works after you close the tab', 'Checkpoints you can make yourself']],
  ['Export', ['MP4 with H.264 picture and AAC sound', 'Choose the size, frame rate and quality, or sound only', 'Made on your computer, from the same cut you see in the preview']],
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
          <Shot alt="The editor with its media, preview, settings and assistant, and the timeline below." />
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
            <dd>PNG, JPEG, WebP, GIF</dd>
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
  script: 'main',
  body: ({ editor }) => (
    <>
      <PageHead title="The web editor">
        <p>It opens in a tab and works with files on your computer.</p>
        <div className="actions">
          <Open to={editor} />
        </div>
        <PhoneNote />
      </PageHead>
      <section className="try" aria-label="A small timeline to try">
        <Demo />
      </section>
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
  ['editor', 'Web editor'],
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
            <meta property="og:image:alt" content="ClipAide: type three words, get a first cut, beside a finished video" />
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
            <a className="button" href="/download/">
              Download
            </a>
          </div>
        </header>
        <main id="content">{page.body({ site, editor, drafts: kind === 'drafts' })}</main>
        <footer className="foot">
          <div className="wrap">
            <p>
              {site.name}. The people on this site are licensed stock footage from Mixkit. The type is Archivo, used under the{' '}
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
