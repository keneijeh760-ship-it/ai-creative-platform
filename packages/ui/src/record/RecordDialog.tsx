import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { FRAME_SHAPES, type FrameShapeId, frameShape } from '../../../media-local/src/frame-layout';
import { Button, Field, Icon, Notice, Select, Spinner, TextArea } from '../components/primitives';
import { shortDuration } from '../editor/composition';
import { describeError } from '../errors';
import { deviceLabel, deviceProblem, type Devices, listDevices, openDevices } from './devices';
import { DEVICE_GONE, startTake, stopStream, type Take, type TakeSource, mixSound } from './take';
import { type PrompterSettings, Teleprompter } from './Teleprompter';
import type { RecordingApi, SavedPart, ScreenChoice } from './types';

type Mode = 'camera' | 'screen';
type Phase = 'ready' | 'counting' | 'recording' | 'paused' | 'stopping' | 'review' | 'saving';

const COUNTDOWNS = [0, 3, 5, 10];
const SCRIPT = 'clipaide.script.';
/** A camera needs a moment to warm up. After this long something is wrong. */
const PICTURE_WAIT_MS = 15_000;

/** Shows a stream. The recording is made from the stream, so nothing done here to the picture ends up in the file. */
function LiveVideo({ stream, mirrored = false, fit, label, onPicture }: { stream: MediaStream; mirrored?: boolean; fit: 'cover' | 'contain'; label: string; onPicture: (stream: MediaStream) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    video.current!.srcObject = stream;
  }, [stream]);
  return <video ref={video} onLoadedData={() => onPicture(stream)} autoPlay muted playsInline aria-label={label} style={{ objectFit: fit, transform: mirrored ? 'scaleX(-1)' : undefined }} />;
}

