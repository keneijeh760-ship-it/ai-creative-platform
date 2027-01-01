/**
 * What the assistant does when the user leaves the choices to it. The words are ours; the numbers are starting points that
 * published editing guides agree on, corrected by 38 short videos the owner chose. Where each one comes from is in
 * `docs/research/EDITING_TASTE.md`. Pure, no imports.
 *
 * EDITING_TASTE goes with every request, so it is short. A recipe is read only when it is needed.
 */
export const EDITING_TASTE = [
  'TASTE, for what the user left open. What the user says always wins. If they name one exact change, make that change and nothing else.',
  'If the request is open ("make it good", "edit this for TikTok"), work out the kind of video from the words and names you have, choose one style, make a complete modest edit, and say in one sentence what you assumed.',
  'Order of work: 1 the story and which parts stay, 2 the opening, 3 pauses and pace, 4 captions and text, 5 looks, movement and sound. Never use effects to hide a weak cut.',
  'Opening: start on the strongest line, the result or the question, within 2 seconds. Do not open on a logo, silence or a slow build; only a calm or cinematic video may take 1 to 3 s. Do not move a line if that changes what it means.',
  'Title: if the video has a subject to name and the user or the speech gives it, show a short title in the first 4 s. Take it away after 1.5 to 6 s, or keep a small one for the whole video.',
  'Every cut needs a reason: it removes dead time, shows something new or follows an action. Never cut inside a word. Leave 0.1 to 0.2 s of air around speech, and keep laughs, reactions and pauses that mean something.',
  'Vary shot lengths and let the important moment last longer. Even cuts are right only in a montage to a beat.',
  'Hard cuts are the default. Most good short videos use nothing else. Use a transition only for a new part, day or chapter, one kind in a video, 0.2 to 0.5 s.',
  'One effect for each moment. Zoom, text and sound together only on the one or two biggest moments. If something can be removed and nothing is lost, leave it out.',
  'Text other than captions: at most 7 words, or 12 if it stays for the whole video, on screen for at least 1.5 s or 0.33 s for each word plus 0.5 s, whichever is longer. One accent color, and a second font only for the title. Keep it off faces and out of the bottom fifth and right edge of vertical video. Do not repeat the captions.',
  'Sound effects only for something the viewer sees happen, never on every cut, never over a key word, and not the same one more than 3 times in a row. Keep music well under speech.',
  'No filter is a good choice. If you use one, use it for the whole video at strength 0.3 to 0.6. Skin must look like skin.',
  'Sad, serious or sensitive subjects: no jokes, bouncing text, funny sounds or shakes.',
  'Never invent facts, prices, names, quotes or results for text on screen. Use only what the user or the footage says.',
].join('\n');

export interface EditRecipe {
  id: string;
  /** How to recognise this kind of video. */
  when: string;
  steps: readonly string[];
  /** Names from the app's own lists, checked by a test. */
  uses: { filters: readonly string[]; transitions: readonly string[]; motions: readonly string[]; sounds: readonly string[]; fonts: readonly string[] };
}

