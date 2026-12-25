import { useCallback, useEffect, useRef, useState } from 'react';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export type MicState = 'idle' | 'listening' | 'processing' | 'unsupported' | 'error';

export interface StartOptions {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
  silenceTimeout?: number;
}

export interface SpeechEngine {
  isSupported: boolean;
  permissionState: MicPermissionState;
  requestPermission: () => Promise<MicPermissionState>;
  start: (options?: StartOptions) => Promise<void>;
  stop: () => void;
  abort: () => void;
  onResult: (cb: (text: string, isFinal: boolean) => void) => void;
  onError: (cb: (err: string) => void) => void;
  onStart: (cb: () => void) => void;
  onEnd: (cb: () => void) => void;
}

const SpeechRecognitionCtor =
  typeof window !== 'undefined'
    ? (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognition;
        webkitSpeechRecognition?: new () => SpeechRecognition;
      }).SpeechRecognition ||
      (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognition;
        webkitSpeechRecognition?: new () => SpeechRecognition;
      }).webkitSpeechRecognition
    : undefined;

interface SpeechRecognitionResultItem {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  [index: number]: SpeechRecognitionResultItem;
  length: number;
}

interface SpeechRecognitionResultList {
  [index: number]: SpeechRecognitionResult;
  length: number;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function createWebSpeechEngine(): SpeechEngine | null {
  if (!SpeechRecognitionCtor) return null;

  let recognition: SpeechRecognition | null = null;
  let resultCb: ((text: string, isFinal: boolean) => void) | null = null;
  let errorCb: ((err: string) => void) | null = null;
  let startCb: (() => void) | null = null;
  let endCb: (() => void) | null = null;

  const init = () => {
    const r = new SpeechRecognitionCtor();
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.lang = navigator.language || 'en-US';

    r.onresult = (event: SpeechRecognitionEvent) => {
      if (!resultCb) return;
      let finalText = '';
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        const text = Array.from(result)
          .map((alt) => alt.transcript)
          .join('');
        if (result.isFinal) finalText += text;
        else interimText += text;
      }
      if (finalText) resultCb(finalText, true);
      else if (interimText) resultCb(interimText, false);
    };

    r.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (!errorCb) return;
      errorCb(event.error);
    };

    r.onstart = () => {
      if (startCb) startCb();
    };

    r.onend = () => {
      if (endCb) endCb();
    };

    recognition = r;
  };

  init();

  return {
    get isSupported() {
      return true;
    },
    get permissionState(): MicPermissionState {
      // Web Speech API doesn't expose permission state directly; assume prompt until tried
      return 'prompt';
    },
    requestPermission: async () => {
      try {
        recognition!.start();
        recognition!.stop();
        return 'granted';
      } catch {
        return 'denied';
      }
    },
    start: async (options?: StartOptions) => {
      if (!recognition) return;
      if (options?.lang) recognition.lang = options.lang;
      if (options?.continuous !== undefined) recognition.continuous = options.continuous;
      if (options?.interimResults !== undefined) recognition.interimResults = options.interimResults;
      if (options?.maxAlternatives !== undefined) recognition.maxAlternatives = options.maxAlternatives;
      recognition.start();
    },
    stop: () => {
      recognition?.stop();
    },
    abort: () => {
      recognition?.abort?.();
      recognition = null;
      init();
    },
    onResult: (cb) => {
      resultCb = cb;
    },
    onError: (cb) => {
      errorCb = cb;
    },
    onStart: (cb) => {
      startCb = cb;
    },
    onEnd: (cb) => {
      endCb = cb;
    },
  };
}

export function useSpeechInput(options?: StartOptions) {
  const [isSupported, setIsSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<MicPermissionState>('prompt');
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [micState, setMicState] = useState<MicState>('idle');

  const engineRef = useRef<SpeechEngine | null>(null);
  const transcriptRef = useRef('');

  useEffect(() => {
    const engine = createWebSpeechEngine();
    if (!engine) {
      setIsSupported(false);
      setMicState('unsupported');
      return;
    }
    setIsSupported(true);

    engine.onResult((text, isFinal) => {
      if (isFinal) {
        transcriptRef.current = (transcriptRef.current + ' ' + text).trim();
        setTranscript(transcriptRef.current);
        setInterimTranscript('');
      } else {
        setInterimTranscript(text);
      }
    });

    engine.onError((err) => {
      setError(err);
      setMicState('error');
      setIsListening(false);
    });

    engine.onStart(() => {
      setIsListening(true);
      setMicState('listening');
      setError(null);
    });

    engine.onEnd(() => {
      setIsListening(false);
      if (micState === 'listening') setMicState('idle');
      else if (micState === 'processing') setMicState('idle');
    });

    engineRef.current = engine;
    return () => {
      engine.abort();
    };
  }, []);

  const requestPermission = useCallback(async () => {
    if (!engineRef.current) return 'denied';
    const state = await engineRef.current.requestPermission();
    setPermissionState(state);
    return state;
  }, []);

  const start = useCallback(
    async (opts?: StartOptions) => {
      if (!engineRef.current) return;
      setError(null);
      setMicState('listening');
      transcriptRef.current = '';
      setTranscript('');
      setInterimTranscript('');
      try {
        await engineRef.current.start(opts);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to start recording');
        setMicState('error');
      }
    },
    []
  );

  const stop = useCallback(() => {
    if (!engineRef.current) return;
    setMicState('processing');
    engineRef.current.stop();
  }, []);

  const abort = useCallback(() => {
    if (!engineRef.current) return;
    setMicState('idle');
    setIsListening(false);
    setInterimTranscript('');
    engineRef.current.abort();
  }, []);

  const clear = useCallback(() => {
    transcriptRef.current = '';
    setTranscript('');
    setInterimTranscript('');
    setError(null);
    setMicState('idle');
  }, []);

  const toggle = useCallback(async () => {
    if (isListening) {
      stop();
    } else {
      const state = await requestPermission();
      if (state === 'granted') {
        await start(options);
      } else {
        setPermissionState(state);
        setMicState('error');
        setError('Microphone permission denied');
      }
    }
  }, [isListening, requestPermission, start, options]);

  // Auto-stop after silence timeout — handled by Web Speech API continuous=false
  // When final result arrives, transition from processing to idle
  useEffect(() => {
    if (micState === 'processing' && transcript && !isListening) {
      setMicState('idle');
    }
  }, [transcript, micState, isListening]);

  return {
    isSupported,
    permissionState,
    isListening,
    transcript,
    interimTranscript,
    micState,
    error,
    start,
    stop,
    abort,
    clear,
    toggle,
    requestPermission,
  };
}