/** Follows the loudness of the microphone, so that a dead one is noticed before the recording. */
function Level({ stream }: { stream: MediaStream }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (stream.getAudioTracks().length === 0) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(Math.max(...samples.map(Math.abs))))})`;
    }, 60);
    return () => {
      clearInterval(timer);
      void context.close().catch(() => undefined);
    };
  }, [stream]);
  return (
    <span className="ed-voiceover-level" aria-hidden="true">
      <span ref={bar} />
    </span>
  );
}

function ScreenPicker({ api, onChoose }: { api: RecordingApi; onChoose: (id: string) => void }) {
  const [found, setFound] = useState<ScreenChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setFound(null);
    setError(null);
    api.screens!().then(setFound, (reason: unknown) => setError(describeError(reason)));
  }, [api]);
  useEffect(load, [load]);
  if (error) return <Notice tone="error" action={<Button onClick={load}>Try again</Button>}>{error}</Notice>;
  if (!found) return <Spinner label="Looking for screens and windows" />;
  return (
    <div className="rec-screens">
      {(['screen', 'window'] as const).map((kind) => {
        const items = found.filter((item) => item.kind === kind);
        return items.length === 0 ? null : (
          <section key={kind} aria-label={kind === 'screen' ? 'Screens' : 'Windows'}>
            <h3>{kind === 'screen' ? 'Screens' : 'Windows'}</h3>
            <div>
              {items.map((item) => (
                <button key={item.id} type="button" onClick={() => onChoose(item.id)}>
                  {item.picture ? <img src={item.picture} alt="" /> : <Icon name="screen" size={28} />}
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      <Button variant="ghost" onClick={load}>
        Look again
      </Button>
    </div>
  );
}

function readScript(projectId: string): string {
  try {
    return localStorage.getItem(SCRIPT + projectId) ?? '';
  } catch {
    return '';
  }
}

export function RecordDialog({
  projectId,
  api,
  projectShape,
  inBrowser,
  onSaved,
  onClose,
}: {
  projectId: string;
  api: RecordingApi;
  projectShape: FrameShapeId;
  inBrowser: boolean;
  onSaved: (parts: SavedPart[]) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Mode>('camera');
  const [phase, setPhase] = useState<Phase>('ready');
  const [blocked, setBlocked] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [known, setKnown] = useState<Devices | null>(null);
  /** Empty is whichever the system uses. Null is none. */
  const [camera, setCamera] = useState('');
  const [microphone, setMicrophone] = useState<string | null>('');
  const [withCamera, setWithCamera] = useState(false);
  const [systemSound, setSystemSound] = useState(false);
  const [shape, setShape] = useState<FrameShapeId>(projectShape);
  const [cornerShape, setCornerShape] = useState<FrameShapeId>('1:1');
  const [countdown, setCountdown] = useState(3);
  const [mirrored, setMirrored] = useState(true);
  const [devices, setDevices] = useState<MediaStream | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  /** Streams that have given a picture. The browser writes nothing at all, not even sound, before the first one. */
  const [seen, setSeen] = useState<ReadonlySet<MediaStream>>(new Set());
  const [count, setCount] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [review, setReview] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [script, setScript] = useState<PrompterSettings>(() => ({ text: readScript(projectId), speed: 5, size: 32 }));
  const [beside, setBeside] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    let here = true;
    api.problem().then((reason) => here && setBlocked(reason), () => here && setBlocked(null));
    return () => {
      here = false;
    };
  }, [api]);

  // Camera and microphone are on only while this window needs them. The cleanup runs when it closes, for any reason.
  const wantsCamera = mode === 'camera' || withCamera;
  const keepDevices = phase !== 'review' && phase !== 'saving';
  const open = blocked === null && keepDevices && (wantsCamera || microphone !== null);
  useEffect(() => {
    if (!open) return;
    let here = true;
    let opened: MediaStream | null = null;
    setError(null);
    void (async () => {
      const before = await listDevices().catch(() => null);
      if (!here) return;
      setKnown(before);
      const sound = before && before.microphones.length === 0 ? null : microphone;
      if (!wantsCamera && sound === null) return;
      const stream = await openDevices({ camera: wantsCamera ? camera : null, microphone: sound, echo: mode === 'screen' && systemSound });
      if (!here) return stopStream(stream);
      opened = stream;
      setDevices(stream);
      // Names are only given once a device was allowed.
      const after = await listDevices().catch(() => before);
      if (here) setKnown(after);
    })().catch((reason: unknown) => here && setError(deviceProblem(reason, wantsCamera, inBrowser)));
    return () => {
      here = false;
      stopStream(opened);
      setDevices(null);
    };
  }, [open, wantsCamera, camera, microphone, mode, systemSound, inBrowser, attempt]);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.addEventListener) return;
    const look = () => void listDevices().then(setKnown, () => undefined);
    media.addEventListener('devicechange', look);
    return () => media.removeEventListener('devicechange', look);
  }, []);
  useEffect(() => () => stopStream(screen), [screen]);

  const running = useRef<Take | null>(null);
  /** The take that runs is being thrown away, so it must not come up for review. */
  const dropped = useRef(false);
  // Closing the editor in the middle ends the recording. What was written is offered when the project opens again.
  useEffect(() => () => running.current?.stop(), []);

  useEffect(() => {
    if (!devices) return;
    const gone = () => {
      if (running.current) return running.current.stop(DEVICE_GONE);
      // The one that is left goes off too.
      stopStream(devices);
      setDevices(null);
      setPhase((now) => (now === 'counting' ? 'ready' : now));
      setError(`${DEVICE_GONE} Connect it again, then try again.`);
    };
    // It can be gone before anybody listens, and no event comes then.
    if (devices.getTracks().some((track) => track.readyState === 'ended')) return gone();
    for (const track of devices.getTracks()) track.addEventListener('ended', gone);
    return () => devices.getTracks().forEach((track) => track.removeEventListener('ended', gone));
  }, [devices]);
  const cameraSeen = devices !== null && devices.getVideoTracks().length > 0 && seen.has(devices);
  const waiting = phase === 'ready' && devices !== null && devices.getVideoTracks().length > 0 && !cameraSeen && (mode === 'camera' || screen !== null);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      stopStream(devices);
      setDevices(null);
      setError('The camera gives no picture. Check that it is not covered or in use by another app, then try again.');
    }, PICTURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, devices]);
  const onPicture = useCallback((stream: MediaStream) => setSeen((before) => new Set(before).add(stream)), []);

  const chooseScreen = async (id?: string) => {
    setError(null);
    try {
      if (id !== undefined) await api.chooseScreen!(id, systemSound);
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { max: 2560 }, height: { max: 1600 }, frameRate: { ideal: 30, max: 30 } },
        audio: systemSound,
      });
      stream.getVideoTracks()[0]!.addEventListener('ended', () => setScreen((now) => (now === stream ? null : now)));
      setScreen(stream);
    } catch (reason) {
      if (reason instanceof Error && reason.name === 'NotAllowedError') setError('No screen or window was chosen.');
      else setError(describeError(reason));
    }
  };

  const begin = async () => {
    setError(null);
    dropped.current = false;
    const sources: TakeSource[] = [];
    let mix: ReturnType<typeof mixSound> | null = null;
    try {
      if (mode === 'camera') sources.push({ role: 'camera', stream: devices!, shape, sound: devices!.getAudioTracks().length > 0 });
      else {
        mix = mixSound([devices, screen]);
        const heard = (devices?.getAudioTracks().length ?? 0) + screen!.getAudioTracks().length > 0;
        sources.push({ role: 'screen', stream: new MediaStream([...screen!.getVideoTracks(), mix.track]), shape: null, sound: heard });
        // The voice is with the screen, so the small picture can be moved, cut or removed without losing a word.
        if (withCamera) sources.push({ role: 'camera', stream: new MediaStream([...devices!.getVideoTracks(), mix.track]), shape: cornerShape, sound: false });
      }
      const started = await startTake(api, projectId, sources);
      running.current = started;
      setTake(started);
      setSeconds(0);
      setPhase('recording');
      const problem = await started.ended;
      running.current = null;
      mix?.close();
      if (dropped.current) return;
      // Off at once, not when the review is ready.
      stopStream(devices);
      if (problem) setError(`The recording stopped. ${problem} What was recorded before that is kept.`);
      setReview(await api.preview(projectId, started.id, started.roles[0]!).catch(() => null));
      setPhase('review');
    } catch (reason) {
      mix?.close();
      setError(describeError(reason));
      setPhase('ready');
    }
  };
  const latest = useRef(begin);
  latest.current = begin;
  useEffect(() => {
    if (phase !== 'counting') return;
    if (count === 0) {
      setPhase('stopping');
      void latest.current();
      return;
    }
    const timer = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, count]);
  useEffect(() => {
    if (phase !== 'recording' || !take) return;
    const timer = setInterval(() => setSeconds(take.seconds()), 250);
    return () => clearInterval(timer);
  }, [phase, take]);

  const record = () => {
    setLeaving(false);
    setCount(countdown);
    setPhase('counting');
  };
  const drop = async () => {
    setReview(null);
    setLeaving(false);
    dropped.current = true;
    take?.stop();
    await take?.ended;
    if (take) await api.discard(projectId, take.id).catch(() => undefined);
    setTake(null);
  };
  /** Throws the take away and starts over, with everything still on. */
  const retake = async () => {
    await drop();
    setError(null);
    setPhase('ready');
  };
  const stop = () => {
    setPhase('stopping');
    take?.stop();
  };
  const keep = async () => {
    if (!take) return;
    setLeaving(false);
    setError(null);
    setPercent(0);
    setPhase('saving');
    const timer = setInterval(() => void api.progress(take.id).then(setPercent, () => undefined), 400);
    try {
      const parts = await api.finish(projectId, take.id);
      await onSaved(parts);
      onClose();
    } catch (reason) {
      setError(`${describeError(reason)} The recording is still here. Try again now, or when you open this project next time.`);
      setPhase('review');
    } finally {
      clearInterval(timer);
    }
  };
  const leave = () => {
    if (phase === 'saving' || phase === 'stopping') return;
    if (phase === 'counting') return setPhase('ready');
    if (take) return setLeaving(true);
    onClose();
  };

  const busy = phase !== 'ready';
  const ready = mode === 'camera' ? cameraSeen : screen !== null && seen.has(screen) && (!withCamera || cameraSeen);
  const active = phase === 'recording' || phase === 'paused';
  const showsWords = mode === 'camera' && script.text.trim() !== '' && phase !== 'review' && phase !== 'saving';
  const stageShape = frameShape(mode === 'camera' ? shape : '16:9')!;
  const words = showsWords ? <Teleprompter settings={script} running={phase === 'recording'} takeId={take?.id ?? null} /> : null;

  let picture: ReactNode;
  if (phase === 'review' || phase === 'saving') picture = review ? <video key={review} src={review} controls playsInline aria-label="Your recording" style={{ objectFit: mode === 'camera' ? 'cover' : 'contain' }} /> : null;
  else if (mode === 'camera') picture = devices && devices.getVideoTracks().length > 0 ? <LiveVideo stream={devices} mirrored={mirrored} fit="cover" label="Camera view" onPicture={onPicture} /> : error ? null : <Spinner label="Opening the camera" />;
  else if (screen)
    picture = (
      <>
        <LiveVideo stream={screen} fit="contain" label="Screen view" onPicture={onPicture} />
        {withCamera && devices && devices.getVideoTracks().length > 0 ? (
          <span className="rec-corner" style={{ aspectRatio: frameShape(cornerShape)!.width / frameShape(cornerShape)!.height }}>
            <LiveVideo stream={devices} mirrored={mirrored} fit="cover" label="Camera view" onPicture={onPicture} />
          </span>
        ) : null}
      </>
    );
  else
    picture = api.screens ? (
      <ScreenPicker api={api} onChoose={(id) => void chooseScreen(id)} />
    ) : (
      <Button variant="primary" onClick={() => void chooseScreen()}>
        <Icon name="screen" size={14} />
        Choose what to record
      </Button>
    );

  return (
    <dialog ref={dialog} className="modal rec-dialog" onCancel={(e) => (e.preventDefault(), leave())} aria-labelledby="record-title">
      <header>
        <h2 id="record-title">Record video</h2>
        <div className="ed-shelves" role="group" aria-label="What to record">
          {(['camera', 'screen'] as const).map((id) => (
            <button key={id} type="button" aria-pressed={mode === id} disabled={busy} onClick={() => (setMode(id), setError(null))}>
              <Icon name={id} size={16} />
              {id === 'camera' ? 'Camera' : 'Screen or window'}
            </button>
          ))}
        </div>
      </header>
      {blocked ? (
        <Notice tone="warning">{blocked}</Notice>
      ) : (
        <div className="rec-body">
          <div className="rec-view">
            <div className={`rec-stage${mode === 'screen' && !screen && !take ? ' is-open' : ''}`} style={{ aspectRatio: stageShape.width / stageShape.height, ['--shape' as string]: stageShape.width / stageShape.height }}>
              {picture}
              {beside ? null : words}
              {phase === 'counting' && count > 0 ? (
                <span className="rec-count" role="timer" aria-live="assertive">
                  {count}
                </span>
              ) : null}
            </div>
            {beside ? words : null}
          </div>
          <fieldset className="rec-settings" disabled={busy}>
            <legend className="rec-hidden">Settings</legend>
            {mode === 'screen' ? (
              <label className="rec-check">
                <input type="checkbox" checked={withCamera} onChange={(e) => setWithCamera(e.target.checked)} />
                Put my camera in a corner
              </label>
            ) : null}
            {wantsCamera ? (
              <Field label="Camera">
                {(id) => (
                  <Select id={id} value={camera} onChange={(e) => setCamera(e.target.value)}>
                    <option value="">Automatic</option>
                    {known?.cameras.filter((device) => device.deviceId).map((device, i) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {deviceLabel(device, i)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : null}
            <Field label="Microphone" hint={known && known.microphones.length === 0 ? 'No microphone was found, so your voice will not be recorded.' : microphone === null ? 'Your voice will not be recorded.' : undefined}>
              {(id) => (
                <Select id={id} value={microphone ?? 'none'} onChange={(e) => setMicrophone(e.target.value === 'none' ? null : e.target.value)}>
                  <option value="">Automatic</option>
                  {known?.microphones.filter((device) => device.deviceId && device.deviceId !== 'default').map((device, i) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {deviceLabel(device, i)}
                    </option>
                  ))}
                  <option value="none">No microphone</option>
                </Select>
              )}
            </Field>
            {devices && devices.getAudioTracks().length > 0 ? <Level stream={devices} /> : null}
            {mode === 'screen' ? <SystemSound api={api} on={systemSound} screen={screen} onChange={(on) => (setSystemSound(on), setScreen(null))} /> : null}
            {wantsCamera ? (
              <>
                <Field label={mode === 'camera' ? 'Shape' : 'Shape of the camera picture'}>
                  {(id) => (
                    <Select id={id} value={mode === 'camera' ? shape : cornerShape} onChange={(e) => (mode === 'camera' ? setShape : setCornerShape)(e.target.value as FrameShapeId)}>
                      {[...FRAME_SHAPES].sort((a, b) => Number(b.id === projectShape) - Number(a.id === projectShape)).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label} {item.id}
                          {item.id === projectShape ? ', like this project' : ''}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <label className="rec-check">
                  <input type="checkbox" checked={mirrored} onChange={(e) => setMirrored(e.target.checked)} />
                  Show me like a mirror
                </label>
                <p className="field-hint">Only this view is turned. The recording is not.</p>
              </>
            ) : null}
            <Field label="Countdown">
              {(id) => (
                <Select id={id} value={countdown} onChange={(e) => setCountdown(Number(e.target.value))}>
                  {COUNTDOWNS.map((value) => (
                    <option key={value} value={value}>
                      {value === 0 ? 'None' : `${value} seconds`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </fieldset>
          {mode === 'camera' ? (
            <section className="rec-script" aria-label="Words to read">
              <Field label="Words to read while you record" hint="They move over the view and are never in the recording.">
                {(id) => (
                  <TextArea
                    id={id}
                    rows={4}
                    value={script.text}
                    disabled={busy}
                    onChange={(e) => {
                      const text = e.target.value;
                      setScript((now) => ({ ...now, text }));
                      try {
                        localStorage.setItem(SCRIPT + projectId, text);
                      } catch {
                        // The words stay for as long as this window is open.
                      }
                    }}
                  />
                )}
              </Field>
              <label>
                Speed
                <input type="range" min={1} max={15} step={0.5} value={script.speed} onChange={(e) => setScript((now) => ({ ...now, speed: Number(e.target.value) }))} />
              </label>
              <label>
                Text size
                <input type="range" min={18} max={72} value={script.size} onChange={(e) => setScript((now) => ({ ...now, size: Number(e.target.value) }))} />
              </label>
              <label className="rec-check">
                <input type="checkbox" checked={beside} onChange={(e) => setBeside(e.target.checked)} />
                Beside the picture
              </label>
            </section>
          ) : null}
        </div>
      )}
      {error ? (
        <Notice tone="error" action={phase === 'ready' && !devices && blocked === null ? <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button> : undefined}>
          {error}
        </Notice>
      ) : null}
      <footer className="modal-footer rec-footer">
        <span className="rec-status" role="status">
          {active ? (
            <>
              <span className={phase === 'recording' ? 'ed-voiceover-dot' : 'rec-paused-dot'} aria-hidden="true" />
              {phase === 'recording' ? 'Recording' : 'Paused'}
            </>
          ) : phase === 'saving' ? (
            `Preparing the recording, ${percent}%`
          ) : phase === 'review' ? (
            'Keep this take, or record it again?'
          ) : (
            waiting ? 'Waiting for the picture of the camera' : 'Recordings stay on this device.'
          )}
        </span>
        {active ? <span className="ed-voiceover-time">{shortDuration(seconds)}</span> : null}
        {leaving ? (
          <>
            <Button variant="danger" onClick={() => void drop().then(onClose)}>
              Throw it away
            </Button>
            {phase === 'review' ? <Button onClick={onClose}>Decide when I open this project again</Button> : null}
            <Button variant="primary" onClick={() => setLeaving(false)}>
              Go back
            </Button>
          </>
        ) : phase === 'ready' ? (
          <>
            <Button variant="ghost" onClick={leave}>
              Close
            </Button>
            {mode === 'screen' && screen ? <Button onClick={() => setScreen(null)}>Choose another</Button> : null}
            <Button variant="primary" disabled={!ready || blocked !== null} onClick={record}>
              Record
            </Button>
          </>
        ) : phase === 'counting' ? (
          <Button onClick={() => setPhase('ready')}>Cancel</Button>
        ) : active ? (
          <>
            <Button variant="ghost" onClick={() => void retake()}>
              Start over
            </Button>
            <Button
              onClick={() => {
                if (phase === 'recording') take?.pause();
                else take?.resume();
                setPhase(phase === 'recording' ? 'paused' : 'recording');
              }}
            >
              {phase === 'recording' ? 'Pause' : 'Go on'}
            </Button>
            <Button variant="primary" onClick={stop}>
              Stop
            </Button>
          </>
        ) : phase === 'review' ? (
          <>
            <Button variant="ghost" onClick={leave}>
              Close
            </Button>
            <Button onClick={() => void retake()}>Record again</Button>
            <Button variant="primary" onClick={() => void keep()}>
              Keep and add to the timeline
            </Button>
          </>
        ) : (
          <Spinner label="Working" />
        )}
      </footer>
    </dialog>
  );
}

/** Says plainly whether the sound of the computer is going to be in the recording. */
function SystemSound({ api, on, screen, onChange }: { api: RecordingApi; on: boolean; screen: MediaStream | null; onChange: (on: boolean) => void }) {
  if (api.systemSound === 'no') return <p className="field-hint">The sound of the computer cannot be recorded here. Only your microphone is.</p>;
  const heard = (screen?.getAudioTracks().length ?? 0) > 0;
  return (
    <div>
      <label className="rec-check">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
        Record the sound of the computer
      </label>
      <p className="field-hint" data-testid="system-sound">
        {!on
          ? 'The sound of the computer is not recorded.'
          : screen
            ? heard
              ? 'The sound of the computer is recorded, together with your microphone.'
              : 'The sound of the computer is NOT recorded: the browser did not give it for this choice. Choose again and switch sound on in its window, or choose a tab.'
            : api.systemSound === 'ask'
              ? 'The browser asks for this too. Some browsers and windows give no sound.'
              : 'You will hear and record everything the computer plays.'}
      </p>
    </div>
  );
}
