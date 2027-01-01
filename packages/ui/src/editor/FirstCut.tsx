import { type CSSProperties, useId, useState } from 'react';
import type { FirstCutChoices } from '../../../media-local/src/first-cut';
import { Button, Modal, Notice, Spinner } from '../components/primitives';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import { useSpeechFirst } from '../setup/useSpeechFirst';
import { IconButton } from './controls';
import { type FirstCut, requestText } from './useFirstCut';

const NOT_SET_UP = 'No captions, because speech recognition is not set up';

/** The one big button between the picture and the timeline. */
export function FirstCutBar({ cut }: { cut: FirstCut }) {
  if (cut.agentDone)
    return (
      <div className="fc-bar" role="region" aria-label="First cut">
        <span>The assistant finished. Everything it did can be changed.</span>
        <Button onClick={() => void cut.undoAll()}>Undo all</Button>
        <IconButton icon="close" size={14} label="Keep it and hide this" onClick={cut.dismiss} />
      </div>
    );
  if (!cut.offered) return null;
  return (
    <div className="fc-bar" role="region" aria-label="First cut">
      <span>Recorded yourself talking? Start with a finished cut and change what you like.</span>
      <Button variant="primary" onClick={() => cut.open()}>
        Make my first cut
      </Button>
      <IconButton icon="close" size={14} label="Hide this" onClick={cut.dismiss} />
    </div>
  );
}

export function FirstCutDialog({ cut, withoutAsking }: { cut: FirstCut; withoutAsking: () => boolean }) {
  const { state } = cut;
  switch (state.step) {
    case 'closed':
      return null;
    case 'choose':
      return <Choose cut={cut} failed={state.failed} wanted={state.wanted} withoutAsking={withoutAsking} />;
    case 'working':
      return (
        <Modal title="Making your first cut" onClose={cut.cancel} footer={<Button onClick={cut.cancel}>Cancel</Button>}>
          <p role="status">
            <Spinner label="Working" /> {state.doing}
            {state.progress === null ? '' : `, ${Math.round(state.progress)}%`}
          </p>
          {state.progress === null ? null : (
            <div className="ex-progress">
              <div role="progressbar" aria-label={state.doing} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.progress)} style={{ '--progress': state.progress / 100 } as CSSProperties} />
            </div>
          )}
        </Modal>
      );
    case 'problem':
      return (
        <Modal title="First cut" onClose={cut.close} footer={<Button onClick={cut.close}>Close</Button>}>
          <p role="alert">{state.text}</p>
        </Modal>
      );
    case 'done':
      return (
        <Modal
          title={state.changed ? 'Your first cut is ready' : 'Nothing was changed'}
          onClose={cut.close}
          footer={
            <>
              {state.changed ? <Button onClick={() => void cut.undoAll()}>Undo all</Button> : null}
              <Button variant="primary" onClick={cut.close}>
                {state.changed ? 'Keep it' : 'Close'}
              </Button>
            </>
          }
        >
          <ul className="fc-list" aria-label="What was done">
            {state.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {state.changed ? <p className="ed-hint">You can change every part on the timeline.</p> : null}
        </Modal>
      );
  }
}

type Part = 'pauses' | 'captions' | 'zooms' | 'music';
const CHOICES: { id: Part; label: string; hint: string }[] = [
  { id: 'pauses', label: 'Remove pauses', hint: 'Cuts out the quiet parts between sentences' },
  { id: 'captions', label: 'Captions', hint: 'Shows what is said, small and plain. English only' },
  { id: 'zooms', label: 'Zooms', hint: 'Moves in a little on some pieces' },
  { id: 'music', label: 'Quiet music', hint: 'One calm track, well under the voice' },
];

