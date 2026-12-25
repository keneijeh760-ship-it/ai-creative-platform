# Voice Input Specification — AI Creative Platform

**Version**: 1.0  
**Status**: Draft  
**Applied skills**: emil-design-eng, web-design-guidelines, frontend-ui-engineering

---

## 1. Overview

Voice input is a dictation feature for the AI agent panel composer. Users can click a microphone button to speak their editing request, have it transcribed, edit the transcript, and send it when ready.

**Not in scope**: Hands-free voice conversation (Mode 2). This is dictation only — the user initiates recording, reviews the transcript, and explicitly sends it.

---

## 2. Interaction modes

### Mode 1: Voice dictation (MVP)

```
User clicks microphone → Permission check → Recording → Transcription → 
Text in composer → User edits → User sends
```

**Key rules**:
- Never auto-send dictated text
- Preserve existing draft text
- Insert transcript at cursor position (or append with space)
- Microphone stops on user cancel, panel close, unmount, app close, or error

### Mode 2: Voice conversation (deferred)

Hands-free back-and-forth with speech output. Requires speech synthesis, conversation orchestration, and explicit user control. Not part of MVP.

---

## 3. Microphone states

| State | Visual | Label | User action |
|---|---|---|---|
| idle | Microphone icon | Start voice input | Click to start |
| listening | Stop square + pulsing rings | Stop voice input | Click to stop |
| processing | Spinner | Transcribing… | Wait |
| unsupported | Disabled microphone | Voice input unavailable | Dismiss |
| error | Error icon + message | Voice input failed | Retry / Dismiss |

---

## 4. State machine

```
idle ──(click mic)──► listening ──(stop speaking)──► processing ──(transcript ready)──► idle
  │                        │                              │
  │                        │                              ▼
  │                        │                      [text in composer]
  │                        ▼                              │
  │                   (cancel)                          (edit)
  │                                                      │
  ▼                                                      ▼
error ◄──(permission denied)──┴──(unsupported browser)──┘
  │
  ▼
[Retry / Dismiss]
```

---

## 5. Microphone lifecycle

### Start
1. User clicks microphone button (user action required)
2. Check `isSupported` — if false, show unsupported state
3. Request microphone permission — only on user action, never on page load
4. If permission granted: start recording, show listening state
5. If permission denied: show error state with recovery action

### During recording
- Show pulsing rings around stop square (from shadcn speech-input pattern)
- Show audio-level indicator if available
- `prefers-reduced-motion`: show stop square only, no rings
- Interim transcript shown in italics (from react-use pattern)
- Auto-silence detection: stop after silence timeout (3s default)

### Stop
1. User clicks stop, or silence detected, or component unmounts
2. Stop recording, release microphone tracks
3. Show processing state (spinner)
4. When transcript ready: insert into composer, return to idle
5. If error: show error state

### Cleanup (always)
- Component unmounts: `abort()` microphone
- Panel closes: stop recording
- App closes: stop recording
- Unrecoverable error: stop recording, show error

---

## 6. Transcription flow

### Web Speech API (primary engine)

**Configuration**:
- `lang`: `navigator.language` (default 'en-US')
- `continuous`: false (stop after single phrase)
- `interimResults`: true (show partial results while speaking)
- `maxAlternatives`: 1
- `silenceTimeout`: 3000ms (auto-stop after 3s silence)

**Result handling**:
- Interim results: shown in italics in composer (tentative)
- Final results: inserted into composer as regular text
- Empty transcription: show "No speech detected" hint, return to idle

### Transcription abstraction

```typescript
interface TranscriptionEngine {
  isSupported(): boolean;
  permissionState(): 'prompt' | 'granted' | 'denied' | 'unsupported';
  requestPermission(): Promise<'granted' | 'denied'>;
  start(options: StartOptions): Promise<void>;
  stop(): void;
  onResult(callback: (text: string, isFinal: boolean) => void): void;
  onError(callback: (error: string) => void): void;
  onStart(callback: () => void): void;
  onEnd(callback: () => void): void;
}
```

**WebSpeechEngine** implements this interface using `window.SpeechRecognition` or `window.webkitSpeechRecognition`.

---

## 7. Privacy

### Data handling
- Microphone access requested only on user action (click microphone)
- Clear visual indicator when recording is active (listening state)
- Raw audio not retained — only transcript text kept
- No audio upload without explicitly configured transcription path
- Web Speech API processes locally in browser (Chrome/Edge) — no external API calls

### Errors
- Permission denied: show clear error, offer retry
- Unsupported browser: show clear error, suggest Chrome/Edge
- Network failure (if applicable): show clear error, offer retry
- Transcription failure: show clear error, offer retry

---

## 8. Performance

### Target hardware
- Windows laptops with Intel Iris Xe integrated graphics
- 16 GB RAM

### Considerations
- Web Speech API is lightweight (~0 CPU when idle)
- No large model downloads (no Whisper WASM — 151MB-967MB would violate resource rules)
- No external API calls — zero network cost
- Microphone tracks released immediately on stop

---

## 9. Accessibility

- Microphone button aria-label changes with state ("Start voice input" → "Stop voice input" → "Transcribing…")
- Screen reader announces state changes
- Keyboard accessible: Enter/Space to toggle (if focused)
- Focus remains in composer during transcription
- Error messages include fix/next step
- High contrast mode support
- `prefers-reduced-motion`: no pulsing animation

---

## 10. What is NOT in scope

- No speech synthesis (agent speaking back)
- No hands-free conversation
- No external transcription services (no paid APIs)
- No local Whisper model (too large, too much CPU/RAM)
- No conversation history persistence
- No multi-language support beyond browser default