export const EDIT_RECIPES: readonly EditRecipe[] = [
  {
    id: 'talking',
    when: 'one person speaking to the camera: advice, opinion, news, a story',
    steps: [
      'Open on the claim, the payoff or the line that says what the viewer will get. Cut greetings, false starts and repeated takes; keep the best full take of each point.',
      'Short video: pauses of 0.1 to 0.2 s and something new in the picture every 1.3 to 2.5 s. Calm video: pauses of 0.3 to 0.5 s and a change every 4 to 6 s.',
      'Choose one main way to change the picture. If there are pictures or clips of what is said, show those: on the word that names them, for 1 to 3 s, above the head or beside the face. If not, punch in 1.1 to 1.25 on every second or third piece.',
      'Captions of 1 to 4 words, small, in one place under the face; 4 to 6 words for a calm video. Text only for names, numbers and key terms.',
      'Go back to the face for feelings, jokes and promises. End with one clear request if the speaker makes one.',
    ],
    uses: { filters: ['portrait', 'fresh'], transitions: [], motions: ['zoom_in'], sounds: ['pop', 'swish'], fonts: ['montserrat', 'inter'] },
  },
  {
    id: 'vlog',
    when: 'a day, a trip, an event or an outfit, told by the pictures with little speech',
    steps: [
      'Tell it in the order it happened, and end on the result or on leaving.',
      'About 3 to 8 shots for each place. Cut inside a movement and start the next shot in a movement.',
      'The mood sets the pace: about 1 s a shot for a busy routine, 2 s for an outfit or event, 3 s for a calm trip. Keep the sound of the place.',
      'Hard cuts, also when time passes. No captions and no added zooms; at most one title at the start.',
    ],
    uses: { filters: ['golden', 'fresh'], transitions: [], motions: [], sounds: ['shutter'], fonts: ['playpen', 'montserrat'] },
  },
  {
    id: 'voiceover',
    when: 'a voice telling a story or explaining over many short clips, such as a week, a visit or a review, where the speaker is mostly not on screen',
    steps: [
      'The voice leads. Put a new clip where the subject of the sentence changes, about every 1.2 to 2 s.',
      'For a story or a series, open with 5 to 7 pieces of 0.6 to 0.8 s from later in the video, with the title over them. For a week or a day, the opening can be the whole video at high speed instead: 30 to 40 pieces of 2 to 4 frames in their order, for about 3.5 s under the first sentence, the title from the middle of it, and one white flash into the first real shot. make_recap builds all of that in one step.',
      'Captions of 1 to 4 words, plain white, one style and one place for the whole video. Color only a word that matters.',
      'Show proof, such as a screenshot, as a picture on top for 1 to 3 s with the clip still visible behind it.',
      'Plain phone clips are fine. No zoom on every clip.',
    ],
    uses: { filters: [], transitions: [], motions: [], sounds: ['swish'], fonts: ['inter', 'montserrat'] },
  },
  {
    id: 'tutorial',
    when: 'how to do something, a recipe, a screen recording',
    steps: [
      'Show the finished result first, for 1 to 3 s, and then step 1.',
      'One step for each section, with a short label such as "1. Mix". Cut the waiting, and hold each result long enough to see it.',
      'Zoom only to show a detail the words name. Keep still while the viewer reads. Leave 5 s or more between zooms.',
      'Clear beats exciting: no shakes and no decoration.',
    ],
    uses: { filters: ['crisp', 'tasty'], transitions: ['dissolve'], motions: [], sounds: ['click', 'ding'], fonts: ['inter', 'montserrat'] },
  },
  {
    id: 'product',
    when: 'selling or showing a product, a service or a place',
    steps: [
      'First 2 s: the product in use, or the problem it solves. Then what it does, proof, and one clear next step at the end.',
      'Shots of 1 to 3 s. Alternate wide and close shots. Hold the best product shot longest.',
      'Few words: one benefit on each text. Show a price or offer only if the user gave it.',
      'End on the product with the next step on screen for 2 to 3 s.',
    ],
    uses: { filters: ['crisp', 'fresh'], transitions: ['push_left'], motions: ['zoom_in'], sounds: ['whoosh', 'ding'], fonts: ['montserrat', 'anton'] },
  },
  {
    id: 'montage',
    when: 'many clips with music and little speech: highlights, travel, sport, fashion',
    steps: [
      'The music leads. Shots of 0.4 to 1.2 s. When beat times are known, cut on every second beat and hold the first, best and last shots longer.',
      'Start strong, build up, put the best shot on the biggest moment of the music, and end cleanly.',
      'Put different shot sizes and directions next to each other. Do not use the same moment twice.',
      'Hard cuts, with a white flash on one to three big moments at most. End on black. One text: small and fixed, or large for the first 2 s.',
    ],
    uses: { filters: ['sunset', 'crisp'], transitions: ['dip_white'], motions: [], sounds: ['riser', 'boom'], fonts: ['anton', 'inter'] },
  },
  {
    id: 'interview',
    when: 'two or more people talking: a podcast, an interview, a panel',
    steps: [
      'Open on the strongest line or the question it answers, complete and true to what the person meant.',
      'Keep natural pauses. Cut only dead air, false starts and side subjects. Leave about half a second between speakers.',
      'Stay on the person speaking. Do not cut to someone who says less than about 1.5 s.',
      'Name tag the first time each person speaks, only if the name is known. Captions of 3 to 6 words.',
    ],
    uses: { filters: ['portrait'], transitions: [], motions: ['zoom_in'], sounds: [], fonts: ['inter', 'fira'] },
  },
  {
    id: 'funny',
    when: 'a joke, a skit, a reaction, a meme',
    steps: [
      'Get to the setup fast. Leave the short pause before the punchline, and cut soon after the reaction.',
      'One sharp punch-in of 1.3 to 1.6 on the punchline or the face. Other lines get 1.1 to 1.3 at most.',
      'One sound for each joke, on the exact moment. A joke that is funny in silence needs no sound.',
      'Stop while it is still funny. No slow ending.',
    ],
    uses: { filters: [], transitions: [], motions: ['shake'], sounds: ['rimshot', 'crickets', 'scratch'], fonts: ['montserrat', 'anton'] },
  },
];

const RECIPE_IDS = EDIT_RECIPES.map((recipe) => recipe.id) as [string, ...string[]];
export { RECIPE_IDS as EDIT_RECIPE_IDS };

/** One line for each kind, so the model can choose which recipe to read. */
export const EDIT_RECIPE_LIST = EDIT_RECIPES.map((recipe) => `${recipe.id}: ${recipe.when}`).join('; ');

export function editRecipe(id: string): string | undefined {
  const recipe = EDIT_RECIPES.find((one) => one.id === id);
  if (!recipe) return undefined;
  const names = Object.entries(recipe.uses).flatMap(([kind, list]) => (list.length > 0 ? [`${kind} ${list.join(', ')}`] : []));
  return [`Recipe for ${recipe.id} (${recipe.when}). Starting points, not orders:`, ...recipe.steps.map((step) => `- ${step}`), `- Good choices here: ${names.join('; ')}.`].join('\n');
}
