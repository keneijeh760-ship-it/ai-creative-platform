import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeWav, MAX_RECORDING_SECONDS, RECORDING_RATE } from '../../../media-local/src/wav';
import { silencePreview, wakeAudio } from '../editor/audioOutput';
import type { PlaybackClock } from '../editor/playback';
import { microphoneProblem } from './microphone';

export type VoiceoverState = 'idle' | 'opening' | 'recording' | 'saving' | 'unsaved';
export type SaveVoiceover = (data: Uint8Array<ArrayBuffer>, startSeconds: number, seconds: number) => Promise<void>;

/** Quieter than this from start to end is a microphone that is switched off, not a voice. */
const NOTHING_HEARD = 0.002;

async function toWav(recording: Blob): Promise<{ data: Uint8Array<ArrayBuffer>; seconds: number; peak: number }> {
  const sound = await new OfflineAudioContext(1, 1, RECORDING_RATE).decodeAudioData(await recording.arrayBuffer());
  // A microphone is one channel, whatever the browser made of it.
  const samples = sound.getChannelData(0).subarray(0, MAX_RECORDING_SECONDS * RECORDING_RATE);
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  return { data: encodeWav([samples], RECORDING_RATE), seconds: samples.length / RECORDING_RATE, peak };
}

/**
 * Records a voice while the video plays without sound, so that the speakers do not end up in the recording. The
 * microphone opens when recording starts and closes when it ends, and at no other time.
 */
export function useVoiceover({ clock, inBrowser, save }: { clock: PlaybackClock; inBrowser: boolean; save: SaveVoiceover }) {
  const [state, setState] = useState<VoiceoverState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const latest = useRef(save);
  latest.current = save;
  const active = useRef<{ stop: (keep: boolean) => void } | null>(null);
  const unsaved = useRef<Parameters<SaveVoiceover> | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  useEffect(() => () => active.current?.stop(false), []);

  const store = useCallback(async (recording: Parameters<SaveVoiceover>) => {
    setState('saving');
    try {
      await latest.current(...recording);
      unsaved.current = null;
      setState('idle');
    } catch (reason) {
      unsaved.current = recording;
      setError(reason instanceof Error ? reason.message : 'The recording could not be saved.');
      setState('unsaved');
    }
  }, []);

  const start = useCallback(async () => {
    if (active.current || unsaved.current) return;
    let kept: boolean | null = null;
    let close: () => void = () => undefined;
    const run = {
      stop: (keep: boolean) => {
        kept ??= keep;
        close();
      },
    };
    active.current = run;
    setError(null);
    setState('opening');
    clock.pause();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false } });
      const parts: Blob[] = [];
      const type = ['audio/webm;codecs=opus', 'audio/mp4', ''].find((item) => !item || MediaRecorder.isTypeSupported(item));
      const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 192_000 });
      recorder.ondataavailable = ({ data }) => parts.push(data);
      const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
      const sound = new AudioContext();
      const analyser = sound.createAnalyser();
      analyser.fftSize = 1024;
      sound.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const levels = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = Math.max(...samples.map(Math.abs));
        if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(level))})`;
      }, 60);
      const limit = setTimeout(() => run.stop(true), MAX_RECORDING_SECONDS * 1000);
      // Pausing the video also ends the recording: the voice would no longer fit the picture. The end of the video does not.
      let followed = false;
      const unfollow = clock.subscribeState(() => {
        if (followed && !clock.getState().playing && clock.getTime() < clock.getDuration() - 0.05) run.stop(true);
      });
      // Unplugging the microphone keeps what was said so far.
      stream.getTracks().forEach((track) => (track.onended = () => run.stop(true)));
      close = () => {
        close = () => undefined;
        clearInterval(levels);
        clearTimeout(limit);
        unfollow();
        if (recorder.state === 'recording') recorder.stop();
        stream.getTracks().forEach((track) => track.stop());
        void sound.close().catch(() => undefined);
        clock.pause();
        silencePreview(false);
      };
      if (kept !== null) {
        close();
        return;
      }
      const from = clock.getTime();
      const begun = new Promise<void>((resolve) => (recorder.onstart = () => resolve()));
      recorder.start();
      await begun;
      if (kept === null) {
        silencePreview(true);
        if (from < clock.getDuration() - 0.05) {
          wakeAudio();
          clock.play();
          followed = true;
        }
        setStartedAt(Date.now());
        setState('recording');
      }
      await ended;
      close();
      if (!kept) return;
      setState('saving');
      const { data, seconds, peak } = await toWav(new Blob(parts, { type: recorder.mimeType }));
      clock.seek(from);
      if (peak < NOTHING_HEARD) {
        setError('Nothing was heard. Check that the right microphone is connected and switched on.');
        setState('idle');
        return;
      }
      await store([data, from, seconds]);
    } catch (reason) {
      close();
      setError(microphoneProblem(reason, inBrowser));
      setState('idle');
    } finally {
      active.current = null;
      if (!kept) setState((now) => (now === 'opening' || now === 'recording' ? 'idle' : now));
    }
  }, [clock, inBrowser, store]);

  return {
    state,
    error,
    startedAt,
    /** Put this on an element to have its width follow the loudness. */
    meter,
    start: useCallback((): void => {
      void start();
    }, [start]),
    stop: useCallback(() => active.current?.stop(true), []),
    discard: useCallback(() => {
      active.current?.stop(false);
      unsaved.current = null;
      setError(null);
      setState((now) => (now === 'unsaved' ? 'idle' : now));
    }, []),
    retry: useCallback((): void => {
      if (unsaved.current) void store(unsaved.current);
    }, [store]),
  };
}
export type Voiceover = ReturnType<typeof useVoiceover>;
