import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EDITOR_DOWNLOAD_MB, site } from './config';
import { Demo } from './DemoMarkup';

interface Page {
  id: string;
  /** Under 60 characters, so search results show it whole. */
  title: string;
  description: string;
  script: 'main' | 'plain';
  body: (editor: string) => ReactNode;
}

const Open = ({ to, quiet = false }: { to: string; quiet?: boolean }) => (
  <a className={quiet ? 'button is-quiet' : 'button'} href={to}>
    Open the editor
  </a>
);

const PhoneNote = () => (
  <p className="phone-note">The editor needs a laptop or desktop. Open this site there when you want to cut something.</p>
);

const Shot = ({ alt, eager = false }: { alt: string; eager?: boolean }) => (
  <picture>
    {/* A whole editor is unreadable at phone width, so phones get the preview panel alone. */}
    <source media="(max-width: 600px)" srcSet="/img/preview.webp" width={890} height={714} />
    <img
      src="/img/editor-1440.webp"
      srcSet="/img/editor-800.webp 800w, /img/editor-1440.webp 1440w"
      sizes="(min-width: 1240px) 1176px, 94vw"
      width={1440}
      height={900}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  </picture>
);

const PageHead = ({ title, children }: { title: string; children: ReactNode }) => (
  <header className="page-head">
    <div className="wrap">
      <h1>{title}</h1>
      {children}
    </div>
  </header>
);

/** A one minute 1080p recording at 8 megabits a second, a common phone setting. */
const CLIP_MB = 60;

