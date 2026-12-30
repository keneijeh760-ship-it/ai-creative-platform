import type { EditRangeContext } from './edit-range';
import {
  effectsIn,
  filtersIn,
  labelOf,
  layoutIn,
  motionsIn,
  soundsIn,
  someLabels,
  takeQuotes,
  textLookIn,
  transitionsIn,
} from './effect-requests';
import { SOUND_EFFECTS, soundFileName, type SoundEffect } from './sound-effects';
import {
  EditRequestError,
  MAX_TIMELINE_ACTIONS,
  assetLength,
  clipEnd,
  findTimelineClip,
  timelineEnd,
  trackEnd,
  trackForRole,
} from './timeline-actions';
import { DEFAULT_TRANSITION_SECONDS, FILTERS, isKey, MOTIONS, TRANSITIONS, VIDEO_EFFECTS } from './visual-effects';
import type { EffectsPatch, ProjectMediaMap, TimelineAction, TimelineClip, TimelineSummary, TimelineTrack } from './types';

/**
 * Rule-based planner. It recognises a fixed set of requests and refuses everything else: a wrong edit is worse than none.
 * It never looks at picture content and must never be presented as AI.
 */

type MapAsset = ProjectMediaMap['assets'][number];
type Color = { brightness: number; contrast: number; saturation: number };
type Placed = { track: TimelineTrack; clip: TimelineClip };

export interface TimelinePlan {
  summary: string;
  actions: TimelineAction[];
}

export const PLANNER_HELP =
  'Try "remove the silences", "split at the playhead", "keep from 1s to 3s", "trim it to 5 seconds", or ask for a filter, a transition, text or a sound.';

const NEUTRAL: Color = { brightness: 0, contrast: 1, saturation: 1 };
const VERB =
  '(?:please )?(?:also )?(?:keep|remove|delete|erase|cut|split|slice|trim|shorten|extend|lengthen|move|shift|add|insert|put|place|append|brighten|darken|increase|' +
  'speed|slow|decrease|boost|reduce|lower|raise|desaturate|make|apply|use|play|write|blur|fade|pan|shake|overlay|zoom|punch|set|reorder|order|sort|arrange|reverse|duck|mute|tighten|close|drop|turn|get rid)';
const TIME =
  '(?:\\d+:\\d{1,2}(?:\\.\\d+)?|\\d+(?:\\.\\d+)?\\s*(?:milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|m|frames?)?)(?![\\w%:.]*[\\w%])';
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];
/** File names made only of these words are too ambiguous to recognise without their extension. */
const COMMON_NAME =
  /^(?:(?:clip|video|audio|image|photo|music|track|b-?roll|media|file|first|last|second|start|end|cut|add|move|all|the|untitled|\d+)[\s_-]*)+$/i;

