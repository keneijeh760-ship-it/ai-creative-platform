/*
 * DRAFTS FOR A LAWYER. Nobody with legal training has read these pages. They describe what the software does on
 * 25 December 2026 and were written with the Nigeria Data Protection Act 2023, its 2025 directive (GAID) and customers
 * abroad in mind. A normal build leaves out every page without an approval date in `site.legal.approved`, and
 * `build:live` refuses to build. Questions for the lawyer are in docs/web/LAUNCH_CHECKLIST.md.
 */
import type { ReactNode } from 'react';
import type { LegalId, Site } from './config';
import { List, type Page, PageHead } from './parts';

/** A detail that only the owner can supply. `build:live` fails while one of these is left in a page. */
export const Missing = ({ children }: { children: string }) => <mark data-missing="">[To fill in: {children}]</mark>;

const Contact = ({ site }: { site: Site }) => (site.supportEmail ? <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a> : <Missing>support email</Missing>);

const Seller = ({ site: { legal, name } }: { site: Site }) =>
  legal.seller ? (
    <>
      {name} is sold by {legal.seller.legalName}, {legal.seller.registration ?? <Missing>registration number</Missing>}, {legal.seller.address}.
    </>
  ) : (
    <>
      {name} is sold by <Missing>legal name</Missing>, <Missing>registration number</Missing>, <Missing>business address</Missing>.
    </>
  );

function legalPage(id: LegalId, title: string, description: string, intro: string, body: (site: Site) => ReactNode): Page {
  return {
    id,
    title: `${title} | ClipAide`,
    description,
    script: 'plain',
    body: ({ site, drafts }) => {
      const approved = site.legal.approved[id];
      if (!approved && !drafts) {
        return (
          <PageHead title={title}>
            <p>This page is not published yet. A draft exists, but a lawyer has not approved it. We will not take any payment before it is here.</p>
            <div className="actions">
              <a className="button" href="/support/">
                Go to support
              </a>
            </div>
          </PageHead>
        );
      }
      return (
        <>
          <PageHead title={title}>
            <p>{intro}</p>
          </PageHead>
          <div className="wrap band prose">
            <p className="notice" role="note">
              {approved ? `In force from ${approved}.` : 'Draft for a lawyer. It has not been approved, it is not in force, and it must not be published.'}
            </p>
            {body(site)}
          </div>
        </>
      );
    },
  };
}

