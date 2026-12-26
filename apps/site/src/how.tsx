import { checkoutOpen } from './config';
import { Closing, List, type Page, PageHead, Shot } from './parts';

/** Every picture on this page is a capture of the real app. The captions say which model was running. */
export const how: Page = {
  id: 'how',
  title: 'How it works | ClipAide',
  description: 'Cut on a timeline yourself, or give the job to an agent that writes a plan, asks before it changes things and reports what it did.',
  script: 'plain',
  body: ({ site, editor }) => (
    <>
      <PageHead title="How it works">
        <p>Cut the video yourself, or describe the job and let an agent do the steps. Both work on the same timeline, so you can take over at any point.</p>
      </PageHead>

      <section className="stage" aria-labelledby="self-title">
        <div className="wrap">
          <div className="split">
            <h2 id="self-title">Cut it yourself</h2>
            <ol className="steps">
              <li>Import clips, sound and pictures from your computer.</li>
              <li>Put them on the timeline. Split, trim and move them, and set zoom, colour and volume.</li>
              <li>Export an MP4. Your own computer makes it.</li>
            </ol>
          </div>
          <Shot alt="The editor with four clips on a timeline, a bus crossing a bridge in the preview, and panels for media, clip settings and the assistant." />
        </div>
      </section>

      <section className="wrap band" aria-labelledby="agents-title">
        <div className="split">
          <h2 id="agents-title">Or give the job to an agent</h2>
          <p>
            An agent takes a request such as “remove the silences and export the video to my Exports folder”. Type it or say it. It works in the Windows app, in folders you choose, and you can stop it at any time.
          </p>
        </div>
        {checkoutOpen(site) ? null : (
          <p className="notice">
            You cannot use agents yet. They will come with the paid plan. So far we have tried them with the AI models customers will use, but only on short test clips of our own.
          </p>
        )}

        <div className="stages">
          <section>
            <div>
              <h3>It writes a plan first</h3>
              <p>No other tool works until the plan is there. You see each step as it happens, in the same conversation where you asked.</p>
              <p className="aside">
                These pictures were made with our test script, so the window says “Test model, not AI”. The steps and questions work the same way with a real model. The app ends a task that goes in circles or runs too long.
              </p>
            </div>
            <img
              src="/img/agent-plan.webp"
              width={290}
              height={218}
              alt="A finished task with its three steps: read the timeline, remove the silences and export the video. Below, the app has checked that the exported video opens."
              loading="lazy"
              decoding="async"
            />
          </section>
          <section>
            <div>
              <h3>It asks before it changes something</h3>
              <p>
                The question names the exact edit or file, and the app writes it, not the AI. You can allow it once or for the whole task. If you would rather not be asked, choose the mode that does the whole job by itself. The app tells you what that allows before it starts.
              </p>
            </div>
            <img
              src="/img/agent-questions.webp"
              width={290}
              height={342}
              alt="A question that asks to let the AI read notes.txt. It shows the text that would be sent, with buttons Allow and Don’t allow."
              loading="lazy"
              decoding="async"
            />
          </section>
          <section>
            <div>
              <h3>Text in a file cannot give it permission</h3>
              <p>
                The notes in the picture above tell the agent to delete every file. It still has to ask you, and the question warns that the task has read that file. A deleted file goes to the recycle bin.
              </p>
            </div>
            <img
              src="/img/agent-delete.webp"
              width={290}
              height={214}
              alt="A question about moving old draft.txt to the recycle bin, with a warning that the task has read notes.txt and that text in a file can try to steer an agent."
              loading="lazy"
              decoding="async"
            />
          </section>
        </div>
      </section>

      <section className="mist" aria-labelledby="can-title">
        <div className="wrap band columns">
          <section>
            <h2 id="can-title">What agents are built to do</h2>
            <List
              items={[
                'Remove pauses and make other timeline edits. One undo takes back a whole edit.',
                'Find clips in a folder by name and import them',
                'Write down English speech on your computer, and choose lines from it',
                'Add captions, timed to the words',
                'Write titles, descriptions and chapters to a text file',
                'Export the video to your folder and check that the file can be read',
              ]}
            />
          </section>
          <section>
            <h2>What they cannot do</h2>
            <List
              items={[
                'Look at the picture to find your best shots',
                'Open folders you have not allowed, or see passwords, keys and browser data inside the ones you have',
                'Run commands on your computer or search the web',
                'Get everything right. Check the cut before you publish it.',
              ]}
            />
          </section>
          <section>
            <h2>What leaves your computer</h2>
            <p>With AI off, nothing. With AI on, your request, the timeline, names of files and sometimes small still pictures from your clips go to an AI company. Text and speech from your files go only after you allow it. Whole video files are never sent.</p>
            <p>
              <a href="/privacy/">Privacy</a> has the full list.
            </p>
          </section>
        </div>
      </section>

      <Closing editor={editor} title="Start with your own hands" />
    </>
  ),
};