function seconds(value: number): string {
  return `${Number(value.toFixed(2))} s`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

class Planner {
  private readonly colors = new Map<string, Color>();
  private readonly mentioned: MapAsset[] = [];
  /** Words for the screen, as they were typed. */
  private quotes: string[] = [];
  /** Effects of a clip after the earlier parts of the request. */
  private readonly videoEffects = new Map<string, { id: string; amount: number }[]>();
  private readonly text: string;

  constructor(
    instruction: string,
    private readonly timeline: TimelineSummary,
    private readonly assets: MapAsset[],
    private readonly range: EditRangeContext | null,
  ) {
    this.text = this.normalise(instruction);
  }

  plan(): TimelinePlan {
    const { text } = this;
    if (/\b(?:don'?t|do not|never|without|except|unless|instead of)\b/.test(text)) {
      throw new EditRequestError(
        `I cannot follow exceptions or "do not" reliably. Say only what should change. ${PLANNER_HELP}`,
      );
    }
    if (/^(?:please )?(?:undo|redo)\b/.test(text))
      throw new EditRequestError('Use the Undo and Redo buttons for that.');
    const clauses = text
      .split(new RegExp(`(?:[;.] |, (?:and )?(?:then )?| and then | then | and )(?=${VERB}\\b)`))
      .map((clause) => clause.replace(/[\s.,;!?]+$/, '').trim())
      .filter(Boolean);
    let structural: TimelinePlan | null = null;
    const effects = new Map<string, TimelineAction>();
    const timed: TimelineAction[] = [];
    const summaries: string[] = [];
    for (const clause of clauses) {
      const plan = this.planClause(clause);
      if (plan.actions.every((action) => action.type === 'SetEffects' && !action.effects.transitionIn && !action.effects.layout)) {
        for (const action of plan.actions) {
          if (action.type !== 'SetEffects') continue;
          const key = `look:${action.clipId}`;
          const before = effects.get(key);
          effects.set(key, before?.type === 'SetEffects' ? { ...action, effects: { ...before.effects, ...action.effects } } : action);
        }
      } else if (plan.actions.every((action) => ['SetEffects', 'InsertOnTop', 'AddText', 'RemoveText', 'AddSound'].includes(action.type))) {
        timed.push(...plan.actions);
      } else if (plan.actions.every((action) => action.type === 'ApplyPrimitive')) {
        // A later clause for the same effect already includes the earlier one, so the last one wins.
        for (const action of plan.actions)
          if (action.type === 'ApplyPrimitive') effects.set(`${action.name}:${action.clipId}`, action);
      } else if (structural) {
        throw new EditRequestError(
          'That is more than one timeline change. Clips move after each change, so ask for them one at a time.',
        );
      } else structural = plan;
      summaries.push(plan.summary);
    }
    if (structural && timed.length > 0) {
      throw new EditRequestError('That changes the timing and adds something at a time. Clips move after the first change, so ask for them one at a time.');
    }
    const actions = [...effects.values(), ...timed, ...(structural?.actions ?? [])];
    if (actions.length === 0)
      throw new EditRequestError(`I did not understand that request. ${PLANNER_HELP}`);
    if (actions.length > MAX_TIMELINE_ACTIONS) {
      throw new EditRequestError(
        `That needs ${actions.length} edits and I can apply ${MAX_TIMELINE_ACTIONS} at a time. Select a clip or name a shorter range.`,
      );
    }
    return { summary: summaries.join(' '), actions };
  }

  private normalise(instruction: string): string {
    const isFile = (words: string) =>
      this.assets.some(({ fileName }) => [fileName, fileName.replace(/\.[a-z0-9]+$/i, '')].some((name) => name.toLowerCase() === words.toLowerCase()));
    const taken = takeQuotes(instruction, isFile);
    this.quotes = taken.quotes;
    let text = ` ${taken.text
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2013\u2014]/g, '-')} `;
    // Swap file names for tokens first, so words inside them are never read as commands.
    const names = this.assets
      .flatMap((asset) => {
        const full = asset.fileName.toLowerCase();
        const stem = full.replace(/\.[a-z0-9]+$/, '');
        return stem.length >= 3 && !COMMON_NAME.test(stem)
          ? [
              { asset, name: full },
              { asset, name: stem },
            ]
          : [{ asset, name: full }];
      })
      .sort((a, b) => b.name.length - a.name.length);
    for (const { asset, name } of names) {
      const pattern = new RegExp(
        `(?<![\\w@])["']?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?(?!\\w)`,
        'g',
      );
      if (text.search(pattern) === -1) continue;
      const token = `@${this.mentioned.push(asset) - 1}@`;
      text = text.replace(pattern, token);
    }
    const numberWord = new RegExp(`\\b(${NUMBER_WORDS.join('|')}) (?=(?:seconds?|minutes?|frames?)\\b)`, 'g');
    return text
      .replace(/\s+/g, ' ')
      .replace(/\bblack (?:and|&|n) white\b|\bb ?& ?w\b|\bgr[ae]y ?scale\b/g, 'monochrome')
      .replace(/\bb[ -]?roll\b|\bcutaways?\b/g, 'broll')
      .replace(/\bhalf (?:a|of a) second\b/g, '0.5 seconds')
      .replace(/\ba (second|minute)\b/g, '1 $1')
      .replace(numberWord, (_all, word: string) => `${NUMBER_WORDS.indexOf(word)} `)
      .replace(/\bbetween (\S+(?: (?:s|secs?|seconds?|mins?|minutes?))?) and /g, 'from $1 to ')
      .trim();
  }

  private planClause(text: string): TimelinePlan {
    const has = (pattern: string) => new RegExp(pattern).test(text);
    if (/\bspeed\b|\bslow (?:\S+ ){0,4}down\b|\bslow[ -]?mo(?:tion)?\b|\b(?:slower|faster)\b/.test(text)) return this.speed(text);
    const effect = this.effectClause(text);
    if (effect) return effect;
    if (/\b(?:silences?|silent|dead air|pauses?|quiet (?:parts?|bits?|sections?))\b/.test(text))
      return this.removeSilences(text);
    if (/^(?:please )?(?:tighten|clean) (?:it|this|up|the (?:clip|edit|talking|speech))\b/.test(text))
      return this.removeSilences(text);
    if (/^(?:please )?(?:only |just )?keep\b/.test(text)) return this.keepRange(text);
    if (
      /\bduck\b|\b(?:lower|reduce|quiet|turn down)\b.*\b(?:under|during|while|when)\b.*\bbroll\b/.test(text)
    )
      return this.duck(text);
    if (
      /\b(?:volume|louder|quieter|softer|mute|unmute|gain|audio level|sound (?:up|down|off)|turn (?:it|this|that|the \w+) (?:up|down|off))\b/.test(
        text,
      )
    ) {
      throw new EditRequestError(
        'I cannot change clip volume from here. Select the clip and use Volume in the Inspector, or mute its track in the timeline. ' +
          'I can duck audio under B-roll.',
      );
    }
    if (
      /\b(?:brighten|brighter|brightness|darken|darker|contrast|saturat\w*|desaturate|vibrant|colou?rful|monochrome|vivid)\b/.test(
        text,
      ) ||
      /\b(?:reset|remove|no) (?:the )?colou?rs?\b/.test(text)
    ) {
      return this.color(text);
    }
    if (/\b(?:zoom\w*|punch(?:ed)?[ -]?in|closer)\b/.test(text)) return this.zoom(text);
    if (/\bbroll\b/.test(text) && !/\b(?:remove|delete|erase|move|shift|trim|split)\b/.test(text))
      return this.broll(text);
    if (
      /\b(?:split|slice|razor|blade)\b|\bcut\b.*\b(?:here|playhead)\b/.test(text) ||
      has(`\\bcut (?:\\S+ ){0,4}at ${TIME}`)
    )
      return this.split(text);
    if (/\b(?:close|remove|delete|fill)\b.*\bgaps?\b/.test(text)) return this.closeGaps();
    if (
      /\b(?:trim|shorten|shorter|extend|lengthen|longer|shrink)\b/.test(text) ||
      has(`\\b(?:cut|remove|delete|drop|take)\\b.*\\b(?:first|last) ${TIME}`) ||
      has(`\\b(?:cut|take|remove) ${TIME} (?:off|from) `)
    ) {
      return this.trim(text);
    }
    if (
      /\b(?:reorder|order|sort|arrange|reverse)\b/.test(text) ||
      /\b(?:put|move|place)\b.*(?:\b(?:first|last)$|\bto the (?:start|beginning|front|end)\b|\b(?:before|after) @\d+@)/.test(
        text,
      )
    ) {
      return this.reorder(text);
    }
    if (/\b(?:move|shift|nudge)\b/.test(text)) return this.move(text);
    if (/\b(?:delete|remove|erase|clear|get rid of|drop|cut)\b/.test(text)) return this.remove(text);
    if (/\b(?:add|insert|append|place|put|use)\b/.test(text)) return this.add(text);
    throw new EditRequestError(`I did not understand "${this.display(text)}". ${PLANNER_HELP}`);
  }

  /** Text, looks, transitions, movements, pictures on top and sounds. Null when the request is about something else. */
  private effectClause(text: string): TimelinePlan | null {
    const adds = /^(?:please )?(?:also )?(?:add|insert|put|place|play|use|apply|make|give|set|write|show)\b/.test(text);
    const removes = /\b(?:remove|delete|erase|clear|take (?:off|away)|get rid of|no more)\b/.test(text);
    if (/\b(?:captions?|subtitles?)\b/.test(text)) return null;
    if (/#\d+#/.test(text) || /\b(?:text|title|headline|heading|lower third|name tag)s?\b/.test(text)) {
      if (adds || removes || /#\d+#/.test(text)) return this.textOnVideo(text, removes);
      throw new EditRequestError('Select the text and change it in the Inspector. I can add text and remove it.');
    }
    if (/\btransitions?\b|\b(?:cross ?fade|cross dissolve)\b|\bfade between\b/.test(text)) return this.transition(text, removes);
    if (/\bfad(?:e|es|ing)\b/.test(text) && /\bfade (?:through|to white)\b/.test(text) === false) return this.fade(text, removes);
    if (/\bfilters?\b/.test(text)) return this.filter(text, removes);
    if (/\b(?:picture[ -]in[ -]picture|pip|overlay|on top|corner)\b/.test(text)) return this.onTop(text, removes);
    const ownSounds = this.mentionedIn(text).filter((asset) => SOUND_EFFECTS.some((sound) => soundFileName(sound) === asset.fileName));
    const files = this.mentionedIn(text).length > ownSounds.length;
    // "Make it pop" is not about the sound called Pop, and "add the Zoom punch" not about the one called Punch.
    const plays = /^(?:please )?(?:also )?(?:add|insert|put|place|play|use)\b/.test(text);
    if (plays && !files && (ownSounds.length > 0 || (soundsIn(text).length > 0 && (/\bsounds?\b/.test(text) || motionsIn(text).length === 0)) || /\bsound effects?\b/.test(text))) return this.sound(text, ownSounds);
    const slowZoom = /\b(?:slow|slowly|gradual\w*|animated?|ken burns)\b/.test(text) && /\bzoom\w*\b|\bken burns\b/.test(text);
    if (slowZoom || /\b(?:motion|movement)\b/.test(text) || (motionsIn(text).length > 0 && /\b(?:add|apply|make|pan|shake|pulse|remove|give)\b/.test(text))) {
      return this.motion(text, removes);
    }
    if (/\beffects?\b/.test(text) || effectsIn(text).length > 0) return this.pictureEffect(text, removes);
    if (!files && /\b(?:add|apply|use|insert|give)\b/.test(text)) {
      if (transitionsIn(text).some((id) => id !== 'zoom_out' && id !== 'grow')) return this.transition(text, false);
      if (filtersIn(text).length > 0) return this.filter(text, false);
    }
    return null;
  }

  // Requests

  private filter(text: string, removes: boolean): TimelinePlan {
    const id = filtersIn(text)[0];
    const targets = this.effectTargets(text);
    if (removes) {
      const looked = targets.filter(({ clip }) => clip.effects?.look?.id);
      if (looked.length === 0) throw new EditRequestError('There is no filter on that clip.');
      return { summary: `Takes the filter off ${this.these(looked)}.`, actions: this.setEffects(looked, () => ({ look: null })) };
    }
    if (!id) throw new EditRequestError(`Say which filter, for example "add the Sepia filter". Some of them: ${someLabels(FILTERS)}.`);
    const percent = /(\d+(?:\.\d+)?) ?(?:%|percent)/.exec(text)?.[1];
    const strength = percent ? Math.min(1, Number(percent) / 100) : /\b(?:slightly|subtle|subtly|light|a (?:little|bit|touch))\b/.test(text) ? 0.5 : undefined;
    return {
      summary: `Puts the ${labelOf(FILTERS, id)} filter on ${this.these(targets)}${strength === undefined ? '' : ` at ${Math.round(strength * 100)}%`}.`,
      actions: this.setEffects(targets, (clip) => {
        const { temperature, tint } = clip.effects?.look ?? {};
        return { look: { id, ...(strength === undefined ? {} : { strength }), ...(temperature === undefined ? {} : { temperature }), ...(tint === undefined ? {} : { tint }) } };
      }),
    };
  }

  private transition(text: string, removes: boolean): TimelinePlan {
    const every = /\b(?:all|every|each|everything|everywhere|transitions|cuts|clips)\b/.test(text);
    const cuts = this.timeline.tracks
      .filter((track) => track.kind === 'VIDEO' && !track.locked)
      .flatMap((track) => track.clips.map((clip) => ({ track, clip })))
      .filter(({ track, clip }) => this.clipBefore(track, clip));
    const all = every && !/\b(?:this|selected) clip\b/.test(text);
    if (removes) {
      const chosen = all ? null : (this.namedClip(text) ?? this.selected());
      const having = this.placed().filter(({ track, clip }) => !track.locked && clip.effects?.transitionIn && (!chosen || clip.id === chosen.clip.id));
      if (having.length === 0) throw new EditRequestError('There is no transition there.');
      return { summary: `Removes ${plural(having.length, 'transition')}.`, actions: this.setEffects(having, () => ({ transitionIn: null })) };
    }
    if (cuts.length === 0) throw new EditRequestError('A transition goes between two clips that touch. Split a clip or add another one first.');
    const id = transitionsIn(text)[0] ?? (/\btransitions?\b|\bfade between\b/.test(text) ? 'dissolve' : null);
    if (!id) throw new EditRequestError(`Say which transition, for example "add a dissolve". Some of them: ${someLabels(TRANSITIONS)}.`);
    let targets = cuts;
    if (!all) {
      const chosen = this.namedClip(text) ?? this.selected();
      let at: Placed | undefined;
      if (chosen) {
        const after = /\bafter\b/.test(text);
        at = cuts.find(({ track, clip }) => (after ? this.clipBefore(track, clip)?.id === chosen.clip.id : clip.id === chosen.clip.id));
        if (!at) throw new EditRequestError(`"${this.nameOf(chosen.clip)}" has no clip that touches it ${after ? 'after' : 'before'} it.`);
      } else {
        const near = this.timeAt(text) ?? this.playhead();
        at = [...cuts].sort((a, b) => Math.abs(a.clip.startSeconds - near) - Math.abs(b.clip.startSeconds - near))[0];
      }
      targets = [at!];
    }
    const amount = new RegExp(TIME).exec(text.replace(new RegExp(`\\bat (?:about )?${TIME}`), ' ').replace(/@\d+@/g, ' '))?.[0];
    const wanted = Math.min(5, Math.max(0.05, amount ? this.parseTime(amount) : DEFAULT_TRANSITION_SECONDS));
    return {
      summary: `Adds ${labelOf(TRANSITIONS, id)} ${targets.length === 1 ? `at ${seconds(targets[0]!.clip.startSeconds)}, going into "${this.nameOf(targets[0]!.clip)}"` : `at ${plural(targets.length, 'cut')}`}.`,
      actions: this.setEffects(targets, (clip) => {
        const before = cuts.find((item) => item.clip.id === clip.id)!;
        const room = Math.min(clip.durationSeconds, this.clipBefore(before.track, clip)!.durationSeconds);
        return { transitionIn: { id, seconds: Math.max(0.05, Math.min(wanted, room)) } };
      }),
    };
  }

  private speed(text: string): TimelinePlan {
    if (/\b(?:ramp|gradual\w*|slowly)\b/.test(text)) throw new EditRequestError('I cannot change the speed little by little. Split the clip and give each part its own speed.');
    const all = /\b(?:all|every|each|everything|whole (?:video|timeline))\b/.test(text);
    const chosen = this.namedClip(text) ?? this.selected();
    const main = [...this.needMainTrack().clips].sort((a, b) => a.startSeconds - b.startSeconds);
    const picked = all ? main.map((clip) => ({ track: this.needMainTrack(), clip })) : chosen ? [chosen] : main.length === 1 ? [{ track: this.needMainTrack(), clip: main[0]! }] : [];
    if (picked.length === 0) throw new EditRequestError('Select the clip whose speed should change, or name its file.');
    const targets = picked.filter(({ clip }) => clip.speed !== 0 && this.assets.find((asset) => asset.id === clip.assetId)?.kind !== 'IMAGE');
    if (targets.length === 0) throw new EditRequestError('A picture or a still frame has no speed. Change its length instead.');
    for (const { track } of targets) this.unlocked(track);
    const slower = /\bslow/.test(text);
    const times = /(\d+(?:\.\d+)?) ?(?:x\b|times\b)/.exec(text)?.[1];
    const percent = /(\d+(?:\.\d+)?) ?(?:%|percent)/.exec(text)?.[1];
    const by = /\bby (?:\d+(?:\.\d+)?) ?(?:%|percent)/.test(text);
    let speed: number;
    if (/\b(?:normal|original|usual|reset)\b/.test(text)) speed = 1;
    else if (/\bhalf\b/.test(text)) speed = 0.5;
    else if (/\b(?:double|twice)\b/.test(text)) speed = slower ? 0.5 : 2;
    else if (times) speed = slower && Number(times) > 1 ? 1 / Number(times) : Number(times);
    else if (percent) speed = by ? 1 + (slower ? -1 : 1) * (Number(percent) / 100) : Number(percent) / 100;
    else if (slower) speed = 0.5;
    else if (/\b(?:faster|speed (?:\S+ ){0,3}up|increase|raise)\b/.test(text)) speed = 1.5;
    else throw new EditRequestError('Say how fast, for example "slow it down to 50%" or "make it 2x faster".');
    if (!(speed >= 0.25 && speed <= 4)) throw new EditRequestError('The speed can be from 0.25 to 4 times the normal speed.');
    speed = Math.round(speed * 1000) / 1000;
    return {
      summary: `Plays ${targets.length === 1 ? `"${this.nameOf(targets[0]!.clip)}"` : plural(targets.length, 'clip')} at ${speed === 1 ? 'normal speed' : `${speed}x speed`}.`,
      actions: targets.map(({ clip }) => ({ type: 'SetSpeed', clipId: clip.id, speed })),
    };
  }

  private fade(text: string, removes: boolean): TimelinePlan {
    if (/\b(?:audio|music|sound|voice|volume)\b/.test(text))
      throw new EditRequestError('Select the sound and set its fades in the Inspector. I can fade pictures from and to black.');
    const out = /\bfad(?:e|es|ing)\b.*\b(?:out|to black)\b/.test(text);
    const into = /\bfad(?:e|es|ing)\b.*\b(?:in|from black)\b/.test(text);
    const picked = this.namedClip(text) ?? this.selected();
    const main = [...this.needMainTrack().clips].sort((a, b) => a.startSeconds - b.startSeconds);
    if (main.length === 0) throw new EditRequestError('There are no clips on the timeline yet. Add one first.');
    const target = (first: boolean): Placed => picked ?? { track: this.unlocked(this.needMainTrack()), clip: first ? main[0]! : main.at(-1)! };
    if (!out && !into && !removes) throw new EditRequestError('Say "fade in" or "fade out".');
    const amount = new RegExp(TIME).exec(text.replace(/@\d+@/g, ' '))?.[0];
    const patches = new Map<string, { target: Placed; effects: EffectsPatch }>();
    const put = (at: Placed, effects: EffectsPatch) => {
      if (at.track.kind !== 'VIDEO') throw new EditRequestError('That needs a video or image clip. The selected clip is audio.');
      this.unlocked(at.track);
      patches.set(at.clip.id, { target: at, effects: { ...patches.get(at.clip.id)?.effects, ...effects } });
    };
    const length = (clip: TimelineClip) => Math.max(0.05, Math.min(10, clip.durationSeconds / 2, amount ? this.parseTime(amount) : 1));
    if (into || (removes && !out)) put(target(true), { fadeInSeconds: removes ? null : length(target(true).clip) });
    if (out || (removes && !into)) put(target(false), { fadeOutSeconds: removes ? null : length(target(false).clip) });
    const how = [into ? 'in from black' : '', out ? 'out to black' : ''].filter(Boolean).join(' and ');
    return {
      summary: removes ? 'Removes the fade.' : `Fades the picture ${how}.`,
      actions: [...patches.values()].map(({ target: { clip }, effects }) => ({ type: 'SetEffects', clipId: clip.id, effects })),
    };
  }

  private motion(text: string, removes: boolean): TimelinePlan {
    if (/\b(?:face|person|subject|speaker|him|her|them|eyes?)\b/.test(text))
      throw new EditRequestError('I cannot find people in the picture. I can zoom slowly into the middle of it.');
    const targets = this.effectTargets(text);
    if (removes) {
      const moving = targets.filter(({ clip }) => clip.effects?.motion);
      if (moving.length === 0) throw new EditRequestError('There is no movement on that clip.');
      return { summary: `Takes the movement off ${this.these(moving)}.`, actions: this.setEffects(moving, () => ({ motion: null })) };
    }
    const id = motionsIn(text)[0] ?? (/\bzoom\w*\b|\bken burns\b/.test(text) ? (/\bout\b/.test(text) ? 'zoom_out' : 'zoom_in') : undefined);
    if (!id) throw new EditRequestError(`Say which movement. I know ${someLabels(MOTIONS, MOTIONS.length)}.`);
    return { summary: `Gives ${this.these(targets)} the movement "${labelOf(MOTIONS, id)}".`, actions: this.setEffects(targets, () => ({ motion: id })) };
  }

  private pictureEffect(text: string, removes: boolean): TimelinePlan {
    const ids = effectsIn(text);
    // "Remove the green screen" means: take the green out of the picture.
    const key = ids.find(isKey);
    if (key) {
      const [target] = this.effectTargets(text);
      const below = this.timeline.tracks.some((track) => track.id !== target!.track.id && track.kind === 'VIDEO' && track.sortIndex < target!.track.sortIndex && this.overlapping(track, target!.clip.startSeconds, clipEnd(target!.clip)));
      if (!below) throw new EditRequestError('Put the clip on a track above the new background first. Then I can take the color out.');
      return {
        summary: `Takes the ${key === 'key_green' ? 'green' : 'blue'} out of "${this.nameOf(target!.clip)}", so what is below it shows.`,
        actions: this.setEffects([target!], (clip) => ({
          layout: clip.effects?.layout ?? { x: 0.5, y: 0.5, scale: 1 },
          videoEffects: [...(clip.effects?.videoEffects ?? []).filter((item) => !isKey(item.id)), { id: key, amount: 0.5 }],
        })),
      };
    }
    const targets = this.effectTargets(text);
    const now = (clip: TimelineClip) => this.videoEffects.get(clip.id) ?? clip.effects?.videoEffects ?? [];
    if (removes || /^(?:please )?no\b/.test(text)) {
      const having = targets.filter(({ clip }) => now(clip).some((item) => ids.length === 0 || ids.includes(item.id)));
      if (having.length === 0) throw new EditRequestError('There is no effect like that on the clip.');
      return {
        summary: `Takes ${ids.length > 0 ? ids.map((id) => labelOf(VIDEO_EFFECTS, id)).join(', ') : 'the effects'} off ${this.these(having)}.`,
        actions: this.setEffects(having, (clip) => {
          const rest = ids.length === 0 ? [] : now(clip).filter((item) => !ids.includes(item.id));
          this.videoEffects.set(clip.id, rest);
          return { videoEffects: rest.length > 0 ? rest : null };
        }),
      };
    }
    if (ids.length === 0) throw new EditRequestError(`Say which effect. I know ${someLabels(VIDEO_EFFECTS, VIDEO_EFFECTS.length)}.`);
    if (targets.some(({ clip }) => clip.effects?.layout) && ids.some((id) => id !== 'split'))
      throw new EditRequestError('That effect fills the whole frame, so it does not work on a picture on top.');
    return {
      summary: `Adds ${ids.map((id) => labelOf(VIDEO_EFFECTS, id)).join(', ')} to ${this.these(targets)}.`,
      actions: this.setEffects(targets, (clip) => {
        const next = [...now(clip).filter((item) => !ids.includes(item.id)), ...ids.map((id) => ({ id, amount: VIDEO_EFFECTS.find((item) => item.id === id)!.amount }))];
        this.videoEffects.set(clip.id, next);
        return { videoEffects: next };
      }),
    };
  }

  private onTop(text: string, removes: boolean): TimelinePlan {
    const asset = this.mentionedIn(text)[0];
    const placed = asset && this.placed().some(({ clip }) => clip.assetId === asset.id);
    if (!asset || placed) {
      const target = this.target(text);
      this.unlocked(target.track);
      const { clip, track } = target;
      if (track.kind !== 'VIDEO') throw new EditRequestError('That needs a video or image clip. The selected clip is audio.');
      if (removes) {
        if (!clip.effects?.layout) throw new EditRequestError(`"${this.nameOf(clip)}" already fills the frame.`);
        return { summary: `Makes "${this.nameOf(clip)}" fill the frame again.`, actions: this.setEffects([target], () => ({ layout: null })) };
      }
      const main = this.mainTrack();
      if (track.id === main?.id)
        throw new EditRequestError('That clip is on the main track, so there is nothing below it. Name a file to put on top, or move the clip to a track above.');
      return { summary: `Shows "${this.nameOf(clip)}" as a smaller picture on top.`, actions: this.setEffects([target], () => ({ layout: layoutIn(text) })) };
    }
    if (removes) throw new EditRequestError(`"${asset.fileName}" is not on the timeline.`);
    if (asset.kind === 'AUDIO') throw new EditRequestError(`"${asset.fileName}" has no picture.`);
    const track = trackForRole(this.timeline, 'BROLL');
    if (!track) throw new EditRequestError('This project has no B-roll track. Add a video track first.');
    this.unlocked(track);
    const end = trackEnd(this.needMainTrack());
    if (end === 0) throw new EditRequestError('Add a main clip first, so the picture has something to go on top of.');
    const span = this.spanFor(text, end, asset.kind === 'IMAGE' ? 3 : (assetLength(asset) ?? 3));
    const duration = Math.min(span.duration, assetLength(asset) ?? Infinity);
    const covered = this.overlapping(track, span.start, span.start + duration);
    if (covered) throw new EditRequestError(`"${this.nameOf(covered)}" is already on ${track.name} at that time. Move the playhead to a free spot.`);
    return {
      summary: `Puts "${asset.fileName}" on top of the video from ${seconds(span.start)} to ${seconds(span.start + duration)}.`,
      actions: [{ type: 'InsertOnTop', assetId: asset.id, startSeconds: span.start, inSeconds: 0, outSeconds: duration, layout: layoutIn(text.replace(/@\d+@/g, ' ')) }],
    };
  }

  private textOnVideo(text: string, removes: boolean): TimelinePlan {
    const texts = this.timeline.texts ?? [];
    const said = /#(\d+)#/.exec(text)?.[1];
    const words = said === undefined ? null : this.quotes[Number(said)]!;
    if (removes) {
      const at = this.range?.playheadSeconds ?? -1;
      const all = /\b(?:all|every|everything)\b/.test(text);
      const shown = texts.filter((item) => at >= item.startSeconds && at < item.startSeconds + item.durationSeconds);
      const gone = words !== null ? texts.filter((item) => item.text.toLowerCase() === words.toLowerCase()) : all || texts.length === 1 ? texts : shown;
      if (gone.length === 0) throw new EditRequestError(texts.length === 0 ? 'There is no text on the video.' : 'Move the playhead over the text to remove, or put its words in quotes.');
      return { summary: `Removes ${gone.length === 1 ? `the text "${gone[0]!.text}"` : `${gone.length} texts`}.`, actions: gone.map((item) => ({ type: 'RemoveText', textId: item.id })) };
    }
    if (words === null) throw new EditRequestError('Put the words in quotes, for example: add the title "My day" at the top.');
    if ((text.match(/#\d+#/g) ?? []).length > 1) throw new EditRequestError('Add one text at a time.');
    if (words.length > 300) throw new EditRequestError('That text is too long. Use up to 300 letters.');
    const end = timelineEnd(this.timeline);
    if (end === 0) throw new EditRequestError('Put a video or picture on the timeline first.');
    const { start, duration } = this.spanFor(text, end, 3);
    return {
      summary: `Adds the text "${words}" from ${seconds(start)} to ${seconds(start + duration)}.`,
      actions: [{ type: 'AddText', startSeconds: start, durationSeconds: duration, text: words, style: textLookIn(text) }],
    };
  }

  private sound(text: string, own: MapAsset[]): TimelinePlan {
    const sounds: SoundEffect[] = [...new Set([...own.map((asset) => SOUND_EFFECTS.find((sound) => soundFileName(sound) === asset.fileName)!), ...soundsIn(text)])];
    if (sounds.length === 0) throw new EditRequestError(`Say which sound, for example "add a whoosh". Some of them: ${someLabels(SOUND_EFFECTS)}.`);
    const end = timelineEnd(this.timeline);
    let times: number[];
    if (/\b(?:every|each|all|between)\b.*\b(?:cuts?|clips?|transitions?)\b/.test(text)) {
      const track = this.needMainTrack();
      times = track.clips.filter((clip) => this.clipBefore(track, clip)).map((clip) => clip.startSeconds).sort((a, b) => a - b);
      if (times.length === 0) throw new EditRequestError('There are no cuts on the timeline yet.');
    } else {
      times = [this.timeAt(text) ?? (/\b(?:start|beginning)\b/.test(text) ? 0 : /\bend\b/.test(text) ? -1 : this.playhead())];
    }
    const actions = sounds.flatMap((sound) =>
      times.map((at): TimelineAction => ({ type: 'AddSound', soundId: sound.id, startSeconds: at >= 0 ? at : Math.max(0, end - sound.seconds) })),
    );
    const where = times.length > 1 ? `at ${plural(times.length, 'cut')}` : times[0]! < 0 ? 'at the end' : `at ${seconds(times[0]!)}`;
    return { summary: `Adds ${sounds.map((sound) => sound.label).join(' and ')} ${where}.`, actions };
  }

  /** From where to where something new shows: a range, a time with a length, or from the playhead. */
  private spanFor(text: string, end: number, usual: number): { start: number; duration: number } {
    if (/\b(?:whole|entire|full) (?:video|time|timeline)\b|\bthroughout\b/.test(text)) return { start: 0, duration: end };
    const range = this.findRange(text);
    const length = new RegExp(`\\b(?:for|lasting) (${TIME})`).exec(text)?.[1];
    const wanted = range ? range.end - range.start : length ? this.parseTime(length) : usual;
    const place = /\b(?:at|in|near) the (?:very )?(start|beginning|end)\b/.exec(text)?.[1];
    const start = range?.start ?? this.timeAt(text) ?? (place === 'end' ? Math.max(0, end - wanted) : place ? 0 : Math.min(this.playhead(), Math.max(0, end - wanted)));
    if (start >= end - 0.1) throw new EditRequestError(`The video ends at ${seconds(end)}, before that time.`);
    return { start, duration: Math.max(0.1, Math.min(wanted, end - start)) };
  }

  private setEffects(targets: Placed[], change: (clip: TimelineClip) => EffectsPatch): TimelineAction[] {
    return targets.map(({ clip }) => ({ type: 'SetEffects', clipId: clip.id, effects: change(clip) }));
  }

  private these(targets: Placed[]): string {
    return targets.length === 1 ? `"${this.nameOf(targets[0]!.clip)}"` : plural(targets.length, 'clip');
  }

  private clipBefore(track: TimelineTrack, clip: TimelineClip): TimelineClip | undefined {
    return track.clips.find((item) => item.id !== clip.id && Math.abs(clipEnd(item) - clip.startSeconds) < 0.02);
  }

  private removeSilences(text: string): TimelinePlan {
    if (/\b(?:add|insert|keep)\b/.test(text))
      throw new EditRequestError(`I can only remove silences. ${PLANNER_HELP}`);
    const limit = this.findRange(text);
    const wholeTimeline =
      /\b(?:all|every|everything|whole|entire|timeline)\b/.test(text) &&
      !/\b(?:this|selected) clip\b/.test(text);
    const explicit = wholeTimeline ? null : (this.namedClip(text) ?? this.selected());
    const main = this.mainTrack();
    const spoken =
      [main, ...this.timeline.tracks].find((item) =>
        item?.clips.some((clip) => this.silencesOf(clip).length > 0),
      ) ?? main;
    const targets: Placed[] = explicit
      ? [explicit]
      : spoken
        ? spoken.clips.map((clip) => ({ track: spoken, clip }))
        : [];
    if (targets.length === 0)
      throw new EditRequestError('There are no clips on the timeline yet. Add one first.');
    const track = this.unlocked(targets[0]!.track);
    const cuts = targets.flatMap(({ clip }) => {
      const speed = clip.speed ?? 1;
      const sourceEnd = clip.inPointSeconds + clip.durationSeconds * speed;
      return this.silencesOf(clip).flatMap((silence) => {
        // Keep a short breath next to speech; cut right up to the clip's own edges.
        const from =
          silence.startSeconds <= clip.inPointSeconds + 0.01
            ? clip.inPointSeconds
            : silence.startSeconds + 0.1;
        const to = silence.endSeconds >= sourceEnd - 0.01 ? sourceEnd : silence.endSeconds - 0.1;
        const start = Math.max(limit?.start ?? 0, clip.startSeconds + (from - clip.inPointSeconds) / speed);
        const end = Math.min(limit?.end ?? Infinity, clip.startSeconds + (to - clip.inPointSeconds) / speed);
        const coversClip = end - start >= clip.durationSeconds - 0.05;
        return end - start >= 0.2 && !coversClip ? [{ start, end }] : [];
      });
    });
    const where = explicit ? `"${this.nameOf(explicit.clip)}"` : track.name;
    if (cuts.length === 0) {
      throw new EditRequestError(
        `I found no pauses longer than 0.4 s in ${where}${limit ? ' in that range' : ''}, so there is nothing to remove.`,
      );
    }
    const kept = [...cuts].sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, MAX_TIMELINE_ACTIONS);
    const total = kept.reduce((sum, cut) => sum + cut.end - cut.start, 0);
    const limited =
      cuts.length > kept.length
        ? ` These are the longest ${kept.length} of ${cuts.length}; run it again for the rest.`
        : '';
    return {
      summary: `Removes ${plural(kept.length, 'pause')} (${seconds(total)}) from ${where} and closes the gaps.${limited}${this.syncNote(track)}`,
      // Last cut first, so earlier cuts do not move the later ones.
      actions: kept
        .sort((a, b) => b.start - a.start)
        .map((cut) => ({
          type: 'RippleDeleteRange',
          trackId: track.id,
          startSeconds: cut.start,
          durationSeconds: cut.end - cut.start,
        })),
    };
  }

  /** Times are timeline times, like everywhere else. Only "the first N seconds" counts from the start of the clip. */
  private keepRange(text: string): TimelinePlan {
    const picked = this.namedClip(text) ?? this.selected();
    const track = this.unlocked(picked?.track ?? this.needMainTrack());
    const span = picked
      ? { start: picked.clip.startSeconds, end: clipEnd(picked.clip) }
      : { start: 0, end: trackEnd(track) };
    const first = new RegExp(`\\bfirst (${TIME})`).exec(text)?.[1];
    const range =
      this.findRange(text) ??
      this.playheadSide(text) ??
      (first ? { start: span.start, end: span.start + this.parseTime(first) } : null);
    if (!range) throw new EditRequestError('Say which part to keep, for example "keep from 1s to 3s".');
    const start = Math.max(range.start, span.start);
    const end = Math.min(range.end, span.end);
    const where = picked ? `"${this.nameOf(picked.clip)}"` : track.name;
    if (end <= start || !this.overlapping(track, start, end)) {
      const extent = picked
        ? ` It runs from ${seconds(span.start)} to ${seconds(span.end)} on the timeline.`
        : '';
      throw new EditRequestError(`There is nothing of ${where} in that timeline range.${extent}`);
    }
    // The tail goes first, so the times of the head are still right.
    const cuts = [
      { startSeconds: end, durationSeconds: span.end - end },
      { startSeconds: span.start, durationSeconds: start - span.start },
    ].filter((cut) => cut.durationSeconds > 0.001);
    if (cuts.length === 0)
      throw new EditRequestError(`That range already covers all of ${where}, so there is nothing to remove.`);
    const rest = picked ? 'the rest of that clip' : 'everything else on the track';
    return {
      summary: `Keeps timeline ${seconds(start)} to ${seconds(end)} of ${where}, removes ${rest} and closes the gap.${this.syncNote(track)}`,
      actions: cuts.map((cut) => ({ type: 'RippleDeleteRange', trackId: track.id, ...cut })),
    };
  }

  private split(text: string): TimelinePlan {
    const at = this.timeAt(text) ?? this.playhead();
    const inside = (clip: TimelineClip) => at > clip.startSeconds + 0.001 && at < clipEnd(clip) - 0.001;
    if (/\b(?:all|every|everything)\b/.test(text)) {
      const clips = this.withoutLinkedTwins(
        this.placed().filter(({ track, clip }) => !track.locked && inside(clip)),
      );
      if (clips.length === 0) throw new EditRequestError(`There is no clip at ${seconds(at)} to split.`);
      return {
        summary: `Splits ${plural(clips.length, 'clip')} at ${seconds(at)}.`,
        actions: clips.map(({ clip }) => ({ type: 'SplitClip', clipId: clip.id, atSeconds: at })),
      };
    }
    const wanted = this.namedClip(text) ?? this.selected();
    if (wanted && !inside(wanted.clip)) {
      const { clip } = wanted;
      throw new EditRequestError(
        `${seconds(at)} is not inside "${this.nameOf(clip)}" (${seconds(clip.startSeconds)} to ${seconds(clipEnd(clip))}). ` +
          'Move the playhead over it or select another clip.',
      );
    }
    const target = wanted ?? this.clipAt(at);
    if (!target)
      throw new EditRequestError(
        `There is no clip at ${seconds(at)} to split. Move the playhead over a clip.`,
      );
    this.unlocked(target.track);
    return {
      summary: `Splits "${this.nameOf(target.clip)}" at ${seconds(at)}.`,
      actions: [{ type: 'SplitClip', clipId: target.clip.id, atSeconds: at }],
    };
  }

  private trim(text: string): TimelinePlan {
    if (this.findRange(text)) {
      throw new EditRequestError(
        'Say either the new length ("trim it to 5 seconds") or how much to take off ("trim 2 seconds off the end").',
      );
    }
    const longer = /\b(?:extend|lengthen|longer)\b/.test(text);
    const head =
      new RegExp(`\\bfirst ${TIME}`).test(text) ||
      /\bbefore the playhead\b/.test(text) ||
      /\b(?:start|beginning|head|front)\b/.test(text);
    const target = this.target(text.replace(new RegExp(`\\b(?:first|last) (?=${TIME})`), ''));
    this.unlocked(target.track);
    const { clip, track } = target;
    const name = `"${this.nameOf(clip)}"`;
    const still = this.assetOf(clip)?.kind === 'IMAGE';

    // Positive takes time off, negative adds it.
    let removed: number;
    if (/\bplayhead\b/.test(text)) {
      const at = this.playhead();
      if (at <= clip.startSeconds || at >= clipEnd(clip))
        throw new EditRequestError(`The playhead is not over ${name}.`);
      removed = head ? at - clip.startSeconds : clipEnd(clip) - at;
    } else {
      const plain = text.replace(/@\d+@/g, '');
      const length = new RegExp(`\\b(?:to|be|exactly) (?:be )?(?:only )?(${TIME})`).exec(plain)?.[1];
      const amount = length ?? new RegExp(TIME).exec(plain)?.[0];
      if (!amount)
        throw new EditRequestError(
          'Say how much, for example "trim it to 5 seconds" or "trim 2 seconds off the end".',
        );
      const value = this.parseTime(amount);
      removed = length ? clip.durationSeconds - value : longer ? -value : value;
      if (length && !longer && removed < 0) {
        throw new EditRequestError(
          `${name} is ${seconds(clip.durationSeconds)} long, already shorter than ${seconds(value)}. Say "extend" to make it longer.`,
        );
      }
    }
    const durationSeconds = clip.durationSeconds - removed;
    if (Math.abs(removed) < 0.001)
      throw new EditRequestError(`${name} is already ${seconds(clip.durationSeconds)} long.`);
    if (durationSeconds < 0.03)
      throw new EditRequestError(
        `${name} is only ${seconds(clip.durationSeconds)} long, so that would remove all of it.`,
      );
    const followers = track.clips.filter(
      (item) => item.id !== clip.id && item.startSeconds >= clipEnd(clip) - 0.001,
    );
    if (removed < 0) {
      if (head)
        throw new EditRequestError(
          'I can only extend the end of a clip. Drag its left edge to extend the start.',
        );
      const speed = clip.speed ?? 1;
      const length = still ? null : assetLength(this.assetOf(clip));
      const spare =
        length === null || speed === 0 ? Infinity : Math.max(0, (length - clip.inPointSeconds) / speed - clip.durationSeconds);
      if (-removed > spare + 0.001)
        throw new EditRequestError(`The source of ${name} has only ${seconds(spare)} left after the clip.`);
      const next = followers.sort((a, b) => a.startSeconds - b.startSeconds)[0];
      if (next && next.startSeconds < clip.startSeconds + durationSeconds - 0.001) {
        throw new EditRequestError(
          `Extending ${name} would cover "${this.nameOf(next)}". Move that clip first.`,
        );
      }
    }
    const gap =
      removed > 0 && followers.length > 0
        ? ' Later clips stay where they are, so this leaves a gap; ask me to close the gaps to pull them in.'
        : '';
    const change =
      removed > 0 ? `Trims ${seconds(removed)} off the ${head ? 'start' : 'end'} of` : 'Extends the end of';
    return {
      summary: `${change} ${name}, making it ${seconds(durationSeconds)} long.${gap}`,
      actions: [
        head && !still
          ? { type: 'TrimClip', clipId: clip.id, inSeconds: clip.inPointSeconds + removed * (clip.speed ?? 1), durationSeconds }
          : { type: 'TrimClip', clipId: clip.id, durationSeconds },
      ],
    };
  }

  private remove(text: string): TimelinePlan {
    const range = this.findRange(text) ?? this.playheadSide(text);
    if (range) {
      const track = this.unlocked((this.namedClip(text) ?? this.selected())?.track ?? this.needMainTrack());
      const end = Math.min(range.end, trackEnd(track));
      if (end <= range.start || !this.overlapping(track, range.start, end))
        throw new EditRequestError(`There is nothing on ${track.name} in that range.`);
      return {
        summary: `Removes ${seconds(range.start)} to ${seconds(end)} from ${track.name} and closes the gap.${this.syncNote(track)}`,
        actions: [
          {
            type: 'RippleDeleteRange',
            trackId: track.id,
            startSeconds: range.start,
            durationSeconds: end - range.start,
          },
        ],
      };
    }
    if (
      /\b(?:track|effect|caption|title|text|transition|noise|background|person|people|object|word|um|filler)s?\b/.test(
        text,
      )
    ) {
      throw new EditRequestError(`I can only remove clips, time ranges and silences. ${PLANNER_HELP}`);
    }
    const onBroll = /\bbroll\b/.test(text);
    if (onBroll || /\b(?:all|every|everything)\b|\bclear\b.*\btimeline\b/.test(text)) {
      const kind = /\b(?:audio|music|sounds?)\b/.test(text)
        ? 'AUDIO'
        : /\bvideos?\b/.test(text)
          ? 'VIDEO'
          : null;
      const named = this.mentionedIn(text);
      const clips = this.withoutLinkedTwins(
        this.placed().filter(
          ({ track, clip }) =>
            !track.locked &&
            (!kind || track.kind === kind) &&
            (!onBroll || track.role === 'BROLL') &&
            (named.length === 0 || named.some((asset) => asset.id === clip.assetId)),
        ),
      );
      if (clips.length === 0)
        throw new EditRequestError('There are no unlocked clips like that on the timeline.');
      return {
        summary: `Deletes ${plural(clips.length, 'clip')}.`,
        actions: clips.map(({ clip }) => ({ type: 'RemoveClip', clipId: clip.id })),
      };
    }
    if (
      !/\b(?:clip|this|it|that|selected|selection|video|audio|image|photo|picture|music)\b|@\d+@/.test(text)
    ) {
      throw new EditRequestError(
        `I am not sure what to delete. Select a clip and say "delete the selected clip". ${PLANNER_HELP}`,
      );
    }
    const target = this.target(text);
    this.unlocked(target.track);
    const { clip } = target;
    const linked = clip.linkedClipId ? ' and its linked clip' : '';
    return {
      summary: `Deletes "${this.nameOf(clip)}" (${seconds(clip.startSeconds)} to ${seconds(clipEnd(clip))})${linked}.`,
      actions: [{ type: 'RemoveClip', clipId: clip.id }],
    };
  }

  private move(text: string): TimelinePlan {
    const target = this.target(text);
    this.unlocked(target.track);
    const { clip, track } = target;
    const plain = text.replace(/@\d+@/g, '');
    const amount = new RegExp(TIME).exec(plain)?.[0];
    let start: number;
    if (/\bto (?:the )?playhead\b|\bhere\b/.test(text)) start = this.playhead();
    else if (amount && /\b(?:left|earlier|back|backwards?|sooner)\b/.test(text))
      start = clip.startSeconds - this.parseTime(amount);
    else if (amount && /\b(?:right|later|forwards?|ahead)\b/.test(text))
      start = clip.startSeconds + this.parseTime(amount);
    else {
      const to = new RegExp(`\\b(?:to|at) (${TIME})`).exec(plain)?.[1];
      if (!to) {
        throw new EditRequestError(
          'Say where to move it, for example "move it to 5 seconds", "move it to the playhead" or "move it 2 seconds later".',
        );
      }
      start = this.parseTime(to);
    }
    const name = `"${this.nameOf(clip)}"`;
    if (start < 0)
      throw new EditRequestError(
        `${name} starts at ${seconds(clip.startSeconds)}, so it cannot move that far left.`,
      );
    if (Math.abs(start - clip.startSeconds) < 0.001) throw new EditRequestError(`${name} is already there.`);
    const covered = this.overlapping(track, start, start + clip.durationSeconds, clip.id);
    if (covered) {
      throw new EditRequestError(
        `At ${seconds(start)} ${name} would cover "${this.nameOf(covered)}". Pick a free spot, or ask me to put it before or after another clip.`,
      );
    }
    return {
      summary: `Moves ${name} from ${seconds(clip.startSeconds)} to ${seconds(start)}.`,
      actions: [{ type: 'MoveClip', clipId: clip.id, startSeconds: start }],
    };
  }

  private reorder(text: string): TimelinePlan {
    const mentioned = this.mentionedIn(text);
    const inPlace = (track: TimelineTrack) =>
      [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds);
    let track = this.needMainTrack();
    let ordered = inPlace(track);
    let how: string;
    const relation = /\b(before|after) @(\d+)@/.exec(text);
    if (/\breverse\b/.test(text)) {
      ordered.reverse();
      how = 'in reverse order';
    } else if (/\bby (?:file ?)?name\b|\balphabetical/.test(text)) {
      ordered.sort((a, b) => this.nameOf(a).localeCompare(this.nameOf(b), undefined, { numeric: true }));
      how = 'by name';
    } else if (/\b(?:shortest|longest)\b|\bby (?:length|duration)\b/.test(text)) {
      const direction = /\blongest\b/.test(text) ? -1 : 1;
      ordered.sort((a, b) => direction * (a.durationSeconds - b.durationSeconds));
      how = direction === 1 ? 'from shortest to longest' : 'from longest to shortest';
    } else if (mentioned.length >= 2 && !relation) {
      const rank = (clip: TimelineClip) => {
        const position = mentioned.findIndex((asset) => asset.id === clip.assetId);
        return position === -1 ? mentioned.length : position;
      };
      if (mentioned.some((asset) => !ordered.some((clip) => clip.assetId === asset.id))) {
        throw new EditRequestError(`Every file you name has to be on ${track.name} first.`);
      }
      ordered.sort((a, b) => rank(a) - rank(b));
      how = 'in the order you gave';
    } else {
      const place = /\b(first|last)$|\bto the (start|beginning|front|end)\b/.exec(text);
      if (!relation && !place) {
        throw new EditRequestError(
          'Say how to order the clips: by name, shortest first, longest first, reversed, or "put X first".',
        );
      }
      const target = this.target(text.slice(0, (relation ?? place)!.index));
      track = target.track;
      const others = inPlace(track).filter((clip) => clip.id !== target.clip.id);
      const toEnd = place?.[1] === 'last' || place?.[2] === 'end';
      let index = toEnd ? others.length : 0;
      if (relation) {
        const anchorAsset = this.mentioned[Number(relation[2])]!;
        const anchor = others.findIndex((clip) => clip.assetId === anchorAsset.id);
        if (anchor === -1)
          throw new EditRequestError(`"${anchorAsset.fileName}" is not another clip on ${track.name}.`);
        index = relation[1] === 'after' ? anchor + 1 : anchor;
        how = `with "${this.nameOf(target.clip)}" ${relation[1]} "${anchorAsset.fileName}"`;
      } else how = `with "${this.nameOf(target.clip)}" ${toEnd ? 'last' : 'first'}`;
      ordered = [...others.slice(0, index), target.clip, ...others.slice(index)];
    }
    this.unlocked(track);
    if (ordered.length < 2) throw new EditRequestError(`${track.name} needs at least two clips to reorder.`);
    const before = inPlace(track);
    if (ordered.every((clip, i) => clip.id === before[i]!.id))
      throw new EditRequestError('The clips are already in that order.');
    return {
      summary: `Arranges ${plural(ordered.length, 'clip')} on ${track.name} ${how}, end to end from the start.`,
      actions: [{ type: 'ReorderClips', trackId: track.id, clipIds: ordered.map((clip) => clip.id) }],
    };
  }

  private closeGaps(): TimelinePlan {
    const track = this.unlocked(this.selected()?.track ?? this.needMainTrack());
    const actions: TimelineAction[] = [];
    let cursor = 0;
    for (const clip of [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds)) {
      const start = Math.min(clip.startSeconds, cursor);
      if (clip.startSeconds > start + 0.001)
        actions.push({ type: 'MoveClip', clipId: clip.id, startSeconds: start });
      cursor = Math.max(cursor, start + clip.durationSeconds);
    }
    if (actions.length === 0) throw new EditRequestError(`There are no gaps on ${track.name}.`);
    return {
      summary: `Closes the gaps on ${track.name} by moving ${plural(actions.length, 'clip')} left.${this.syncNote(track)}`,
      actions,
    };
  }

  private add(text: string): TimelinePlan {
    const named = this.mentionedIn(text);
    if (
      named.length === 0 &&
      /\b(?:captions?|subtitles?|titles?|text|transitions?|fades?|effects?|filters?|music|voice ?over|track)\b/.test(
        text,
      )
    ) {
      throw new EditRequestError(`I can only add media you have imported. ${PLANNER_HELP}`);
    }
    let assets = named;
    if (assets.length === 0) {
      const wantsAll = /\b(?:all|every|everything|rest|remaining|unused)\b/.test(text);
      const kinds = {
        IMAGE: /\b(?:images?|photos?|pictures?|stills?)\b/,
        VIDEO: /\bvideos?\b/,
        AUDIO: /\baudio\b/,
      };
      const pool = this.assets.filter(
        (asset) =>
          !Object.values(kinds).some((pattern) => pattern.test(text)) || kinds[asset.kind].test(text),
      );
      if (pool.length === 0)
        throw new EditRequestError('There is no imported media like that in this project.');
      if (!wantsAll && pool.length > 1)
        throw new EditRequestError('Say which file to add by name, or "add all media".');
      const placed = new Set(this.placed().map(({ clip }) => clip.assetId));
      assets = wantsAll ? pool.filter((asset) => !placed.has(asset.id)) : pool;
      if (assets.length === 0) throw new EditRequestError('All of that media is already on the timeline.');
    }
    const at = this.timeAt(text) ?? (/\b(?:playhead|here)\b/.test(text) ? this.playhead() : null);
    const source = assets.length === 1 ? this.findRange(text) : null;
    const cursors = new Map<string, number>();
    const actions = assets.map((asset): TimelineAction => {
      const track = this.unlocked(asset.kind === 'AUDIO' ? this.needAudioTrack() : this.needMainTrack());
      const startSeconds = cursors.get(track.id) ?? at ?? trackEnd(track);
      const length = assetLength(asset);
      if (source && length !== null && source.end > length + 0.001)
        throw new EditRequestError(`"${asset.fileName}" is only ${seconds(length)} long.`);
      const durationSeconds = source ? source.end - source.start : (length ?? 3);
      const covered = this.overlapping(track, startSeconds, startSeconds + durationSeconds);
      if (covered) {
        throw new EditRequestError(
          `At ${seconds(startSeconds)} "${asset.fileName}" would cover "${this.nameOf(covered)}" on ${track.name}. Add it at the end, or ask for it as B-roll.`,
        );
      }
      cursors.set(track.id, startSeconds + durationSeconds);
      const placement = { assetId: asset.id, trackKind: track.kind, trackRole: track.role, startSeconds };
      return source
        ? { type: 'InsertClipSegment', ...placement, inSeconds: source.start, outSeconds: source.end }
        : { type: 'AddClip', ...placement };
    });
    const what = assets.length === 1 ? `"${assets[0]!.fileName}"` : plural(assets.length, 'file');
    const part = source ? ` (${seconds(source.start)} to ${seconds(source.end)} of the source)` : '';
    return {
      summary: `Adds ${what}${part} ${at === null ? 'after the existing clips' : `at ${seconds(at)}`}.`,
      actions,
    };
  }

  private broll(text: string): TimelinePlan {
    const track = trackForRole(this.timeline, 'BROLL');
    if (!track) throw new EditRequestError('This project has no B-roll track. Add a video track first.');
    this.unlocked(track);
    const main = this.needMainTrack();
    const end = trackEnd(main);
    if (end === 0) throw new EditRequestError('Add a main clip first, so the B-roll has something to cover.');
    const onMain = new Set(main.clips.map((clip) => clip.assetId));
    const asset =
      this.mentionedIn(text)[0] ?? this.assets.find((item) => item.kind !== 'AUDIO' && !onMain.has(item.id));
    if (!asset) {
      throw new EditRequestError(
        'Every clip is already used on the main track. Import another video or image for the B-roll, or name the file to use.',
      );
    }
    if (asset.kind === 'AUDIO')
      throw new EditRequestError(`"${asset.fileName}" is audio, so it cannot be B-roll.`);
    const range = this.findRange(text);
    let start: number;
    let wanted = 3;
    if (range) {
      start = range.start;
      wanted = range.end - range.start;
    } else if (/\bmiddle\b/.test(text)) {
      start = end / 3;
      wanted = end / 3;
    } else if (/\b(?:over|cover)\b.*\b(?:selected|this|selection)\b/.test(text)) {
      const target = this.selected();
      if (!target) throw new EditRequestError('Select the clip to cover first.');
      start = target.clip.startSeconds;
      wanted = target.clip.durationSeconds;
    } else start = this.timeAt(text) ?? this.playhead();
    const lengthText = new RegExp(`\\b(?:for|lasting) (${TIME})`).exec(text)?.[1];
    if (lengthText) wanted = this.parseTime(lengthText);
    if (start >= end - 0.1) {
      throw new EditRequestError(
        `The main track ends at ${seconds(end)}. Move the playhead over the clip the B-roll should cover.`,
      );
    }
    const duration = Math.min(wanted, assetLength(asset) ?? Infinity, end - start);
    const covered = this.overlapping(track, start, start + duration);
    if (covered)
      throw new EditRequestError(
        `"${this.nameOf(covered)}" is already on ${track.name} at that time. Move the playhead to a free spot.`,
      );
    return {
      summary:
        `Places the first ${seconds(duration)} of "${asset.fileName}" on ${track.name} at ${seconds(start)}, over the main video. ` +
        'The file was picked without looking at its content.',
      actions: [
        {
          type: 'InsertClipSegment',
          assetId: asset.id,
          trackKind: 'VIDEO',
          trackRole: 'BROLL',
          startSeconds: start,
          inSeconds: 0,
          outSeconds: duration,
          label: 'B-roll',
        },
      ],
    };
  }

  private duck(text: string): TimelinePlan {
    if (!trackForRole(this.timeline, 'BROLL')?.clips.length) {
      throw new EditRequestError(
        'Ducking lowers audio while B-roll is on screen, and there is no B-roll on the timeline yet.',
      );
    }
    const wanted = this.namedClip(text) ?? this.selected();
    const linked = wanted?.clip.linkedClipId
      ? findTimelineClip(this.timeline, wanted.clip.linkedClipId)
      : null;
    const primary = trackForRole(this.timeline, 'PRIMARY_AUDIO');
    const fallback = primary?.clips[0] ? { track: primary, clip: primary.clips[0] } : null;
    const target = [wanted, linked].find((item) => item?.track.kind === 'AUDIO') ?? fallback;
    if (!target)
      throw new EditRequestError('Ducking works on clips on an audio track, and there are none yet.');
    this.unlocked(target.track);
    const db = Number(/(\d+(?:\.\d+)?) ?db\b/.exec(text)?.[1] ?? 18);
    if (db < 1 || db > 40) throw new EditRequestError('Ducking can be between 1 and 40 dB.');
    return {
      summary: `Lowers "${this.nameOf(target.clip)}" by ${db} dB while B-roll is on screen.`,
      actions: [{ type: 'ApplyPrimitive', name: 'duck', clipId: target.clip.id, params: { gainDb: -db } }],
    };
  }

  private color(text: string): TimelinePlan {
    const strength = /\b(?:slightly|a (?:little|bit|touch)|subtly)\b/.test(text)
      ? 0.5
      : /\b(?:a lot|much|very|way|strongly)\b/.test(text)
        ? 2
        : 1;
    const percent = /(\d+(?:\.\d+)?) ?(?:%|percent)/.exec(text)?.[1];
    if (percent && /\bto \d/.test(text))
      throw new EditRequestError(
        'Say how much to change it by, for example "brighten by 20%". Exact values are in the Inspector.',
      );
    const less = /\b(?:less|lower|reduce|decrease|down|drop|soften)\b/.test(text) ? -1 : 1;
    const step = (base: number) => (percent ? Number(percent) / 100 : base * strength);
    const bound = (value: number, min: number, max: number) =>
      Math.round(Math.min(max, Math.max(min, value)) * 1000) / 1000;
    const adjust = (before: Color): Color => {
      if (/\breset\b/.test(text)) return NEUTRAL;
      let { brightness, contrast, saturation } = before;
      if (/\b(?:brighten|brighter|brightness)\b/.test(text)) brightness += less * step(0.1);
      if (/\b(?:darken|darker)\b/.test(text)) brightness -= step(0.1);
      if (/\bcontrast\b/.test(text)) contrast += less * step(0.15);
      if (/\bmonochrome\b|\b(?:remove|no) (?:the )?colou?rs?\b/.test(text)) saturation = 0;
      else if (/\bdesaturate\b/.test(text)) saturation -= step(0.3);
      else if (/\b(?:saturat\w*|vibrant|colou?rful|vivid)\b/.test(text)) saturation += less * step(0.3);
      return {
        brightness: bound(brightness, -1, 1),
        contrast: bound(contrast, 0.5, 2),
        saturation: bound(saturation, 0, 3),
      };
    };
    const targets = this.effectTargets(text);
    let changes = '';
    const actions = targets.flatMap(({ clip }): TimelineAction[] => {
      const before = this.colors.get(clip.id) ?? clip.color ?? NEUTRAL;
      const after = adjust(before);
      const changed = (['brightness', 'contrast', 'saturation'] as const).filter(
        (key) => after[key] !== before[key],
      );
      if (changed.length === 0) return [];
      this.colors.set(clip.id, after);
      changes = changed.map((key) => `${key} ${before[key]} to ${after[key]}`).join(', ');
      return [{ type: 'ApplyPrimitive', name: 'color', clipId: clip.id, params: after }];
    });
    if (actions.length === 0)
      throw new EditRequestError('That colour setting is already in place or at its limit.');
    const what =
      targets.length === 1
        ? `"${this.nameOf(targets[0]!.clip)}": ${changes}`
        : plural(actions.length, 'clip');
    return { summary: `Adjusts the colour of ${what}.`, actions };
  }

  private zoom(text: string): TimelinePlan {
    if (/\b(?:face|person|subject|speaker|him|her|them|eyes?)\b/.test(text)) {
      throw new EditRequestError(
        'I cannot find people in the picture. I can zoom to the centre, left, right, top or bottom.',
      );
    }
    const out = /\bzoom(?:ed)? out\b|\b(?:reset|remove|no)\b/.test(text);
    const times = /(\d+(?:\.\d+)?) ?(?:x|times)\b/.exec(text)?.[1];
    const percent = /(\bto )?(\d+(?:\.\d+)?) ?(?:%|percent)/.exec(text);
    const x = /\bleft\b/.test(text) ? 0 : /\bright\b/.test(text) ? 1 : null;
    const y = /\b(?:top|upper)\b/.test(text) ? 0 : /\b(?:bottom|lower)\b/.test(text) ? 1 : null;
    const factor = 1 + Number(percent?.[2] ?? 25) / 100;
    const targets = this.effectTargets(text);
    let shown = 1;
    const actions = targets.map(({ clip }): TimelineAction => {
      const current = clip.transform?.scale ?? 1;
      const exact = times ? Number(times) : percent?.[1] ? Number(percent[2]) / 100 : null;
      const scale = Math.round((exact ?? (out ? current / factor : current * factor)) * 100) / 100;
      if (out && (current <= 1 || scale < 1.05)) {
        throw new EditRequestError(
          'I cannot take a clip back to full frame from here. Select it and set Zoom to 100% in the Inspector.',
        );
      }
      if (scale < 1.05 || scale > 4) throw new EditRequestError('Zoom can be between 1.05x and 4x.');
      shown = scale;
      const params = { scale, x: x ?? clip.transform?.x ?? 0.5, y: y ?? clip.transform?.y ?? 0.5 };
      return { type: 'ApplyPrimitive', name: 'punch_in', clipId: clip.id, params };
    });
    const what =
      targets.length === 1
        ? `"${this.nameOf(targets[0]!.clip)}" to ${shown}x`
        : plural(targets.length, 'clip');
    return { summary: `Zooms ${what} for the whole clip.`, actions };
  }

  // Finding clips, times and tracks

  private placed(): Placed[] {
    return this.timeline.tracks.flatMap((track) => track.clips.map((clip) => ({ track, clip })));
  }

  /** An edit to one linked clip applies to its partner too, so only one of each pair is listed. */
  private withoutLinkedTwins(clips: Placed[]): Placed[] {
    const covered = new Set<string>();
    return clips.filter(({ clip }) => {
      if (covered.has(clip.id)) return false;
      if (clip.linkedClipId) covered.add(clip.linkedClipId);
      return true;
    });
  }

  private assetOf(clip: TimelineClip): MapAsset | undefined {
    return this.assets.find((asset) => asset.id === clip.assetId);
  }

  private nameOf(clip: TimelineClip): string {
    return clip.label ?? this.assetOf(clip)?.fileName ?? 'clip';
  }

  private silencesOf(clip: TimelineClip): { startSeconds: number; endSeconds: number }[] {
    const from = clip.inPointSeconds;
    const to = from + clip.durationSeconds * (clip.speed ?? 1);
    return (this.assetOf(clip)?.index?.silenceRanges ?? [])
      .map((range) => ({
        startSeconds: Math.max(from, range.startSeconds),
        endSeconds: Math.min(to, range.endSeconds),
      }))
      .filter((range) => range.endSeconds > range.startSeconds);
  }

  private mainTrack(): TimelineTrack | undefined {
    return (
      trackForRole(this.timeline, 'PRIMARY_VIDEO') ??
      this.timeline.tracks.find((track) => track.kind === 'VIDEO')
    );
  }

  private needMainTrack(): TimelineTrack {
    const track = this.mainTrack();
    if (!track) throw new EditRequestError('The project has no video track.');
    return track;
  }

  private needAudioTrack(): TimelineTrack {
    const track =
      trackForRole(this.timeline, 'PRIMARY_AUDIO') ??
      this.timeline.tracks.find((item) => item.kind === 'AUDIO');
    if (!track) throw new EditRequestError('The project has no audio track.');
    return track;
  }

  private unlocked(track: TimelineTrack): TimelineTrack {
    if (track.locked) throw new EditRequestError(`${track.name} is locked. Unlock it first.`);
    return track;
  }

  private overlapping(
    track: TimelineTrack,
    start: number,
    end: number,
    ignoreId?: string,
  ): TimelineClip | undefined {
    return track.clips.find(
      (clip) => clip.id !== ignoreId && clip.startSeconds < end - 0.002 && clipEnd(clip) > start + 0.002,
    );
  }

  private selected(): Placed | null {
    return this.range?.selectedClipId ? findTimelineClip(this.timeline, this.range.selectedClipId) : null;
  }

  /** The clip on screen at a time: highest video track first, then audio. */
  private clipAt(at: number): Placed | null {
    const order = ({ track }: Placed) => (track.kind === 'VIDEO' ? 1000 : 0) + track.sortIndex;
    const hits = this.placed().filter(
      ({ track, clip }) => !track.muted && at >= clip.startSeconds && at < clipEnd(clip),
    );
    return hits.sort((a, b) => order(b) - order(a))[0] ?? null;
  }

  private mentionedIn(text: string): MapAsset[] {
    return [...new Set([...text.matchAll(/@(\d+)@/g)].map((match) => this.mentioned[Number(match[1])]!))];
  }

  /** A clip the text points at by file name, position or playhead. */
  private namedClip(text: string): Placed | null {
    const asset = this.mentionedIn(text)[0];
    if (asset) {
      const matches = this.placed().filter(({ clip }) => clip.assetId === asset.id);
      if (matches.length === 0) throw new EditRequestError(`"${asset.fileName}" is not on the timeline yet.`);
      const pictures = matches.filter(({ track }) => track.kind === 'VIDEO');
      const pool = pictures.length > 0 ? pictures : matches;
      const chosen =
        pool.find(({ clip }) => clip.id === this.range?.selectedClipId) ??
        (pool.length === 1 ? pool[0] : undefined);
      if (!chosen)
        throw new EditRequestError(
          `"${asset.fileName}" is on the timeline ${pool.length} times. Select the one you mean and say "this clip".`,
        );
      return chosen;
    }
    const position = /\b(first|second|third|fourth|fifth|last) (?:(video|audio) )?(?:clip|video|shot)\b/.exec(
      text,
    );
    if (position) {
      const track = position[2] === 'audio' ? this.needAudioTrack() : this.needMainTrack();
      const clips = [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds);
      const clip = position[1] === 'last' ? clips.at(-1) : clips[ORDINALS.indexOf(position[1]!)];
      if (!clip)
        throw new EditRequestError(
          `${track.name} has ${plural(clips.length, 'clip')}, so there is no ${position[1]} one.`,
        );
      return { track, clip };
    }
    if (/\bclip (?:at|under) the playhead\b/.test(text)) {
      const clip = this.clipAt(this.playhead());
      if (!clip) throw new EditRequestError('There is no clip under the playhead.');
      return clip;
    }
    return null;
  }

  private target(text: string): Placed {
    const named = this.namedClip(text) ?? this.selected();
    if (named) return named;
    if (/\b(?:selected|selection)\b/.test(text))
      throw new EditRequestError('No clip is selected. Click a clip in the timeline first.');
    const placed = this.placed();
    if (placed.length === 0)
      throw new EditRequestError('There are no clips on the timeline yet. Add one first.');
    if (placed.length === 1) return placed[0]!;
    throw new EditRequestError('Select the clip you mean in the timeline, or name its file.');
  }

  private effectTargets(text: string): Placed[] {
    if (/\b(?:all|every|everything|whole|entire)\b/.test(text)) {
      const clips = this.placed().filter(({ track }) => track.kind === 'VIDEO' && !track.locked);
      if (clips.length === 0)
        throw new EditRequestError('There are no unlocked video clips on the timeline.');
      return clips;
    }
    let target = this.target(text);
    if (target.track.kind === 'AUDIO') {
      const partner = target.clip.linkedClipId
        ? findTimelineClip(this.timeline, target.clip.linkedClipId)
        : null;
      if (partner?.track.kind !== 'VIDEO')
        throw new EditRequestError('That needs a video or image clip. The selected clip is audio.');
      target = partner;
    }
    this.unlocked(target.track);
    return [target];
  }

  private playhead(): number {
    if (!this.range || !Number.isFinite(this.range.playheadSeconds)) {
      throw new EditRequestError(
        'I do not know where the playhead is. Give a time, for example "at 5 seconds".',
      );
    }
    return Math.max(0, this.range.playheadSeconds);
  }

  private parseTime(value: string): number {
    const clock = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(value.trim());
    if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
    const match = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/.exec(value.trim());
    const amount = Number(match?.[1]);
    const unit = match?.[2] ?? '';
    if (/^(?:ms|milli)/.test(unit)) return amount / 1000;
    if (unit.startsWith('m')) return amount * 60;
    if (unit.startsWith('f')) return amount / this.timeline.frameRate;
    return amount;
  }

  private timeAt(text: string): number | null {
    const match = new RegExp(`\\bat (?:about )?(${TIME})`).exec(text);
    return match ? this.parseTime(match[1]!) : null;
  }

  /** "from 2s to 5s", "2-5s", "1:10 to 1:20". A bare "2 to 5" with neither "from" nor a unit is not a time range. */
  private findRange(text: string): { start: number; end: number } | null {
    const match = new RegExp(`(\\bfrom )?(${TIME})\\s*(?:-|to|until)\\s*(${TIME})`).exec(
      text.replace(/@\d+@/g, ' '),
    );
    if (!match || (!match[1] && !/[a-z:]/.test(`${match[2]}${match[3]}`))) return null;
    const unit = /[a-z]+$/.exec(match[3]!.trim())?.[0] ?? '';
    const start = this.parseTime(/[a-z:]/.test(match[2]!) ? match[2]! : `${match[2]!.trim()} ${unit}`);
    const end = this.parseTime(match[3]!);
    if (end <= start)
      throw new EditRequestError(`That range ends before it starts (${seconds(start)} to ${seconds(end)}).`);
    return { start, end };
  }

  private playheadSide(text: string): { start: number; end: number } | null {
    const side = /\b(?:everything|all|the rest) (before|after) (?:the playhead|this point|here)\b/.exec(
      text,
    )?.[1];
    if (!side) return null;
    return side === 'before' ? { start: 0, end: this.playhead() } : { start: this.playhead(), end: Infinity };
  }

  private syncNote(track: TimelineTrack): string {
    const others = this.timeline.tracks.some(
      (item) => item.id !== track.id && item.clips.some((clip) => !clip.linkedClipId),
    );
    return others ? ' Unlinked clips on other tracks do not move, so check their timing.' : '';
  }

  private display(text: string): string {
    return text
      .replace(/@(\d+)@/g, (_all, index: string) => this.mentioned[Number(index)]!.fileName)
      .replace(/#(\d+)#/g, (_all, index: string) => `"${this.quotes[Number(index)]}"`)
      .replace(/\bbroll\b/g, 'B-roll')
      .slice(0, 120);
  }
}

export function planTimelineEdit(input: {
  instruction: string;
  timeline: TimelineSummary;
  assets: MapAsset[];
  range?: EditRangeContext | null;
}): TimelinePlan {
  return new Planner(input.instruction, input.timeline, input.assets, input.range ?? null).plan();
}
