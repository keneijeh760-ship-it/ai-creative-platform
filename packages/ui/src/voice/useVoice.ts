import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../errors';
import { useSession } from '../session';
import { EndOfSpeech } from './voiceCommand';

export type VoiceState = 'idle' | 'listening' | 'writing';

const STEP_MS = 100;

function microphoneProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError')
    return 'Windows does not let this app use the microphone. Allow it under Settings, Privacy and security, Microphone.';
  if (name === 'NotFoundError') return 'No microphone was found. Connect one and try again.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app.';
  return describeError(error);
}

/**
 * Records one spoken phrase and has it written down on this computer. It stops by itself when the speaker stops.
 * The recording is never kept and never leaves the computer.
 */
export function useVoice(onHeard: (text: string) => void) {
  const speech = useSession().platform.captions?.speech;
  const hear = speech?.hear;
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const meter = useRef<HTMLSpanElement>(null);
  const latest = useRef(onHeard);
  latest.current = onHeard;
  /** Ends the running recording. `keep` has it written down. */
  const active = useRef<{ end: (keep: boolean) => void } | null>(null);

  const cancel = useCallback(() => {
    active.current?.end(false);
    active.current = null;
    setState('idle');
  }, []);
  useEffect(() => () => active.current?.end(false), []);

  /** False when nothing was heard or it failed, so that a conversation can end. `quiet` leaves plain silence without a message. */
  const start = useCallback(
    async (quiet = false): Promise<boolean> => {
      if (!hear || !speech || active.current) return true;
      let live = true;
      let release: () => void = () => undefined;
      let recorder: MediaRecorder | null = null;
      const run = {
        end: (keep: boolean) => {
          if (!keep) live = false;
          if (recorder?.state === 'recording') recorder.stop();
          release();
        },
      };
      active.current = run;
      const finish = (problem: string | null): false => {
        if (active.current !== run) return false;
        active.current = null;
        setError(problem);
        setState('idle');
        return false;
      };
      setError(null);
      setState('listening');
      try {
        if (!(await speech.status()).ready) {
          if (live) setNeedsSetup(true);
          return finish(null);
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const sound = new AudioContext();
        release = () => {
          clearInterval(timer);
          stream.getTracks().forEach((track) => track.stop());
          void sound.close().catch(() => undefined);
          release = () => undefined;
        };
        let timer: ReturnType<typeof setInterval> | undefined = undefined;
        if (!live) {
          release();
          return true;
        }
        const analyser = sound.createAnalyser();
        analyser.fftSize = 2048;
        sound.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const parts: Blob[] = [];
        recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
        recorder.ondataavailable = ({ data }) => parts.push(data);
        const recorded = new Promise<void>((resolve) => (recorder!.onstop = () => resolve()));
        let nothing = false;
        const end = new EndOfSpeech();
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const level = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
          if (meter.current) meter.current.style.transform = `scale(${0.6 + Math.min(1, level * 8) * 0.8})`;
          const result = end.next(level, STEP_MS);
          nothing = result === 'nothing';
          if (result !== 'listen') run.end(true);
        }, STEP_MS);
        recorder.start();
        await recorded;
        release();
        if (!live) return true;
        if (nothing) return finish(quiet ? null : 'No speech was heard.');
        setState('writing');
        const text = (await hear(new Uint8Array(await new Blob(parts).arrayBuffer()))).trim();
        if (!live) return true;
        finish(text ? null : 'No words were understood. Try again, closer to the microphone.');
        if (text) latest.current(text);
        return Boolean(text);
      } catch (reason) {
        release();
        return live ? finish(microphoneProblem(reason)) : true;
      }
    },
    [hear, speech],
  );

  return {
    /** False where the host cannot write down speech, such as a browser. */
    available: Boolean(hear),
    state,
    error,
    clearError: useCallback(() => setError(null), []),
    needsSetup,
    closeSetup: useCallback(() => setNeedsSetup(false), []),
    /** Put this on an element to have its size follow the loudness. */
    meter,
    start,
    /** Finish now, without waiting for the pause. */
    done: useCallback(() => active.current?.end(true), []),
    cancel,
  };
}