export const terms = legalPage(
  'terms',
  'Terms',
  'The terms for using ClipAide and for the paid plan with AI.',
  'What you can expect from us, and what we expect from you.',
  (site) => (
    <>
      <h2>Who we are</h2>
      <p>
        <Seller site={site} /> Write to us at <Contact site={site} />. In these terms, “we” means that seller and “you” means the person or business using the software.
      </p>
      <h2>This is a beta</h2>
      <p>
        The software is unfinished. It has faults, and features can change. <a href="/support/#limits">The support page</a> lists what it cannot do. Keep your original files and a copy of any finished video that matters to you.
      </p>
      <h2>The free editor</h2>
      <p>You may use the editor without paying, for private or paid work, and you do not need an account for it in the browser. The software itself still belongs to us. You may not sell it or present it as your own.</p>
      <h2>Your videos</h2>
      <p>Your footage, projects and exports stay yours. We do not claim any right to them. You are responsible for having permission to use the footage, music, pictures and voices in them.</p>
      <h2>The paid plan</h2>
      <p>
        The paid plan adds AI features. It costs {site.price ?? <Missing>price and period</Missing>} and includes {site.aiAllowance ?? <Missing>limit on AI use</Missing>}. When you reach the limit, AI stops until the next period and you are not charged more.
      </p>
      <p>
        {site.renewal === 'automatic' ? (
          'The plan renews at the end of each period, and your payment method is charged again, until you cancel. You can cancel at any time, and the plan then runs to the end of the period you paid for.'
        ) : site.renewal === 'manual' ? (
          'The plan ends after the period you paid for. It does not renew by itself.'
        ) : (
          <Missing>whether the plan renews by itself, and how to cancel</Missing>
        )}{' '}
        If we change the price, we will tell you by email before it applies to you, and you can leave before then.
      </p>
      <p>
        {site.legal.paymentCompany} takes the payment. Its own terms apply to that step. Our <a href="/refunds/">refund policy</a> says when you get your money back.
      </p>
      <p>You must be at least 18 to buy the plan. If the plan ends, the editor and the projects on your computer keep working.</p>
      <h2>AI features</h2>
      <List
        items={[
          'AI makes mistakes. It can cut good speech, write wrong captions or stop half way. Check the result before you publish it.',
          'An agent acts on what you allow. If you let it work without asking, it can make many changes before you look. Use folders that hold copies.',
          <>
            To answer you, the software sends some of your content to other companies. The <a href="/privacy/">privacy page</a> says what and to whom. Do not send material that you are not allowed to share.
          </>,
          'Do not use AI features to break the law, to deceive people about who said or did something, or to harm others. The rules of the AI companies apply too.',
          'Other people can get similar results from similar requests, so we cannot promise that the wording an AI writes is unique.',
        ]}
      />
      <h2>Fair use of the service</h2>
      <p>Do not share your paid access, get around its limits or attack the servers behind it. We may pause AI access when that happens or when a cost or security problem forces us to. We will tell you why, and refund the unused part if you did nothing wrong.</p>
      <h2>If we stop the service</h2>
      <p>If we end the paid plan, we will tell you by email first and refund the part you have paid for and cannot use. The editor may stop getting updates.</p>
      <h2>What we are responsible for</h2>
      <p>
        We will provide the service with reasonable care. Because this is a beta, we do not promise that it is free of faults or always available. As far as the law allows, we are not responsible for lost income, and what we owe you in total is limited to what you paid us in the 12 months before the problem.
      </p>
      <p>
        Nothing here removes rights that the law gives you as a consumer, such as those in Nigeria&apos;s Federal Competition and Consumer Protection Act 2018, or limits responsibility that cannot be limited by law.
      </p>
      <h2>Software from others</h2>
      <p>The software contains parts made by others under their own licences, and those licences apply to those parts. The app includes a list of them.</p>
      <h2>Law and disputes</h2>
      <p>
        Write to us first, so we can try to fix the problem. The law of the Federal Republic of Nigeria applies, and its courts can hear a dispute. If you live in another country and buy as a consumer, you keep the protection of the consumer laws there, and you may be able to go to a court there.
      </p>
      <h2>Changes to these terms</h2>
      <p>We will put a new date on this page when it changes. If you have a paid plan and a change makes your position worse, we will email you first, and you can cancel and get the unused part back.</p>
    </>
  ),
);

export const refunds = legalPage(
  'refunds',
  'Refund policy',
  'When you can get your money back for the ClipAide paid plan, and how to ask.',
  'The editor is free, so this page is about the paid plan with AI.',
  (site) => {
    const { refundDays, paymentCompany } = site.legal;
    return (
      <>
        <h2>If you change your mind</h2>
        <p>
          Ask within {refundDays ?? <Missing>number of days</Missing>} days of your first payment and you get all of it back. You do not need a reason, and it does not matter whether you used the AI features.
        </p>
        <h2>If something is wrong</h2>
        <p>Whatever the date, you get your money back when:</p>
        <List
          items={[
            'you were charged twice, or the wrong amount',
            'you were charged after you cancelled',
            'you paid and the AI features did not start working, and we could not fix that',
            'the AI features were down for a large part of a period. You get back the share you could not use.',
            'we end the plan. You get back the part you have not used.',
          ]}
        />
        <h2>What we do not refund</h2>
        <p>After the first days, we do not refund a period only because the AI features were not used or because a cut was not to your taste. This never takes away the rights described below.</p>
        <h2>How to ask</h2>
        <p>
          Write to <Contact site={site} /> from the email address you paid with. Give the date and the amount, or the payment reference. Never send your card number.
        </p>
        <p>
          We pay back through {paymentCompany}, to the card or account you paid with. Your bank can take several working days to show it. If you paid in another currency, your bank&apos;s rate may differ between the two days. If we say no, we will tell you why.
        </p>
        <h2>Stopping the plan</h2>
        <p>
          {site.renewal === 'automatic' ? (
            <>
              You can cancel at any time by writing to <Contact site={site} />. No further payment is taken, and AI works until the end of the period you paid for.
            </>
          ) : site.renewal === 'manual' ? (
            'The plan does not renew by itself, so you have nothing to cancel. It ends when the period does.'
          ) : (
            <Missing>whether the plan renews by itself, and how to cancel</Missing>
          )}
        </p>
        <h2>Your rights by law</h2>
        <p>
          This policy adds to the law and does not replace it. In Nigeria, the Federal Competition and Consumer Protection Act 2018 protects you when a service is not of proper quality, and you can complain to the Federal Competition and Consumer Protection Commission. Consumers in the European Union and the United
          Kingdom usually have 14 days to cancel an online purchase. Other countries have their own rules, and those rights apply to you too.
        </p>
      </>
    );
  },
);

