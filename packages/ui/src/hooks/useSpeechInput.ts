import { useCallback, useEffect, useRef, useState } from 'react';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export type MicState = 'idle' | 'listening' | 'processing' | 'unsupported' | 'error';

export interface SpeechInputOptions {
  lang?: string;
  continuous?: boolean;
  /** Called exactly once for each phrase the recogniser has settled on. */
  onFinalTranscript?: (text: string) => void;
}

interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: { transcript: string };
}

interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

/** How long the recogniser may take to finish after `stop` before it is dropped. */
const STOP_TIMEOUT_MS = 5000;

const SERVICE_UNAVAILABLE = 'The speech service is not available in this app. Type your request instead.';
const ERROR_MESSAGES: Record<string, string> = {
  network: SERVICE_UNAVAILABLE,
  'service-not-allowed': SERVICE_UNAVAILABLE,
  'not-allowed': 'Microphone access is blocked. Allow it in your system settings and try again.',
  'audio-capture': 'No microphone was found. Connect one and try again.',
  'no-speech': 'No speech was heard. Try again.',
  'language-not-supported': 'Speech recognition does not support this language.',
};

function recognitionConstructor(): (new () => Recognition) | undefined {
  if (typeof window === 'undefined') return undefined;
  const scope = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

function detach(recognition: Recognition): void {
  recognition.onresult = recognition.onerror = recognition.onstart = recognition.onend = null;
  try {
    recognition.abort();
  } catch {
    // Already stopped.
  }
}

/** Dictation through the browser's speech recognition. Every error leaves it ready for another `start`. */
export function useSpeechInput(options: SpeechInputOptions = {}) {
  const [isSupported] = useState(() => recognitionConstructor() !== undefined);
  const [permissionState, setPermissionState] = useState<MicPermissionState>(isSupported ? 'prompt' : 'unsupported');
  const [micState, setMicState] = useState<MicState>(isSupported ? 'idle' : 'unsupported');
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(options);
  latest.current = options;
  const active = useRef<Recognition | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const release = useCallback(() => {
    clearTimeout(stopTimer.current);
    const recognition = active.current;
    active.current = null;
    if (recognition) detach(recognition);
    setInterimTranscript('');
  }, []);

  useEffect(() => release, [release]);

  const start = useCallback(async () => {
    const Constructor = recognitionConstructor();
    if (!Constructor || active.current) return;
    const recognition = new Constructor();
    recognition.continuous = latest.current.continuous ?? false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = latest.current.lang ?? (navigator.language || 'en-US');

    const fail = (message: string) => {
      release();
      setError(message);
      setMicState('error');
    };
    let settled = 0;
    recognition.onstart = () => setPermissionState('granted');
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = Math.min(event.resultIndex, settled); i < event.results.length; i++) {
        const result = event.results[i]!;
        const text = result[0]?.transcript ?? '';
        if (!result.isFinal) {
          interim += text;
        } else if (i >= settled) {
          settled = i + 1;
          const phrase = text.trim();
          if (!phrase) continue;
          setTranscript((before) => `${before} ${phrase}`.trim());
          latest.current.onFinalTranscript?.(phrase);
        }
      }
      setInterimTranscript(interim.trim());
    };
    recognition.onerror = ({ error: code }) => {
      if (code === 'not-allowed') setPermissionState('denied');
      if (code === 'aborted') return;
      fail(ERROR_MESSAGES[code] ?? 'Voice input stopped unexpectedly. Try again.');
    };
    recognition.onend = () => {
      release();
      setMicState('idle');
    };

    active.current = recognition;
    setError(null);
    setTranscript('');
    setInterimTranscript('');
    setMicState('listening');
    try {
      recognition.start();
    } catch {
      fail('Voice input could not start. Try again.');
    }
  }, [release]);

  /** Ends listening and keeps what was said: the last phrase still arrives. */
  const stop = useCallback(() => {
    const recognition = active.current;
    if (!recognition) return;
    setMicState('processing');
    clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => {
      release();
      setMicState('idle');
    }, STOP_TIMEOUT_MS);
    recognition.stop();
  }, [release]);

  /** Ends listening and drops anything not settled yet. */
  const abort = useCallback(() => {
    if (!active.current) return;
    release();
    setMicState('idle');
  }, [release]);

  const clear = useCallback(() => {
    setTranscript('');
    setInterimTranscript('');
    setError(null);
    setMicState((before) => (before === 'error' ? 'idle' : before));
  }, []);

  const toggle = useCallback(async () => {
    if (active.current) stop();
    else await start();
  }, [start, stop]);

  return {
    isSupported,
    permissionState,
    isListening: micState === 'listening',
    transcript,
    interimTranscript,
    micState,
    error,
    start,
    stop,
    abort,
    clear,
    toggle,
  };
}
