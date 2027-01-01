import type { ReactNode } from 'react';
import type { Site } from './config';

export interface Context {
  site: Site;
  /** Address of the editor, which differs in development. */
  editor: string;
  /** Show legal pages that nobody has approved yet. */
  drafts: boolean;
}

export interface Page {
  id: string;
  /** Under 60 characters, so search results show it whole. */
  title: string;
  description: string;
  script: 'main' | 'plain';
  body: (context: Context) => ReactNode;
}

export const Open = ({ to, quiet = false }: { to: string; quiet?: boolean }) => (
  <a className={quiet ? 'button is-quiet' : 'button'} href={to}>
    Open the editor
  </a>
);

export const PhoneNote = () => <p className="phone-note">The editor needs a laptop or desktop. Open this site there when you want to cut something.</p>;

export const Shot = ({ alt }: { alt: string }) => (
  <picture>
    {/* A whole editor is unreadable at phone width, so phones get the preview panel alone. */}
    <source media="(max-width: 600px)" srcSet="/img/editor-phone.webp" width={890} height={662} />
    <img
      src="/img/editor-1440.webp"
      srcSet="/img/editor-800.webp 800w, /img/editor-1440.webp 1440w"
      sizes="(min-width: 1240px) 1176px, 94vw"
      width={1440}
      height={850}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  </picture>
);

export const PageHead = ({ title, children }: { title: string; children: ReactNode }) => (
  <header className="page-head">
    <div className="wrap">
      <h1>{title}</h1>
      {children}
    </div>
  </header>
);

export const Closing = ({ editor, title }: { editor: string; title: string }) => (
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

export const List = ({ items }: { items: ReactNode[] }) => (
  <ul>
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

/** What the beta cannot do. Features and Support both show it, so it is written once. */
export function limits({ newFeatures }: Site): string[] {
  return [
    ...(newFeatures
      ? ['Automatic captions understand English only.']
      : ['Every video is 1920 by 1080. Vertical and square videos are not here yet.', 'You cannot write or correct captions by hand.']),
    'The assistant can mishear names and accents. Read the captions before you post.',
    'The assistant cannot hear music or judge a performance. It works from the words, the timing and small still pictures.',
    'The assistant with AI is in the Windows app and needs a key. Testers get one from us.',
    'Projects stay on one computer. There is no cloud copy, and they do not move between the web editor and the Windows app.',
    'We have tested on one Windows 11 laptop so far. Try a copy of a long recording before you rely on it for paid work.',
    'There is no app for Mac, iPhone or Android.',
  ];
}

/** The real editor while the assistant works, recorded in the app. A phone gets an upright film with the small parts enlarged. */
export const EditorInUse = () => (
  <>
    <video className="use" data-loop muted loop playsInline controls preload="none" src="/film/use.mp4" poster="/film/use.webp" width={1440} height={850} aria-label="The editor in use: someone types make this good, allows each step, and the timeline fills with clips, captions, titles and music. Then the finished video plays." />
    <video className="use is-phone" data-loop muted loop playsInline controls preload="none" src="/film/use-phone.mp4" poster="/film/use-phone.webp" width={720} height={1280} aria-label="The editor in use: someone types make this good, allows each step, and the timeline fills with clips, captions, titles and music. Then the finished video plays." />
  </>
);
