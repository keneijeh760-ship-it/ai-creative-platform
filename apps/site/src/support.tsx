import type { ReactNode } from 'react';
import type { Site } from './config';
import { limits, List, type Page, PageHead } from './parts';

const REPORT = `What I was doing:

What I expected:

What happened instead (copy the message if there was one):

Web editor or Windows app, and which browser or version:

Kind of file, such as MP4 from an iPhone, and its length:
`;

const questions = (site: Site): [string, ReactNode][] => [
  ['Is my video uploaded?', 'No. Import, editing and export happen on your computer. When AI is part of the paid plan, it will send text and sometimes small still pictures, never the whole video. The privacy page has the list.'],
  ['Do I need an account?', 'Not for the web editor. There is no sign in.'],
  ['Can I edit on my phone?', 'Not comfortably. The timeline needs a wide window and a mouse or trackpad. You can open the editor on a phone, but it warns you first.'],
  ['Which browsers work?', 'We have tested Edge, Chrome and Firefox on Windows. Safari has not been tested.'],
  ['Does it work without internet?', 'Once the page is open, importing, editing and exporting need no connection. You need one to open or reload the page, and for AI.'],
  ['Is there a watermark or a length limit?', 'There is no watermark and no set limit. Free disk space and memory decide how long a video your computer can handle.'],
  ['Where did my project go?', 'Projects in the web editor belong to one browser on one computer. Look in the browser you used before. If its site data was cleared, the project is gone, but your original files are untouched.'],
  ['Why will my phone clip not import?', 'Your browser may not be able to read it. That happens with some H.265 recordings, which newer phones make by default. Set the phone camera to its most compatible format, or convert the clip to H.264 first.'],
  ['Does it use AI?', 'The web editor does not. Its assistant follows built-in rules and shows you each change before you apply it. Agents in the Windows app use AI and are part of the paid plan, which is not free.'],
  ...(site.newFeatures
    ? ([
        ['Can I make a vertical video?', 'Yes. Choose vertical, square or wide for the project.'],
        ['Can I correct the captions?', 'Yes. You can change the words after the app has written them down.'],
      ] as [string, ReactNode][])
    : ([['Can I make a vertical video?', 'Not yet. Every project is 1920 by 1080.']] as [string, ReactNode][])),
  ...(site.windows ? [] : ([['When is the Windows app coming?', 'We do not have a date. It needs a tested installer first.']] as [string, ReactNode][])),
];

export const support: Page = {
  id: 'support',
  title: 'Support | Creative Studio',
  description: 'How to report a problem with Creative Studio, what the beta cannot do, and answers about uploads, browsers, files and projects.',
  script: 'plain',
  body: ({ site }) => {
    const mail = site.supportEmail;
    return (
      <>
        <PageHead title="Support">
          {mail ? (
            <>
              <p>
                Write to <a href={`mailto:${mail}`}>{mail}</a>. A person reads it{site.replyTime ? ` and answers ${site.replyTime}` : ''}.
              </p>
              <div className="actions">
                <a className="button" href={`mailto:${mail}?subject=${encodeURIComponent('Problem with Creative Studio')}&body=${encodeURIComponent(REPORT)}`}>
                  Report a problem
                </a>
              </div>
            </>
          ) : (
            <p>There is no support address yet. It will be here before the beta opens. Until then, the answers below cover what we know.</p>
          )}
        </PageHead>

        <div className="wrap band columns">
          <section id="report">
            <h2>How to report a problem</h2>
            <p>These details save a round of questions:</p>
            <List
              items={[
                'What you did, what you expected and what happened',
                'The message on the screen, word for word or as a picture',
                'Web editor or Windows app, and the name of your browser',
                'The kind of file and its length, such as “MP4 from an iPhone, 12 minutes”',
              ]}
            />
            <p>Look at a screenshot before you send it, because it can show file names and faces. Never send a password or card number. We will not ask for them.</p>
          </section>
          <section id="limits">
            <h2>What the beta cannot do</h2>
            <List items={limits(site)} />
          </section>
        </div>

        <section className="mist" aria-labelledby="questions-title">
          <div className="wrap band">
            <h2 id="questions-title">Common questions</h2>
            <div className="faq">
              {questions(site).map(([question, answer]) => (
                <section key={question}>
                  <h3>{question}</h3>
                  <p>{answer}</p>
                </section>
              ))}
            </div>
          </div>
        </section>
      </>
    );
  },
};