const home: Page = {
  id: 'home',
  title: 'Creative Studio: edit video without uploading it',
  description: 'A timeline video editor that runs in your browser. Import, cut and export an MP4 on your own computer. No upload and no account.',
  script: 'main',
  body: (editor) => (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Edit video without uploading it</h1>
          <p>Creative Studio is a timeline editor that runs in your browser. Import, cut and export on your own computer.</p>
          <div className="actions">
            <Open to={editor} />
            <a className="button is-quiet" href="/windows/">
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
              Opening Creative Studio <strong>{EDITOR_DOWNLOAD_MB} MB</strong>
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
            Today the assistant follows built-in rules. It is not an AI model and it understands a short list of requests. When that changes, this page will say so.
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

const Closing = ({ editor, title }: { editor: string; title: string }) => (
  <section className="closing" aria-labelledby="closing-title">
    <div className="wrap">
      <h2 id="closing-title">{title}</h2>
      <div>
        <p>There is nothing to install and no account to make. Use Edge, Chrome or Firefox on a computer.</p>
        <Open to={editor} />
        <PhoneNote />
      </div>
    </div>
  </section>
);

const FEATURES: [string, string[]][] = [
  ['Cut', ['Split, trim, move and delete clips', 'Drag the edge of a clip, or type an exact time', 'Snap to the playhead and to other clips', 'Link clips so they move together', 'Keyboard shortcuts for the whole job']],
  ['Layer', ['Add video and audio tracks', 'Put a second shot over your main one', 'Reorder, rename, lock and mute tracks']],
  ['Picture', ['Zoom from 100% and choose the part to show', 'Brightness, contrast and saturation per clip']],
  ['Sound', ['Volume for every clip', 'Waveforms on the timeline', 'Lower music under a second shot']],
  ['Save', ['Projects save in the browser after each edit', 'Undo still works after you close the tab', 'Checkpoints you can make yourself']],
  ['Export', ['MP4 with H.264 picture and AAC sound', '1920 by 1080 at 30 frames per second', 'Made on your computer, from the same cut you see in the preview']],
];

const features: Page = {
  id: 'features',
  title: 'Features | Creative Studio',
  description: 'What the Creative Studio video editor can do today, what it cannot do yet, and which files and browsers it works with.',
  script: 'plain',
  body: (editor) => (
    <>
      <PageHead title="What it does today">
        <p>Everything listed here works in the browser editor now. What is missing is on this page too.</p>
      </PageHead>
      <div className="wrap feature-list">
        {FEATURES.map(([name, items]) => (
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
          <h2>Not here yet</h2>
          <ul>
            <li>Vertical and square videos. Every export is 1920 by 1080.</li>
            <li>Automatic captions, titles, transitions and templates</li>
            <li>Voice input for the assistant</li>
            <li>AI editing. The assistant follows built-in rules.</li>
            <li>Mac, iPhone and Android apps</li>
          </ul>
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
  title: 'Web editor | Creative Studio',
  description: 'Open the Creative Studio video editor in Edge, Chrome or Firefox. What you need, where your projects are kept and how to keep them safe.',
  script: 'plain',
  body: (editor) => (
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

const windows: Page = {
  id: 'windows',
  title: 'Windows app | Creative Studio',
  description: 'The status of the Creative Studio app for Windows, how it differs from the web editor, and what you can use today.',
  script: 'plain',
  body: (editor) => (
    <>
      <PageHead title={site.windows ? 'Creative Studio for Windows' : 'The Windows app is not ready to download'}>
        {site.windows ? (
          <>
            <p>
              Version {site.windows.version}, {site.windows.sizeMb} MB.
            </p>
            <div className="actions">
              <a className="button" href={site.windows.installerUrl}>
                Download for Windows
              </a>
            </div>
            <p className="hash">SHA-256: {site.windows.sha256}</p>
          </>
        ) : (
          <>
            <p>The app runs, but its installer has not been tested, so there is nothing to download yet. You can use the web editor now.</p>
            <div className="actions">
              <Open to={editor} />
            </div>
          </>
        )}
      </PageHead>
      <div className="wrap band">
        <h2 id="compare-title">Same editor, different home</h2>
        <div className="table" role="region" aria-labelledby="compare-title" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <td />
                <th scope="col">Web editor</th>
                <th scope="col">Windows app</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Can you use it today</th>
                <td>Yes</td>
                <td>{site.windows ? 'Yes' : 'Not yet'}</td>
              </tr>
              <tr>
                <th scope="row">Your media</th>
                <td>Copied into the browser. Very large files can stay in place in Edge and Chrome.</td>
                <td>Stays where it is on your disk</td>
              </tr>
              <tr>
                <th scope="row">Animated GIF</th>
                <td>No</td>
                <td>Yes</td>
              </tr>
              <tr>
                <th scope="row">Projects survive clearing browser data</th>
                <td>No</td>
                <td>Yes</td>
              </tr>
              <tr>
                <th scope="row">Export</th>
                <td>MP4, 1920 by 1080, 30 frames per second</td>
                <td>MP4, 1920 by 1080, 30 frames per second</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>Projects do not move between the two versions yet.</p>
      </div>
    </>
  ),
};

const pricing: Page = {
  id: 'pricing',
  title: 'Pricing | Creative Studio',
  description: 'The Creative Studio web editor costs nothing to use today. Prices for later paid features have not been decided.',
  script: 'plain',
  body: (editor) => (
    <>
      <PageHead title={site.plans ? 'Pricing' : 'Free to use today'}>
        {site.plans ? (
          <p>Choose what you need. The terms are beside each price.</p>
        ) : (
          <>
            <p>The web editor costs nothing. It has no paid features, no trial that runs out and no watermark on your video.</p>
            <div className="actions">
              <Open to={editor} />
            </div>
          </>
        )}
      </PageHead>
      {site.plans ? (
        <div className="wrap band columns">
          {site.plans.map((plan) => (
            <section key={plan.name}>
              <h2>{plan.name}</h2>
              <p className="price">{plan.price}</p>
              <p>{plan.terms}</p>
              <ul>
                {plan.includes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="wrap band columns">
          <section>
            <h2>What about later</h2>
            <p>
              We may charge for some features in the future, such as AI editing, which costs money each time it runs. We have not decided which features or how much, so there is
              no price list to show you.
            </p>
          </section>
          <section>
            <h2>Why it can be free</h2>
            <p>Your computer does the work. We do not store your footage or export your video on a server, so an extra person using the editor costs us very little.</p>
          </section>
        </div>
      )}
    </>
  ),
};

const privacy: Page = {
  id: 'privacy',
  title: 'Privacy | Creative Studio',
  description: 'What the Creative Studio website and web editor store, where they store it, and what they never send.',
  script: 'plain',
  body: () => (
    <>
      <PageHead title="Privacy">
        <p>Your footage stays on your computer. This page explains what is stored, and where.</p>
      </PageHead>
      <div className="wrap band prose">
        {site.privacyIsDraft ? (
          <p className="notice" role="note">
            This is a draft. It describes how the software works today and has not been reviewed or approved as a legal policy.
          </p>
        ) : null}
        <h2>The web editor</h2>
        <p>
          When you import a file, the editor copies it into storage that belongs to this site inside your browser. Very large files can stay where they are if your browser allows it. Projects, undo
          history, thumbnails and unsaved exports are kept in the same storage.
        </p>
        <p>
          None of this is sent to us or to anyone else. The page is built with a browser rule that blocks connections to any other address, and it has no upload feature.
        </p>
        <p>
          The assistant runs inside the page. What you type stays on your computer. The microphone button is turned off, because browser dictation can send recordings to the browser maker.
        </p>
        <h2>How to delete it</h2>
        <p>Delete a project from the project list to remove it and its copied media. To remove everything, clear the data for this site in your browser settings.</p>
        <h2>This website</h2>
        <p>These pages set no cookies, have no analytics or advertising, and load nothing from other companies.</p>
        <p>
          The company that hosts this site receives your IP address and browser details when you load a page, as every web host does, and may keep them in its logs. We will name that company here when the
          site has one.
        </p>
        <h2>The Windows app</h2>
        <p>The app keeps projects in a folder on your computer and reads media from where it already is. This page will cover it in full before the app can be downloaded.</p>
        <h2>Contact</h2>
        <p>{site.contactEmail ? <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> : 'A contact address has not been set up yet. It will be here before the site is published.'}</p>
        <p>Last changed on {site.privacyUpdated}.</p>
      </div>
    </>
  ),
};

const QUESTIONS: [string, string][] = [
  ['Is my video uploaded?', 'No. Import, editing and export all happen in your browser. The editor has no server to send files to.'],
  ['Do I need an account?', 'No. There is no sign in.'],
  ['Can I edit on my phone?', 'Not comfortably. The timeline needs a wide window and a mouse or trackpad. You can open the editor on a phone, but it warns you first.'],
  ['Which browsers work?', 'Edge, Chrome and Firefox on a computer. We have tested Edge, Chrome and Firefox on Windows. Chrome shares its engine with Edge but has not been tested separately, and neither has Safari.'],
  ['Does it work without internet?', 'Once the page is open, importing, editing and exporting need no connection. You need one to open or reload the page.'],
  ['Is there a watermark or a length limit?', 'There is no watermark and no set limit. Free disk space and memory decide how long a video your computer can handle.'],
  ['Where did my project go?', 'Projects belong to one browser on one computer. Look in the browser you used before. If its site data was cleared, the project is gone, but your original files are untouched.'],
  ['Does it use AI?', 'Not today. The assistant follows built-in rules and shows you each change before you apply it.'],
  ['Can I make a vertical video?', 'Not yet. Every project is 1920 by 1080.'],
  ['When is the Windows app coming?', 'We do not have a date. It needs a tested installer first.'],
];

const faq: Page = {
  id: 'faq',
  title: 'Questions and answers | Creative Studio',
  description: 'Answers about uploads, accounts, phones, browsers, working offline, watermarks and where your Creative Studio projects are kept.',
  script: 'plain',
  body: () => (
    <>
      <PageHead title="Questions and answers">
        <p>Short answers, including the ones that are “not yet”.</p>
      </PageHead>
      <div className="wrap band faq">
        {QUESTIONS.map(([question, answer]) => (
          <section key={question}>
            <h2>{question}</h2>
            <p>{answer}</p>
          </section>
        ))}
      </div>
    </>
  ),
};

const missing: Page = {
  id: 'missing',
  title: 'Page not found | Creative Studio',
  description: 'This page does not exist.',
  script: 'plain',
  body: (editor) => (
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

export const pages: Record<string, Page> = { '': home, features, editor: editorPage, windows, pricing, privacy, faq, '404': missing };

const NAV: [string, string][] = [
  ['features', 'Features'],
  ['windows', 'Windows'],
  ['pricing', 'Pricing'],
  ['faq', 'FAQ'],
];

function Document({ path, page, editor }: { path: string; page: Page; editor: string }) {
  const address = site.url && page !== missing ? `${site.url}/${path ? `${path}/` : ''}` : null;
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
            <meta name="twitter:card" content="summary_large_image" />
          </>
        ) : null}
        {page === missing ? <meta name="robots" content="noindex" /> : null}
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossOrigin="" />
        {page === home && !site.plans ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts) }} /> : null}
        <script type="module" src={`/src/${page.script}.ts`} />
      </head>
      <body className={page === home ? 'is-home' : undefined}>
        <a className="skip" href="#content">
          Skip to the content
        </a>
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
        <main id="content">{page.body(editor)}</main>
        <footer className="foot">
          <div className="wrap">
            <p>
              {site.name}. The footage on this site is drawn by code. The type is Archivo, used under the{' '}
              <a href="/fonts/OFL.txt">SIL Open Font License</a>.
            </p>
            <nav aria-label="Footer">
              <a href="/editor/">Web editor</a>
              <a href="/windows/">Windows app</a>
              <a href="/privacy/">Privacy</a>
              <a href="/faq/">FAQ</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

export function renderPage(path: string, editor: string): string {
  const page = pages[path] ?? missing;
  return `<!doctype html>${renderToStaticMarkup(<Document path={path} page={page} editor={editor} />)}`;
}
