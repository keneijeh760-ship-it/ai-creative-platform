/**
 * Features that are not ready for the beta. One line each: 'hidden' takes it away in both views, 'experimental' keeps it
 * with a label. Delete the line to bring a feature back. What a project already uses is still shown for that clip.
 *
 * Ids (a name in lower case, with a dash for everything that is not a letter or a number):
 *   shelf:    files music sounds text cards stickers filters transitions effects templates style
 *   section:  clip picture: transform crop background picture-on-top shape-and-mixing keyframes cut-out-the-person
 *             hide-a-face-or-area correct-color light curves filter color
 *             clip effects: transition fade movement come-in-and-go-out picture-effects
 *             clip sound:   level volume-over-time line-up-with-the-video even-volume voice
 *             clip, always: speed timing
 *             text and cards: style single-words position timing words items look
 *   menu:     the text of any menu entry, such as menu:find-the-cuts-in-this-video menu:saved-versions
 *             menu:copy-this-project menu:take-the-sound-out menu:group-clips menu:replace-with-another-file
 *             menu:split-every-track-at-playhead
 *   button:   the name of any button with only a picture, such as button:beats button:transcript button:captions
 *             button:close-gaps button:add-a-marker button:link
 *   part:     split-voice (Keep: voice or music, in the Voice section), posting (after an export), record (video)
 */
export const BETA: Readonly<Record<string, 'hidden' | 'experimental'>> = {
  'part:posting': 'hidden',
  'part:split-voice': 'hidden',
  'section:cut-out-the-person': 'experimental',
};

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Tests of unfinished features set this in the storage of the app. */
const SHOW_ALL = 'clipaide.show-unfinished';

export function betaState(id: string): 'hidden' | 'experimental' | undefined {
  const state = BETA[id];
  if (state !== 'hidden') return state;
  try {
    return localStorage.getItem(SHOW_ALL) === 'yes' ? undefined : state;
  } catch {
    return state;
  }
}
export const isHidden = (id: string) => betaState(id) === 'hidden';
