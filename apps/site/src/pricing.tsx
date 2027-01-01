import { checkoutOpen } from './config';
import { List, Open, type Page, PageHead } from './parts';

export const pricing: Page = {
  id: 'pricing',
  title: 'Pricing | ClipAide',
  description: 'The ClipAide editor is free, with no watermark. One paid plan adds AI, because AI costs money each time it runs.',
  script: 'plain',
  body: ({ site, editor }) => {
    const open = checkoutOpen(site);
    return (
      <>
        <PageHead title="Editing is free. AI is paid.">
          <p>Your computer does the editing, so it costs us almost nothing. AI costs money each time it runs, so it has a price.</p>
        </PageHead>

        <div className="wrap band plans">
          <section aria-labelledby="free-title">
            <h2 id="free-title">Free</h2>
            <p className="price">N0</p>
            <Open to={editor} />
            <List
              items={[
                'The whole editor, in your browser',
                'MP4 export with no watermark and no set length limit',
                'The assistant with built-in rules, such as “close the gaps” and “remove the silences”',
                'No account and no trial that runs out',
                site.windows ? 'The Windows app, without AI' : 'The Windows app without AI, when it is ready',
              ]}
            />
          </section>
          <section aria-labelledby="ai-title">
            <h2 id="ai-title">With AI</h2>
            <p className="price">{site.price ?? 'Price to be announced'}</p>
            {open ? (
              <a className="button" href={site.checkoutUrl!}>
                Subscribe
              </a>
            ) : (
              <p className="notice">The beta is not open for payment yet. Testers get a free key.</p>
            )}
            <List
              items={[
                'Everything in Free',
                'Agents in the Windows app that plan a job, do the steps and report back',
                'An assistant that understands requests in your own words',
                site.aiAllowance ? `AI use up to a limit: ${site.aiAllowance}` : 'AI use up to a monthly limit, which we will state here with the price',
              ]}
            />
            <p>
              <a href="/how-it-works/">See how agents work</a>, and what they get wrong.
            </p>
          </section>
        </div>

        <section className="mist" aria-labelledby="before-title">
          <div className="wrap band">
            <h2 id="before-title">{open ? 'Before you pay' : 'What we have settled so far'}</h2>
            <div className="columns is-pairs">
              <section>
                <h3>If you stop paying</h3>
                <p>AI switches off. Editing, export and every project you made keep working, because they never depended on the plan.</p>
              </section>
              <section>
                <h3>When you reach the limit</h3>
                <p>The app tells you, and says when AI comes back. You can wait, or buy extra credits when they are on sale. Nothing is charged unless you buy it.</p>
              </section>
              <section>
                <h3>Renewal</h3>
                <p>
                  {site.renewal === 'automatic'
                    ? 'The plan renews at the end of each period until you cancel. After you cancel, it runs to the end of the period you paid for.'
                    : site.renewal === 'manual'
                      ? 'The plan does not renew by itself. It ends after the period you paid for, unless you pay again.'
                      : 'We have not decided whether the plan renews by itself. This page will say so before anyone can pay.'}
                </p>
              </section>
              <section>
                <h3>Refunds and terms</h3>
                <p>
                  Read the <a href="/refunds/">refund policy</a> and the <a href="/terms/">terms</a> before you pay. This is a beta, so <a href="/support/#limits">see what it cannot do</a> too.
                </p>
              </section>
            </div>
          </div>
        </section>
      </>
    );
  },
};