const PURPOSES: [string, string, string][] = [
  ['Run the AI features you asked for', 'Request, timeline, names, and the text and pictures described above', 'To carry out our contract with you, and your permission for each kind of content the app asks about'],
  ['Give you the plan you paid for', 'Email address, plan, payment reference, dates', 'To carry out our contract with you'],
  ['Keep to the limit on AI use', 'Amount and time of AI use', 'To carry out our contract with you'],
  ['Stop abuse and attacks', 'IP address, times of requests', 'Our legitimate interest in a safe service'],
  ['Keep accounts and pay tax', 'Payment records', 'The law requires it'],
  ['Answer your email', 'What you write to us', 'Our legitimate interest in helping you, or the steps before a contract'],
];

export const privacy = legalPage(
  'privacy',
  'Privacy policy',
  'What ClipAide keeps on your computer, what it sends when you use AI, who receives it, and your rights.',
  'Your video files stay on your computer. When you use AI, some text and small still pictures go to other companies. This page says exactly which.',
  (site) => {
    const { legal, aiCompanies } = site;
    return (
      <>
        <h2>Who is responsible</h2>
        <p>
          <Seller site={site} /> We decide how the personal data on this page is used. Write to <Contact site={site} /> about anything here.
        </p>

        <h2>What stays on your computer</h2>
        <h3>In the web editor</h3>
        <p>
          The editor copies an imported file into storage that belongs to this site inside your browser. Very large files can stay where they are if your browser allows it. Projects, undo history, thumbnails and unsaved exports are kept in the same storage. The editor cannot send them anywhere, because the page blocks connections to other addresses. Its assistant runs inside the page and uses no AI.
        </p>
        <h3>In the Windows app</h3>
        <p>
          Projects are kept in a folder on your computer, and your media stays where it is. Speech is turned into text on your computer, and the text is kept there. In voice mode the microphone is on only while the app shows that it is listening, and the recording is deleted as soon as it is written down. The app also keeps a record there of what agents did and what AI cost. We cannot see any of this.
        </p>

        <h2>What is sent when you use AI</h2>
        <p>Nothing is sent to an AI company until you make a request with AI on. Then these go out:</p>
        <List
          items={[
            'What you typed or said, as text',
            'The timeline: tracks, clips, their times and settings',
            'Names of clips and files, and names inside a folder when an agent looks in it. A name can contain personal details.',
            'With the assistant: small still pictures taken from your clips. They can show faces.',
            'With agents: the words spoken in a clip and the text of a file, after you allow it. You can allow it once, for one task or always for a folder.',
            'With agents: the results of earlier steps in the same task',
          ]}
        />
        <p>Whole video files and sound files are not sent. If you choose an AI model that runs on your own computer, nothing is sent at all.</p>
        <p>
          The receivers are {aiCompanies.join(', ')}. We ask for them only with a setting that shuts out companies that train their AI on what customers send. They may keep requests for a time under their own policies, for example to look for abuse.
        </p>
        {legal.serverChecked ? (
          <p>
            Requests pass through our server. It counts your use and does not keep what you sent. It keeps the answer of the AI for up to 25 minutes, encrypted with your own licence key, so that it can be sent again when a connection drops. Then the answer is deleted.
          </p>
        ) : (
          <p>
            <Missing>what our own server keeps, once it is finished and checked</Missing>
          </p>
        )}
        <p>To stop this, do not use the AI features. The editor works fully without them. To take back a permission, open Agents in the app and remove the folder or the rule. What was already sent cannot be called back from there, but you can ask us to have it deleted where that is possible.</p>

        <h2>Other people in your footage</h2>
        <p>Videos show other people and record their voices. If you send such content to AI, tell them and get their permission where the law asks for it. Take special care with children, health and religion. If you edit for a client or a company, you decide about that data and we handle it for you.</p>

        <h2>Your plan and payments</h2>
        <p>
          If you subscribe, we keep your email address, your plan, its dates, the payment reference and how much AI you used. {legal.paymentCompany} takes the payment and receives your card or bank details. We never see the full card number.
        </p>

        <h2>This website</h2>
        <p>
          These pages set no cookies, use no analytics or advertising and load nothing from other companies. The company that hosts the site, {legal.hostingCompany ?? <Missing>hosting company</Missing>}, receives your IP address and browser details when you load a page and may keep them in its logs.
        </p>

        <h2>Why we use personal data</h2>
        <div className="table" role="region" aria-label="Why we use personal data" tabIndex={0}>
          <table className="is-reasons">
            <thead>
              <tr>
                <th scope="col">Purpose</th>
                <th scope="col">Data</th>
                <th scope="col">Legal ground</th>
              </tr>
            </thead>
            <tbody>
              {PURPOSES.map(([purpose, data, ground]) => (
                <tr key={purpose}>
                  <th scope="row">{purpose}</th>
                  <td>{data}</td>
                  <td>{ground}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>We do not sell personal data, send advertising or use your content to train AI. No decision with legal or similar effects on you is made by a computer alone.</p>

        <h2>Data that leaves Nigeria</h2>
        <p>
          The AI companies are in the United States, and the hosting company may use servers in several countries. When you use AI from Nigeria, your data is therefore sent abroad. We do this because your request cannot be answered without it, and under the data protection terms of those companies. Laws there may protect you less
          than the Nigeria Data Protection Act does.
        </p>

        <h2>How long we keep it</h2>
        {legal.retention ? (
          <dl>
            <dt>Account and plan</dt>
            <dd>{legal.retention.account}</dd>
            <dt>Payment records</dt>
            <dd>{legal.retention.payments}</dd>
            <dt>Amount of AI use</dt>
            <dd>{legal.retention.aiUse}</dd>
            <dt>Support email</dt>
            <dd>{legal.retention.support}</dd>
          </dl>
        ) : (
          <p>
            <Missing>how long accounts, payment records, AI use and support email are kept</Missing>
          </p>
        )}
        <p>What is on your computer stays until you delete it. Delete a project in the project list, or clear this site&apos;s data in your browser to remove everything from the web editor.</p>

        <h2>Your rights</h2>
        <p>
          You can ask us what we hold about you and for a copy, in a common format. You can ask us to correct it, delete it, limit its use or pass it on, and you can object to a use or take back your permission at any time. Write to <Contact site={site} />. It is free. We may ask for proof that the data is yours.
        </p>
        <p>
          You can complain to the Nigeria Data Protection Commission. If you live in the European Union, the United Kingdom or another place with its own privacy law, you have the rights of that law too, and you can complain to the authority there.
        </p>

        <h2>Children</h2>
        <p>The paid plan and the AI features are for people of 18 and over. We do not knowingly keep data about children who use the software. If a child has sent us data, write to us and we will delete it.</p>

        <h2>If something goes wrong</h2>
        <p>We limit who can reach the records we hold, and data is encrypted on its way to our servers and to the companies above. If a leak puts you at risk, we will tell the Commission within 72 hours of finding out, and tell you at once when the risk to you is high.</p>

        <h2>Changes</h2>
        <p>We will put a new date on this page when it changes. If a change affects what is sent or who receives it, we will tell people with a paid plan by email before it starts.</p>
      </>
    );
  },
);
