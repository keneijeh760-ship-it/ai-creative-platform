import { addRational, subtractRational } from './rational';

describe('timeline rational arithmetic', () => {
  it('keeps chained millisecond durations inside 32-bit columns', () => {
    let end = { numerator: 0, denominator: 1 };
    for (let i = 0; i < 500; i += 1) {
      end = addRational(end, { numerator: 4021 + i, denominator: i % 2 ? 1000 : 1001 });
      expect(Math.abs(end.numerator)).toBeLessThanOrEqual(2_147_483_647);
      expect(end.denominator).toBeLessThanOrEqual(2_147_483_647);
    }
  });

  it('returns exact reduced results', () => {
    expect(addRational({ numerator: 1500, denominator: 1000 }, { numerator: 1, denominator: 2 })).toEqual({
      numerator: 2,
      denominator: 1,
    });
    expect(subtractRational({ numerator: 1, denominator: 2 }, { numerator: 3, denominator: 4 })).toEqual({
      numerator: -1,
      denominator: 4,
    });
  });
});
