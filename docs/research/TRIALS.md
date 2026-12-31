# Trials: cutting a person out, and text to speech

31 December 2026. No app code was changed. Everything ran on one laptop (Intel Core i7-1355U, Iris Xe graphics, no separate graphics card), without a paid service.

## Short answer

| Feature | Choice | Verdict |
| --- | --- | --- |
| Cutting out a person, text behind a person | Google's larger MediaPipe model, with a cleaned mask | **Build it**, with a warning about dark footage |
| Text to speech | Kokoro, with our own pronunciation helper, English first | **Build it as an optional download**, if the owner likes the voices |

## A. Cutting out a person

We tried three models on four clips of 5 seconds at 720p: long loose hair, two people in a crowded room, a person with dark skin in very little light, and a group of dancers.

| | Google small | Google large | MODNet |
| --- | --- | --- | --- |
| Long loose hair | Good, slightly blocky edge | Good | Very good, finest hairs |
| Two people | The background flickers | Good and steady | Good, small loose specks |
| Very dark | Rough outline | Person found, one arm and the edges damaged | Failed |
| Group of dancers | See-through people | Front dancers good, far ones partly | Failed, most dancers missing |
| Result | ISSUES | **PASS** in normal light, ISSUES in the dark | ISSUES |
| Model size | 0.25 MB | 16.4 MB | 25.9 MB |
| Also needed | about 14 MB of MediaPipe files | the same | about 68 MB on Windows |
| Work for 1 second of video, graphics chip | 1.0 to 1.1 s | 3.0 to 4.3 s | 5.5 to 6.6 s in a Windows program, 24 s in the browser |
| Work for 1 second of video, processor only | 1.5 to 1.7 s | 23 to 30 s | 32 to 102 s |
| Flicker: hair, two people, dark, dancers | 7, 265, 243, 249 | 4, 8, 467, 116 | 1, 33, 1180, 127 |
| Highest memory | 780 MB (whole browser) | 1,000 MB (whole browser) | 620 MB (one program) |

- **Flicker** is how many of 10,000 points that stay still in the video change clearly in the mask from one frame to the next. Lower is better.
- **The large model needs one extra step.** It leaves a faint veil over the background. Raising the contrast of the mask removes it. The quality and flicker in the table include that step.
- **Brightening the dark clip first did not help MODNet.** It found even less of the person.
- **The times are too high.** Other programs were building and testing on the same laptop. The processor was 77 to 100% busy in every check and about 1 GB of memory was free, also when we measured again. They are good for comparing, not as a promise. Without a graphics chip the large model is too slow to be pleasant.
- **The dark clip was darkened on purpose,** because we found no free clip like it. Tightly curled long hair was not tested: the two-people clip has short curly hair only.

### How it would fit the app

1. The user presses "Cut out person". The app works through the clip once and shows progress.
2. It saves the mask as a small black-and-white video in the project.
3. Preview, desktop export and browser export all read that same mask, so they match. None of them runs the model.
4. Text behind a person is then three layers: the video, the text, and the video again through the mask.

The model runs through MediaPipe's browser files, which were tested in Edge. The Windows app is built on the same browser engine, so the same code should work there, but it was not tried inside the app. Say in the interface that good light gives the best result.

### Later, inside Electron

Measured on 31 December 2026 in Electron 45.6.1, on the same busy laptop, with the large model and a page that had the security rules of the Windows app.

| Rule for scripts | Result |
| --- | --- |
| `'self'` | WebAssembly is refused, so the model does not start |
| `'self' 'wasm-unsafe-eval'`, graphics chip | Works, about 4 s for 1 second of video |
| `'self' 'wasm-unsafe-eval'`, processor only | Works, about 30 s for 1 second of video |

- MediaPipe sends usage records to Google. That code was removed from the copy in `packages/media-local/models/person`.
- Long, tightly curled hair is still not tested. The free NASA clips we found show short, tight curls only.

### Licences

| Part | Version | Licence |
| --- | --- | --- |
| `@mediapipe/tasks-vision` | 1.5.0 | Apache 2.0 |
| Selfie segmenter (small), selfie multiclass (large) | float16 and float32, "latest" on 30 December 2026 | Apache 2.0, stated in Google's model cards |
| MODNet weights, `Xenova/modnet` | `fa2fa546` | Apache 2.0, also stated by the original project for code and models |
| `onnxruntime-node` | 1.31.1 | MIT |

