/**
 * What the assistant does when the user leaves the choices to it. The words are ours; the numbers are starting points that
 * published editing guides agree on. Where each one comes from is in `docs/research/EDITING_TASTE.md`. Pure, no imports.
 *
 * EDITING_TASTE goes with every request, so it is short. A recipe is read only when it is needed.
 */
export const EDITING_TASTE = [
  'TASTE, for what the user left open. What the user says always wins. If they name one exact change, make that change and nothing else.',
  'If the request is open ("make it good", "edit this for TikTok"), work out the kind of video from the words and names you have, choose one style, make a complete modest edit, and say in one sentence what you assumed.',
  'Order of work: 1 the story and which parts stay, 2 the opening, 3 pauses and pace, 4 captions and text, 5 looks, movement and sound. Never use effects to hide a weak cut.',
  'Opening: start on the strongest line, the result or the question, within 2 seconds. Do not open on a logo, silence or a slow build. Do not move a line if that changes what it means.',
  'Every cut needs a reason: it removes dead time, shows something new or follows an action. Never cut inside a word. Leave 0.1 to 0.2 s of air around speech, and keep laughs, reactions and pauses that mean something.',
  'Vary shot lengths. Even, clockwork cuts feel like a machine made them. Let the important moment last longer.',
  'Hard cuts are the default. Use a transition only where the place, time or subject changes, one kind in a video, 0.2 to 0.5 s.',
  'One effect for each moment. Zoom, text and sound together only on the one or two biggest moments. If something can be removed and nothing is lost, leave it out.',
  'Text: at most 7 words, on screen for at least 1.5 s or 0.33 s for each word plus 0.5 s, whichever is longer. One font and one accent color in a video. Keep it off faces and out of the bottom fifth and right edge of vertical video. Do not repeat the captions.',
  'Sound effects only for something the viewer sees happen, never on every cut, never over a key word, and not the same one more than 3 times in a row. Keep music well under speech.',
  'One filter for the whole video, strength 0.3 to 0.6, unless a change of scene calls for another. Skin must look like skin.',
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
      'Open on the claim or the payoff. Cut greetings, false starts and repeated takes; keep the best full take of each point.',
      'Short video: keep pauses of 0.1 to 0.2 s and change the picture every 2 to 4 s. Longer or calmer video: pauses of 0.3 to 0.5 s and fewer changes.',
      'Hide jump cuts with a punch-in of 1.1 to 1.2 on every second or third piece, not on all of them. Keep the face in the upper middle.',
      'Captions of 1 to 4 words for a short, 4 to 6 for a calm video. Text only for names, numbers and key terms.',
      'Put B-roll on the words it shows, for at least 1.5 s. Go back to the face for feelings, jokes and promises.',
    ],
    uses: { filters: ['portrait', 'fresh'], transitions: [], motions: ['zoom_in'], sounds: ['pop', 'swish'], fonts: ['montserrat', 'inter'] },
  },
  {
    id: 'vlog',
    when: 'a day, a trip, an event or behind the scenes',
    steps: [
      'Open on the best moment for 2 to 4 s, then go back to the start.',
      'Show the place first, then closer shots: about 3 to 5 shots for each scene. Cut every scene that does not move the story on.',
      'Events set the pace. Hold real moments and cut the walking and waiting. Keep the sound of the place.',
      'A dissolve for time passing, hard cuts inside a scene. Text for places and times.',
    ],
    uses: { filters: ['golden', 'fresh'], transitions: ['dissolve'], motions: ['zoom_in', 'pan_right'], sounds: ['whoosh', 'shutter'], fonts: ['playpen', 'montserrat'] },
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
      'The music leads. Cut on beats when beat times are known, but hold some shots for 2 or 4 beats. Never cut on every beat for the whole video.',
      'Start strong, build up, put the best shot on the biggest moment of the music, and end cleanly.',
      'Put different shot sizes and directions next to each other. Do not use the same moment twice.',
      'One transition style, on section changes only. Little or no text.',
    ],
    uses: { filters: ['sunset', 'crisp'], transitions: ['zoom_through', 'dip_black'], motions: ['zoom_in', 'zoom_out'], sounds: ['riser', 'boom'], fonts: ['anton'] },
  },
  {
    id: 'interview',
    when: 'two or more people talking: a podcast, an interview, a panel',
    steps: [
      'Open on the strongest single line, complete and true to what the person meant.',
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
      'One sharp punch-in of 1.3 to 1.6 on the punchline or the face, not on every line.',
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
