/**
 * Picks the few words of a caption that carry it: numbers, prices, names and strong words. Simple rules that work in
 * several languages, so they miss things, and the user can change every word by hand.
 */

const STRONG = new Set(
  [
    // English
    'free never always secret best worst biggest stop now money love hate huge amazing insane crazy mistake mistakes important easy easiest fast faster dangerous win lose save instantly proven guaranteed nobody everyone impossible perfect powerful warning banned viral million millions billion thousand zero double half',
    // Spanish and Portuguese
    'gratis nunca siempre secreto mejor peor dinero amor increíble error errores importante fácil rápido peligroso nadie todos imposible perfecto ahora millón millones cero grátis sempre segredo melhor pior dinheiro incrível erro erros rápido perigoso ninguém impossível perfeito agora milhão milhões',
    // French
    'gratuit jamais toujours meilleur pire argent amour incroyable erreur erreurs facile rapide dangereux personne parfait maintenant million millions zéro',
    // German
    'kostenlos niemals nie immer geheimnis beste besten schlimmste geld liebe unglaublich fehler wichtig schnell gefährlich niemand jeder unmöglich perfekt jetzt million millionen null',
    // Italian
    'gratuito mai sempre segreto migliore peggiore soldi amore incredibile errore errori facile veloce pericoloso nessuno impossibile perfetto adesso milione milioni',
    // Indonesian and Turkish
    'gratis rahasia terbaik terburuk uang cinta kesalahan penting mudah cepat berbahaya sekarang juta bedava asla sır iyi kötü aşk hata önemli kolay hızlı tehlikeli şimdi milyon',
  ]
    .join(' ')
    .split(' '),
);
/** Written with a capital in English although they are no names. */
const NOT_A_NAME = new Set("i i'm i'll i've i'd ok okay".split(' '));
const UNIT = /^(%|percent|prozent|por|pour|dollars?|euros?|pounds?|pesos?|reais|yen|naira|rupees?|million|millions|billion|thousand|hundred|k|kg|km|hours?|days?|weeks?|months?|years?|minutes?|seconds?|x|times)$/i;

const bare = (word: string) => word.replace(/^[^\p{L}\p{N}$€£¥₹₦#@]+|[^\p{L}\p{N}%€£¥₹₦]+$/gu, '');
/** The end of a sentence. */
export const ENDS = /[.!?…:。！？]["'”’)]?$/;

/** Whether a capital inside a sentence means a name. Not in captions all in capitals, nor in German, where every noun has one. */
export function capitalsAreNames(words: readonly string[]): boolean {
  const inside = words.filter((word, i) => i > 0 && !ENDS.test(words[i - 1]!) && /^\p{L}/u.test(bare(word)) && !NOT_A_NAME.has(bare(word).toLowerCase()));
  const capitals = inside.filter((word) => /^\p{Lu}/u.test(bare(word))).length;
  return capitals <= Math.max(2, inside.length * 0.18);
}

/**
 * The places of the key words of one caption, at most about a third of it and never more than two. `opens` tells that a
 * sentence starts here, where a capital says nothing.
 */
export function keyWords(words: readonly string[], { opens = true, names = true, most = 2 } = {}): number[] {
  const scores = words.map((word, i) => {
    const text = bare(word);
    const small = text.toLowerCase();
    if (/[$€£¥₹₦%]/.test(text) && /\p{N}/u.test(text)) return 5;
    if (/\p{N}/u.test(text)) return UNIT.test(bare(words[i + 1] ?? '')) ? 4 : 3;
    if (STRONG.has(small)) return 2.5;
    const starts = i === 0 ? opens : ENDS.test(words[i - 1]!);
    if (names && !starts && /^\p{Lu}[\p{L}'’-]*\p{Ll}/u.test(text) && !NOT_A_NAME.has(small)) return 2;
    return 0;
  });
  const limit = Math.min(most, Math.max(1, Math.floor(words.length / 3)));
  return scores
    .map((score, i) => ({ score, i }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map(({ i }) => i)
    .sort((a, b) => a - b);
}
