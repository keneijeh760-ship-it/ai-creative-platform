import type { RationalTime } from '@acp/contracts';
import { LocalProjectError } from './local-projects';

/**
 * Exact timeline arithmetic. The contract helpers multiply denominators without reducing, so a chain of linked edits
 * outgrows 2^53 and silently loses precision. These compute in BigInt and always return a reduced fraction.
 */

/** Holds every millisecond, 48 kHz sample and 24/25/30/60 fps frame. Used only if a reduced value is still too large. */
const FALLBACK_DENOMINATOR = 1_440_000n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export const ZERO: RationalTime = { numerator: 0, denominator: 1 };

export function addRational(a: RationalTime, b: RationalTime): RationalTime {
  const [an, ad, bn, bd] = parts(a, b);
  return reduce(an * bd + bn * ad, ad * bd);
}

export function subtractRational(a: RationalTime, b: RationalTime): RationalTime {
  const [an, ad, bn, bd] = parts(a, b);
  return reduce(an * bd - bn * ad, ad * bd);
}

/** Speeds have at most three decimals. */
const SPEED_UNITS = 1000;

/** Source time that goes by in a length of timeline. */
export function toSourceTime(length: RationalTime, speed: number): RationalTime {
  return reduce(BigInt(length.numerator) * BigInt(Math.round(speed * SPEED_UNITS)), BigInt(length.denominator) * BigInt(SPEED_UNITS));
}

/** Timeline that a length of source takes. A held frame uses no source, so there is no answer for it. */
export function toTimelineTime(length: RationalTime, speed: number): RationalTime {
  return reduce(BigInt(length.numerator) * BigInt(SPEED_UNITS), BigInt(length.denominator) * BigInt(Math.round(speed * SPEED_UNITS)));
}

export function compareRational(a: RationalTime, b: RationalTime): number {
  const [an, ad, bn, bd] = parts(a, b);
  const difference = an * bd - bn * ad;
  return difference > 0n ? 1 : difference < 0n ? -1 : 0;
}

function parts(a: RationalTime, b: RationalTime): [bigint, bigint, bigint, bigint] {
  return [BigInt(a.numerator), BigInt(a.denominator), BigInt(b.numerator), BigInt(b.denominator)];
}

function reduce(numerator: bigint, denominator: bigint): RationalTime {
  const divisor = gcd(numerator < 0n ? -numerator : numerator, denominator);
  let n = numerator / divisor;
  let d = denominator / divisor;
  if (!isSafe(n) || !isSafe(d)) {
    const scaled = n * FALLBACK_DENOMINATOR;
    const rounded = (scaled + (scaled < 0n ? -d : d) / 2n) / d;
    const next = gcd(rounded < 0n ? -rounded : rounded, FALLBACK_DENOMINATOR);
    n = rounded / next;
    d = FALLBACK_DENOMINATOR / next;
    if (!isSafe(n))
      throw new LocalProjectError('That position is too far along the timeline.', 'INVALID_INPUT');
  }
  return { numerator: Number(n), denominator: Number(d) };
}

function isSafe(value: bigint): boolean {
  return value <= MAX_SAFE && value >= -MAX_SAFE;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a === 0n ? 1n : a;
}
