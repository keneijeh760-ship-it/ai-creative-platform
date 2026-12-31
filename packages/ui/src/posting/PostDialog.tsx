import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, useState } from 'react';
import { missingFrom, PLATFORM_NAMES, POST_LIMITS } from '../../../media-local/src/post-rules';
import { Button, Field, Modal, Notice, Select, Spinner, TextArea, TextInput } from '../components/primitives';
import { describeError } from '../errors';
import type { LocalRenderJobView } from '../platform';
import type { PostChoices, PostingAccount, PostingApi, PostingPage, PostingView, PostJobView, PostPlatform, PostRequest } from './types';

const POSTING_QUERY = ['posting'];
/** The post on its way. It goes on when the dialog is closed, and is shown again when that opens. */
const SENT_QUERY = [...POSTING_QUERY, 'sent'];

/** The button beside "Save MP4". Not there when the service has no direct posting. */
export function PostExport({ api, job }: { api: PostingApi; job: LocalRenderJobView }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({ queryKey: POSTING_QUERY, queryFn: () => api.get(), staleTime: 60_000 });
  if (!data || !(data.offered || data.accounts.some((account) => account.name))) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>Post it</Button>
      {open ? <PostDialog api={api} view={data} job={job} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PostDialog({ api, view, job, onClose }: { api: PostingApi; view: PostingView; job: LocalRenderJobView; onClose: () => void }) {
  const queryClient = useQueryClient();
  const accounts = view.accounts.filter((account) => account.offered || account.name);
  const [platform, setPlatform] = useState<PostPlatform | null>(accounts.find((account) => account.name && !account.reconnect)?.platform ?? accounts[0]?.platform ?? null);
  const { data: sent = null } = useQuery<PostJobView | null>({ queryKey: SENT_QUERY, queryFn: () => null, enabled: false, initialData: null, gcTime: Infinity });
  const setSent = (next: PostJobView | null) => queryClient.setQueryData(SENT_QUERY, next);
  const change = useMutation({
    mutationFn: (work: () => Promise<PostingView>) => work(),
    onSuccess: (next) => queryClient.setQueryData(POSTING_QUERY, next),
    onError: () => queryClient.invalidateQueries({ queryKey: POSTING_QUERY }),
  });
  const close = () => {
    if (change.isPending) void api.cancelConnect();
    onClose();
  };
  const account = accounts.find((item) => item.platform === platform);
  const progress = useQuery({
    queryKey: [...POSTING_QUERY, 'job', sent?.id],
    queryFn: () => api.job(sent!.id),
    enabled: sent !== null,
    initialData: sent,
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data && (state.data.state === 'sending' || state.data.state === 'processing') ? 500 : false),
  });

  if (sent) return <Sent api={api} job={progress.data ?? sent} onAgain={() => setSent(null)} onClose={(over) => (over && setSent(null), onClose())} />;
  const usable = view.allowed && account?.offered && account.name && !account.reconnect;
  return (
    <Modal title="Post it" onClose={close} footer={usable ? null : <Button onClick={close}>Close</Button>}>
      {view.problem ? <Notice tone="info">{view.problem}</Notice> : null}
      {accounts.length > 0 ? (
        <div className="po-places" role="group" aria-label="Where to post">
          {accounts.map((item) => (
            <button key={item.platform} type="button" aria-pressed={item.platform === platform} disabled={change.isPending} onClick={() => (change.reset(), setPlatform(item.platform))}>
              <strong>{PLATFORM_NAMES[item.platform]}</strong>
              <span>{item.reconnect ? 'Connect again' : (item.name ?? 'Not connected')}</span>
            </button>
          ))}
        </div>
      ) : null}
      {change.error ? <Notice tone="error">{describeError(change.error)}</Notice> : null}
      {account ? <Account key={account.platform} api={api} account={account} allowed={view.allowed} busy={change.isPending} onChange={(work) => change.mutate(work)} /> : null}
      {usable ? <PostForm key={`${account.platform} ${account.name}`} api={api} platform={account.platform} job={job} onSent={setSent} onClose={close} /> : null}
    </Modal>
  );
}

function PageLink({ api, page, children }: { api: PostingApi; page: PostingPage; children: string }) {
  return (
    <button type="button" className="po-link" onClick={() => void api.openPage(page)}>
      {children}
    </button>
  );
}

function Account({ api, account, allowed, busy, onChange }: { api: PostingApi; account: PostingAccount; allowed: boolean; busy: boolean; onChange: (work: () => Promise<PostingView>) => void }) {
  const { platform } = account;
  const name = PLATFORM_NAMES[platform];
  const connected = account.name && !account.reconnect;
  return (
    <div className="po-account">
      {busy ? (
        <>
          <p role="status">Waiting for {name}. If a page opened in your browser, finish there and come back.</p>
          <Button onClick={() => void api.cancelConnect()}>Stop waiting</Button>
        </>
      ) : (
        <>
          <p>
            {connected ? (
              <>
                Posting as <strong>{account.name}</strong>
              </>
            ) : account.reconnect ? (
              `The sign-in to ${name} has run out.`
            ) : platform === 'instagram' ? (
              'You sign in on the page of Facebook. Instagram needs a business or creator account that is linked to a Facebook Page.'
            ) : (
              `You sign in on the page of ${name}. ClipAide never sees your password, and the sign-in stays on this computer.`
            )}
          </p>
          {connected || !allowed || !account.offered ? null : (
            <Button variant="primary" onClick={() => onChange(() => api.connect(platform))}>
              Connect {name}
            </Button>
          )}
          {account.name ? (
            <Button variant="ghost" onClick={() => onChange(() => api.disconnect(platform))}>
              Disconnect
            </Button>
          ) : null}
        </>
      )}
      {platform === 'youtube' ? (
        <p className="field-hint">
          Posting uses YouTube's services. <PageLink api={api} page="youtube-terms">YouTube Terms of Service</PageLink> <PageLink api={api} page="google-privacy">Google Privacy Policy</PageLink>
        </p>
      ) : null}
    </div>
  );
}

function Tick({ label, checked, disabled, hint, onChange }: { label: string; checked: boolean; disabled?: boolean; hint?: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="po-tick" data-off={disabled || undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

function PostForm({ api, platform, job, onSent, onClose }: { api: PostingApi; platform: PostPlatform; job: LocalRenderJobView; onSent: (job: PostJobView) => void; onClose: () => void }) {
  const queryClient = useQueryClient();
  // Asked each time the form opens, because the account decides what is possible.
  const choices = useQuery({
    queryKey: [...POSTING_QUERY, 'choices', platform, job.id],
    queryFn: async () => {
      try {
        return await api.choices(platform, job.id);
      } catch (error) {
        void queryClient.invalidateQueries({ queryKey: POSTING_QUERY, exact: true });
        throw error;
      }
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (choices.data) return <Form api={api} choices={choices.data} job={job} onSent={onSent} onClose={onClose} />;
  return (
    <>
      {choices.isError ? <Notice tone="error" action={<Button onClick={() => void choices.refetch()}>Try again</Button>}>{describeError(choices.error)}</Notice> : <Spinner label="Asking what this account can do" />}
      <div className="po-actions">
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </>
  );
}

function Form({ api, choices, job, onSent, onClose }: { api: PostingApi; choices: PostChoices; job: LocalRenderJobView; onSent: (job: PostJobView) => void; onClose: () => void }) {
  const { platform } = choices;
  const name = PLATFORM_NAMES[platform];
  // Nothing is chosen for the user: not who can see it, and not what others may do with it.
  const [request, setRequest] = useState<PostRequest>({
    platform,
    accountId: choices.accountId,
    title: '',
    text: '',
    privacy: choices.privacy.length === 1 ? choices.privacy[0]!.id : '',
    comments: false,
    duet: false,
    stitch: false,
    yourBrand: false,
    paidPartnership: false,
    madeForKids: null,
    madeWithAi: false,
  });
  const [brand, setBrand] = useState(false);
  const post = useMutation({ mutationFn: () => api.post(job.id, request), onSuccess: onSent });
  const change = (part: Partial<PostRequest>) => setRequest((current) => ({ ...current, ...part }));
  const missing = missingFrom(request, choices, brand);
  const limit = POST_LIMITS[platform];
  const onlyYou = platform === 'tiktok' && request.privacy === 'SELF_ONLY';
  return (
    <form
      className="po-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!missing && !post.isPending) post.mutate();
      }}
    >
      {choices.problem ? <Notice tone="warning">{choices.problem}</Notice> : null}
      <div className="po-top">
        {job.previewUrl ? <video src={job.previewUrl} controls preload="metadata" aria-label="The video that will be posted" /> : null}
        <div>
          {platform === 'youtube' ? (
            <Field label="Title">{(id) => <TextInput id={id} value={request.title} maxLength={limit.title} onChange={(event) => change({ title: event.target.value })} />}</Field>
          ) : null}
          <Field label={platform === 'youtube' ? 'Description' : 'Caption'} hint={`${request.text.length} of ${limit.text}`}>
            {(id) => <TextArea id={id} rows={4} value={request.text} maxLength={limit.text} onChange={(event) => change({ text: event.target.value })} />}
          </Field>
        </div>
      </div>
      {choices.privacy.length > 1 ? (
        <Field label="Who can see it">
          {(id) => (
            <Select id={id} value={request.privacy} onChange={(event) => change({ privacy: event.target.value })}>
              <option value="" disabled>
                Choose
              </option>
              {choices.privacy.map((item) => (
                <option key={item.id} value={item.id} disabled={item.id === 'SELF_ONLY' && platform === 'tiktok' && request.paidPartnership}>
                  {item.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <p>Who can see it: {choices.privacy[0]?.label}</p>
      )}
      {platform === 'tiktok' ? (
        <fieldset>
          <legend>Others may</legend>
          <Tick label="Comment" checked={request.comments} disabled={!choices.comments} hint={choices.comments ? undefined : 'Switched off in your TikTok settings'} onChange={(comments) => change({ comments })} />
          <Tick label="Duet" checked={request.duet} disabled={!choices.duet} hint={choices.duet ? undefined : 'Switched off in your TikTok settings'} onChange={(duet) => change({ duet })} />
          <Tick label="Stitch" checked={request.stitch} disabled={!choices.stitch} hint={choices.stitch ? undefined : 'Switched off in your TikTok settings'} onChange={(stitch) => change({ stitch })} />
        </fieldset>
      ) : null}
      {platform === 'youtube' ? (
        <fieldset>
          <legend>Is the video made for kids?</legend>
          <label className="po-tick">
            <input type="radio" name="kids" checked={request.madeForKids === true} onChange={() => change({ madeForKids: true })} />
            <span>Yes, it is made for kids</span>
          </label>
          <label className="po-tick">
            <input type="radio" name="kids" checked={request.madeForKids === false} onChange={() => change({ madeForKids: false })} />
            <span>No, it is not made for kids</span>
          </label>
        </fieldset>
      ) : null}
      <fieldset>
        <legend>About the video</legend>
        <Tick label="It shows realistic things made with AI" checked={request.madeWithAi} onChange={(madeWithAi) => change({ madeWithAi })} />
        {platform === 'tiktok' ? (
          <>
            <Tick label="It promotes a brand, a product or a service" checked={brand} onChange={(on) => (setBrand(on), change({ yourBrand: false, paidPartnership: false }))} />
            {brand ? (
              <div className="po-brand">
                <Tick label="Your brand" hint="You promote yourself or your own business." checked={request.yourBrand} onChange={(yourBrand) => change({ yourBrand })} />
                <Tick
                  label="Branded content"
                  hint={onlyYou ? 'Branded content visibility cannot be set to private.' : 'Somebody else pays you or gives you something for it.'}
                  disabled={onlyYou}
                  checked={request.paidPartnership}
                  onChange={(paidPartnership) => change({ paidPartnership })}
                />
                <p className="field-hint">
                  {request.paidPartnership
                    ? "Your photo/video will be labeled as 'Paid partnership'."
                    : request.yourBrand
                      ? "Your photo/video will be labeled as 'Promotional content'."
                      : 'You need to indicate if your content promotes yourself, a third party, or both.'}
                </p>
              </div>
            ) : null}
          </>
        ) : platform === 'youtube' ? (
          <Tick label="Somebody paid for something in it" checked={request.paidPartnership} onChange={(paidPartnership) => change({ paidPartnership })} />
        ) : (
          <p className="field-hint">If somebody paid for the video, add the paid partnership label in the Instagram app after posting.</p>
        )}
      </fieldset>
      <p className="po-consent">
        {platform === 'tiktok' ? (
          <>
            By posting, you agree to TikTok's{' '}
            {request.paidPartnership ? (
              <>
                <PageLink api={api} page="tiktok-brands">Branded Content Policy</PageLink> and{' '}
              </>
            ) : null}
            <PageLink api={api} page="tiktok-music">Music Usage Confirmation</PageLink>.
          </>
        ) : platform === 'youtube' ? (
          <>
            By posting, you confirm that the video follows the <PageLink api={api} page="youtube-terms">YouTube Terms of Service</PageLink>.
          </>
        ) : (
          <>
            By posting, you confirm that the video follows the <PageLink api={api} page="instagram-terms">Instagram Terms of Use</PageLink>.
          </>
        )}
      </p>
      {post.error ? <Notice tone="error">{describeError(post.error)}</Notice> : null}
      <div className="po-actions">
        <span role="status">{choices.problem ? '' : missing}</span>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" variant="primary" disabled={missing !== null} busy={post.isPending}>
          Post to {name}
        </Button>
      </div>
    </form>
  );
}

function Sent({ api, job, onAgain, onClose }: { api: PostingApi; job: PostJobView; onAgain: () => void; onClose: (over: boolean) => void }) {
  const name = PLATFORM_NAMES[job.platform];
  const over = job.state === 'done' || job.state === 'failed' || job.state === 'cancelled';
  return (
    <Modal
      title={`Post to ${name}`}
      onClose={() => onClose(over)}
      footer={
        <>
          {job.state === 'sending' ? <Button onClick={() => void api.cancel(job.id)}>Cancel</Button> : null}
          {over ? <Button onClick={onAgain}>{job.state === 'done' ? 'Post somewhere else' : 'Back'}</Button> : null}
          {job.hasPage ? <Button onClick={() => void api.openPost(job.id)}>Open the post</Button> : null}
          <Button variant="primary" onClick={() => onClose(over)}>
            {over ? 'Close' : 'Keep working'}
          </Button>
        </>
      }
    >
      <p>
        Account: <strong>{job.accountName}</strong>
      </p>
      {over ? (
        <Notice tone={job.state === 'done' ? 'success' : job.state === 'failed' ? 'error' : 'info'}>
          {job.state === 'done' ? `Posted to ${name}. ` : ''}
          {job.message}
        </Notice>
      ) : (
        <div className="ex-progress">
          <div role="progressbar" aria-label="Sending the video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress} style={{ '--progress': job.progress / 100 } as CSSProperties} />
          <span role="status">{job.state === 'sending' ? 'Sending the video. Keep ClipAide open.' : `${name} is working on the video. This can take a few minutes. Keep ClipAide open.`}</span>
          <span className="ed-timecode">{job.progress}%</span>
        </div>
      )}
    </Modal>
  );
}
