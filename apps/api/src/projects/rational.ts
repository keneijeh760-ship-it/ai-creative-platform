import type { RationalTime } from '@acp/contracts';

/**
 * Clip times are stored in 32-bit integer columns. The contract helpers multiply denominators without reducing, so a few
 * chained millisecond values overflow the column and the command fails. These always return a reduced, storable fraction.
 */
const MAX_INT32 = 2_147_483_647n;
/** Common video timebase, used only when a reduced value still does not fit. Good to about 6.6 hours. */
const FALLBACK_DENOMINATOR = 90_000n;

export function addRational(a: RationalTime, b: RationalTime): RationalTime {
  return reduce(
    BigInt(a.numerator) * BigInt(b.denominator) + BigInt(b.numerator) * BigInt(a.denominator),
    BigInt(a.denominator) * BigInt(b.denominator),
  );
}

export function subtractRational(a: RationalTime, b: RationalTime): RationalTime {
  return addRational(a, { numerator: -b.numerator, denominator: b.denominator });
}

function reduce(numerator: bigint, denominator: bigint): RationalTime {
  const divisor = gcd(abs(numerator), denominator);
  let n = numerator / divisor;
  let d = denominator / divisor;
  if (abs(n) > MAX_INT32 || d > MAX_INT32) {
    const scaled = n * FALLBACK_DENOMINATOR;
    n = (scaled + (scaled < 0n ? -d : d) / 2n) / d;
    d = FALLBACK_DENOMINATOR;
  }
  return { numerator: Number(n), denominator: Number(d) };
}

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a === 0n ? 1n : a;
}