SHA-256: small `191ac9529ae5…`, large `c6748b1253a9…`, MODNet `07c308cf0fc7…`.

## B. Text to speech

Kokoro 82M, the 92 MB version, in English with four voices, plus one Spanish sentence.

| | Result |
| --- | --- |
| Download | 92.4 MB, plus 0.5 MB for each voice and about 1 MB for the dictionary (compressed) |
| Speed | 1.0 second of work for 1 second of speech in the first run, 2.6 to 3.5 in the second, both on the processor of a busy laptop |
| Memory | 1.2 GB at most, for the whole test program |
| Faults in the sound | No silence longer than 0.8 s. Four clipped samples in one of 17 files |
| Words | Speech-to-text (Whisper base) read ordinary sentences and feelings back correctly in all four voices, and the Spanish sentence too |
| Prices and dates | "$1,299.99", "45%", "7:30 pm" and "3rd May 2026" were spoken in full. Whisper wrote some of the numbers oddly, and wrote "$" where we said "naira", so a person must listen |
| Names | **Weak.** "Siobhan" and "Chinwe Okafor" were wrong. "Xavier Nguyen" and "Lagos" were right. We then wrote the pronunciation of the wrong names by hand, and the samples use that. The change has not been checked by speech-to-text |

**Result: PASS for ordinary English, ISSUES for names.** The app needs a small field for "say it like this". Nobody has listened yet, so whether the voices sound pleasant is open.

### The pronunciation part

- The usual helper, eSpeak NG, is GPL version 3. The ready-made package `kokoro-js` brings it in through `phonemizer`, although that package calls itself Apache 2.0. **Do not use `kokoro-js` as it is.**
- We replaced it with the CMU Pronouncing Dictionary (126,046 words, BSD licence, a notice is enough) and our own rules for words that are not in it.
- For unknown words our rules find the right sounds for 59% of words, and get 9% of single sounds wrong. The test used 11,735 dictionary words that the rules had not seen.
- Kokoro's own helper, Misaki, is Apache 2.0, but it does not say where its dictionaries come from. We used them only to compare: 87% of 33,032 shared words had the same sounds.

### Languages without the GPL part

| Language | State |
| --- | --- |
| American English | Works |
| British English | British voice works, but with American pronunciation |
| Spanish (Latin America) | One sentence worked with simple rules of our own |
| Italian, Portuguese, Hindi, French | Kokoro has voices, but its helper for them is eSpeak. Not tested |
| Japanese, Chinese | Other helpers exist. Not tested, licences not checked |
| Yoruba, Igbo, Hausa, Arabic, German | Kokoro has no voices for them |

### Licences

| Part | Version | Licence |
| --- | --- | --- |
| Kokoro weights and voices, `onnx-community/Kokoro-82M-v1.0-ONNX` | `1939ad2a` | Apache 2.0 |
| CMU Pronouncing Dictionary, npm package 3.0.0 | | BSD (dictionary), ISC (package) |
| `onnxruntime-node` | 1.31.1 | MIT |

SHA-256 of the Kokoro model: `fbae9257e1e0…`.

## Test clips

| Clip | Source | Licence |
| --- | --- | --- |
| Long loose hair | [Wikimedia Commons, "Paulina speaking Gascon"](https://commons.wikimedia.org/wiki/File:Paulina_speaking_Gascon.webm) | Public domain |
| Dancers | [Wikimedia Commons, "Beautiful Igbo cultural dancers"](https://commons.wikimedia.org/wiki/File:Beautiful_Igbo_cultural_dancers.webm) | CC0 |
| Two people | [NASA, Voice of America interview, 8 December 2026](https://images.nasa.gov/details/iss075m263421554_NASA_Astronauts_Discuss_Life_in_Space_with_Voice_of_America_261208) | NASA footage, generally free of copyright |
| Very dark | [NASA, WBAL-TV interview, 13 August 2024](https://images.nasa.gov/details/iss071m262261535_NASA_Astronaut_Jeanette_Epps_Talks_with_WBAL-TV_Baltimore_240813), darkened by us | NASA footage, generally free of copyright |

These clips are for this test only. Do not use them in adverts: the people in them have not agreed to that, and NASA does not allow its footage to suggest that it supports a product.

## What the owner decides

1. Is the cut-out good enough to build? Look at the phone video.
2. Do the voices sound good enough, and which ones should we offer? Listen to the voice file.
3. Is English first acceptable for text to speech?