function Choose({ cut, failed, wanted, withoutAsking }: { cut: FirstCut; failed: string | null; wanted: string; withoutAsking: () => boolean }) {
  const [picked, setPicked] = useState<FirstCutChoices>({ pauses: true, captions: true, zooms: true, music: true });
  const [videoId, setVideoId] = useState(cut.videoId);
  const [wish, setWish] = useState(wanted);
  const [settingUp, setSettingUp] = useState(false);
  const [starting, setStarting] = useState(false);
  const speechFirst = useSpeechFirst();
  const videoField = useId();
  const wishField = useId();
  const missing: Partial<Record<keyof FirstCutChoices, string>> = {
    ...(cut.speech === 'never' ? { captions: 'Not available in the browser yet. The Windows app can make them. Here you can open a caption file (SRT) under Captions' } : {}),
    ...(cut.canAddMusic ? {} : { music: 'Not available here' }),
  };
  const choices: FirstCutChoices = { ...picked, captions: picked.captions && !missing.captions, music: picked.music && !missing.music };
  const any = Object.values(choices).some(Boolean);
  const go = (captions: boolean) => void cut.make({ ...choices, captions }, videoId, choices.captions && !captions ? NOT_SET_UP : null);
  const start = () => {
    if (choices.captions && cut.speech === 'missing') setSettingUp(true);
    else go(choices.captions);
  };
  const agentName = cut.ai === 'test' ? 'the test model' : 'AI';
  const offersAgent = cut.ai !== null && !failed;
  if (speechFirst.dialog) return speechFirst.dialog;
  if (settingUp)
    return (
      <SpeechSetupDialog
        onClose={() => {
          setSettingUp(false);
          // It may have finished before the window was closed.
          void cut.checkSpeech().then(({ data }) => go(data?.ready === true));
        }}
        onReady={() => {
          setSettingUp(false);
          go(true);
        }}
      />
    );
  return (
    <Modal
      title="Make my first cut"
      onClose={cut.close}
      footer={
        <>
          <Button variant="ghost" onClick={cut.close}>
            Cancel
          </Button>
          <Button variant={offersAgent ? undefined : 'primary'} disabled={!any || starting || cut.speech === 'asking'} onClick={start}>
            {cut.ai !== null || failed ? 'Make the cut without AI' : 'Make the cut'}
          </Button>
          {offersAgent ? (
            <Button
              variant="primary"
              disabled={!any || starting}
              onClick={() => {
                setStarting(true);
                void speechFirst
                  .ask()
                  .then((goOn) => goOn && cut.withAgent(requestText(choices, wish), withoutAsking()))
                  .finally(() => setStarting(false));
              }}
            >
              {`Let ${agentName} make it`}
            </Button>
          ) : null}
        </>
      }
    >
      {failed ? <Notice tone="error">{`The assistant could not make the cut. ${failed}`}</Notice> : null}
      {cut.videos.length > 1 ? (
        <div className="ed-row">
          <label htmlFor={videoField}>Video</label>
          <select id={videoField} className="ed-select" value={videoId ?? ''} onChange={(e) => setVideoId(e.target.value)}>
            {cut.videos.map((video) => (
              <option key={video.id} value={video.id}>
                {video.fileName}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <fieldset className="ed-fieldset fc-choices">
        <legend className="sr-only">What to do</legend>
        {CHOICES.map(({ id, label, hint }) => (
          <label key={id} className="ed-check">
            <input type="checkbox" aria-label={label} checked={choices[id]} disabled={Boolean(missing[id])} onChange={(e) => setPicked({ ...picked, [id]: e.target.checked })} />
            <span>
              {label}
              <small>{missing[id] ?? hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {offersAgent ? (
        <div className="fc-wish">
          <label htmlFor={wishField}>Anything it should know? (optional)</label>
          <textarea id={wishField} rows={2} maxLength={1000} value={wish} placeholder="For example: keep it under a minute, for TikTok" onChange={(e) => setWish(e.target.value)} />
          <p className="ed-hint">{cut.ai === 'test' ? 'This is a test model, not AI.' : 'The AI reads what is said and decides what stays. Your video stays on this computer.'}</p>
        </div>
      ) : null}
      {cut.speech === 'missing' && choices.captions ? <p className="ed-hint">Captions need speech recognition, which is not set up yet. You are asked first, and you can skip it.</p> : null}
      <p className="ed-hint">One Undo takes the whole cut back.{cut.ai === null ? ' It is made by fixed rules, not by AI.' : ''}</p>
    </Modal>
  );
}
