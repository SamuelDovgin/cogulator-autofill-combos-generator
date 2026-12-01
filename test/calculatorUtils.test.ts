import { describe, expect, it } from 'vitest';

import { GAGS } from '../src/data/gagsInfo';
import type { GagInfo } from '../src/types';
import type { DamageResult } from '../src/utils/calculatorUtils';
import {
  calculateCogHealth,
  calculateComboAccuracy,
  calculateLureComboBonus,
  calculateTotalDamage,
  explainComboAccuracy,
  finalHitChance,
  getGagAccuracy,
  getGagDmg,
  getTargetDefense,
} from '../src/utils/calculatorUtils';

// New ('updated') rules checked against https://toontownrewritten.wiki/Accuracy and /Lure.
// Classic rules keep the calculator's original math, which every other test here covers.
describe('battle rules', () => {
  const updated = { rules: 'updated' as const };

  it('uses -60 defense for Lv. 13-15 and -65 from Lv. 16 under the New rules', () => {
    const levels = [12, 13, 15, 16, 19, 20];
    expect(levels.map((level) => getTargetDefense(level, 'updated'))).toEqual([
      -55, -60, -60, -65, -65, -65,
    ]);
    expect(levels.map((level) => getTargetDefense(level, 'classic'))).toEqual([
      -55, -60, -60, -60, -60, -65,
    ]);
    // Elephant Trunk rolls 95 + 60 - 65 = 90 against Lv. 16, and 95 under Classic rules.
    expect(calculateComboAccuracy([GAGS.ElephantTrunk], 16, { targetHpOverride: 1, ...updated })).toBe(0.9);
    expect(calculateComboAccuracy([GAGS.ElephantTrunk], 16, { targetHpOverride: 1 })).toBe(0.95);
  });

  it('applies the soft cap past 95 under the New rules and a hard 95 under Classic', () => {
    const rolls = [4, 94, 95, 109, 110, 129, 130, 154, 155, 184, 185, 219, 220, 300];
    expect(rolls.map((roll) => finalHitChance(roll, 'updated'))).toEqual([
      5, 94, 95, 95, 96, 96, 97, 97, 98, 98, 99, 99, 100, 100,
    ]);
    expect(rolls.map((roll) => finalHitChance(roll, 'classic'))).toEqual([
      5, 94, 95, 95, 95, 95, 95, 95, 95, 95, 95, 95, 95, 95,
    ]);
    // Seltzer Bottle against Lv. 8 rolls 95 + 60 - 35 = 120.
    expect(calculateComboAccuracy([GAGS.SeltzerBottle], 8, { targetHpOverride: 1, ...updated })).toBe(0.96);
    expect(explainComboAccuracy([GAGS.SeltzerBottle], 8, updated)).toContain('= 96%');
    expect(calculateComboAccuracy([GAGS.SeltzerBottle], 8, { targetHpOverride: 1 })).toBe(0.95);
    expect(explainComboAccuracy([GAGS.SeltzerBottle], 8)).toContain('Modeled attack rolls cap at 95%');
  });

  it('grants multi-Lure bonuses by tier under the New rules', () => {
    const bonus = (...gags: GagInfo[]) => calculateLureComboBonus(gags, 'updated');
    expect(bonus(GAGS.TenDollarBill, GAGS.TenDollarBill)).toBe(20);
    expect(bonus(GAGS.TenDollarBill, GAGS.FiveDollarBill)).toBe(15);
    expect(bonus(GAGS.TenDollarBill, GAGS.OneDollarBill)).toBe(10);
    expect(bonus(GAGS.Presentation, GAGS.HypnoGoggles)).toBe(20);
    expect(bonus(GAGS.HypnoGoggles, GAGS.BigMagnet)).toBe(15);
    expect(bonus(GAGS.BigMagnet, GAGS.SmallMagnet)).toBe(15);
    expect(bonus(GAGS.TenDollarBill, GAGS.FiveDollarBill, GAGS.OneDollarBill)).toBe(25);
    // A single Lure and a group Lure never combine.
    expect(bonus(GAGS.TenDollarBill, GAGS.HypnoGoggles)).toBe(0);
    // Classic rules step down by level: $10 Bill (5) + $5 Bill (3) is two levels apart.
    expect(calculateLureComboBonus([GAGS.TenDollarBill, GAGS.FiveDollarBill])).toBe(10);
  });

  it('cancels two Traps on one Cog under the New rules, so Lure lures it instead', () => {
    const gags = [GAGS.TNT, GAGS.Trapdoor, GAGS.TenDollarBill, GAGS.WholeCreamPie];
    // No Trap damage; the lured Cog takes 40 + 20 Lure bonus from the pie.
    expect(calculateTotalDamage(gags, {}, 'updated')).toMatchObject({ baseDamage: 40, lureBonus: 20, totalDamage: 60 });
    expect(calculateComboAccuracy(gags, 10, updated)).toBe(0);
    expect(explainComboAccuracy(gags, 10, updated)).toContain('Two Traps on one Cog cancel each other');
    // One Trap still springs.
    expect(calculateComboAccuracy([GAGS.TNT, GAGS.TenDollarBill], 10, updated)).toBe(0.95);
    // Classic rules count the first Trap: TNT 180 + pie 40.
    expect(calculateTotalDamage(gags).totalDamage).toBe(220);
    expect(explainComboAccuracy(gags, 10)).not.toContain('cancel each other');
  });

  it('counts prior-turn Trap damage and stun only when Lure hits', () => {
    const turn = [GAGS.TenDollarBill, GAGS.WholeCreamPie, GAGS.WholeCreamPie, GAGS.WholeCreamPie];
    const existingTrap = GAGS.TNT;
    const target = { ...updated, existingTrap };
    expect(calculateTotalDamage(turn, { trapGag: existingTrap }, 'updated').totalDamage).toBe(324);
    expect(calculateComboAccuracy(turn, 16, target)).toBeCloseTo(0.85 * 0.96);
    expect(calculateComboAccuracy(turn, 16, updated)).toBe(0);
    expect(calculateTotalDamage(turn.slice(1), { trapGag: existingTrap }, 'updated').totalDamage).toBe(144);
    const explanation = explainComboAccuracy(turn, 16, target);
    expect(explanation).toContain('TNT was placed last turn');
    expect(explanation).toContain('trapBonus 10');
    expect(explanation).toContain('stun 50');
  });

  it('resolves new Trap placements against an organic Trap from the prior turn', () => {
    const existingTrap = { ...GAGS.TNT, isOrganic: true };
    const status = { trapGag: existingTrap };
    const twoTraps = [GAGS.Trapdoor, GAGS.TenDollarBill];
    const railroad = [GAGS.Railroad, GAGS.TenDollarBill];
    expect(calculateTotalDamage(twoTraps, status, 'classic').totalDamage).toBe(198);
    expect(calculateTotalDamage(twoTraps, status, 'updated').totalDamage).toBe(0);
    expect(calculateTotalDamage(railroad, status, 'updated').totalDamage).toBe(200);
    expect(calculateComboAccuracy(twoTraps, 10, { ...updated, existingTrap })).toBe(0);
    expect(calculateComboAccuracy(railroad, 10, { ...updated, existingTrap })).toBe(0.95);
    expect(calculateTotalDamage(railroad, { ...status, lured: true }, 'updated').totalDamage).toBe(0);
  });
});

describe('calculateCogHealth', () => {
  it('should be greater than 0', () => {
    expect(() => calculateCogHealth(0)).toThrowError();
  });

  it('should work 1-11', () => {
    expect(calculateCogHealth(1)).toBe(6);
    expect(calculateCogHealth(11)).toBe(156);
  });

  it('should work 12+', () => {
    expect(calculateCogHealth(12)).toBe(196);
    expect(calculateCogHealth(13)).toBe(224);
  });
});

function expectDamages(result: DamageResult, expectedResult: DamageResult) {
  it('base damage', () => {
    expect(result.baseDamage).toBe(expectedResult.baseDamage);
  });

  it('group bonus', () => {
    expect(result.groupBonus).toBe(expectedResult.groupBonus);
  });

  it('lure bonus', () => {
    expect(result.lureBonus).toBe(expectedResult.lureBonus);
  });

  it('total damage', () => {
    expect(result.totalDamage).toBe(expectedResult.totalDamage);
  });
}

function organic(gag: GagInfo): GagInfo {
  return { ...gag, isOrganic: true };
}

describe('organic bonuses in KO calculations', () => {
  it.each([
    [GAGS.Railroad, 220],
    [GAGS.Foghorn, 55],
    [GAGS.BirthdayCake, 110],
    [GAGS.FireHose, 35],
    [GAGS.GrandPiano, 196],
    [GAGS.HighDive, 252],
  ])('uses the rounded-up track bonus for $name', (gag, value) => {
    expect(getGagDmg(organic(gag))).toBe(value);
    expect(getGagAccuracy(organic(gag))).toBe(gag.accuracy);
  });

  it('applies organic Presentation accuracy before Cog defense and the final cap', () => {
    const target = { targetHpOverride: 180 };
    const regular = [GAGS.Presentation, GAGS.WeddingCake];
    const boosted = [organic(GAGS.Presentation), GAGS.WeddingCake];

    expect(calculateComboAccuracy(regular, 20, target)).toBe(0.85);
    expect(calculateComboAccuracy(boosted, 20, target)).toBe(0.95);
    const details = explainComboAccuracy(boosted, 20, target);
    expect(details).toContain('Organic Presentation · 100% base accuracy (+10 percentage points)');
    expect(details).toContain('One-turn KO probability: 95.00%');
  });

  it('counts organic damage toward a KO even when the first track misses', () => {
    const target = { targetHpOverride: 110 };
    const regular = [GAGS.Foghorn, GAGS.BirthdayCake];
    const boosted = [GAGS.Foghorn, organic(GAGS.BirthdayCake)];

    expect(calculateComboAccuracy(regular, 20, target)).toBeCloseTo(0.9 * 0.95);
    expect(calculateComboAccuracy(boosted, 20, target)).toBeCloseTo(0.9 * 0.95 + 0.1 * 0.7);
  });

  it('uses boosted damage for triggered Trap and for the same-track group bonus', () => {
    expect(calculateTotalDamage([GAGS.TenDollarBill, organic(GAGS.TNT)]).totalDamage).toBe(198);
    expect(calculateTotalDamage([GAGS.FireHose, organic(GAGS.FireHose)])).toMatchObject({
      baseDamage: 65,
      groupBonus: 13,
      totalDamage: 78,
    });
  });
});

describe('lure, tnt, sound x2', () => {
  const gags = [
    GAGS.TenDollarBill,
    GAGS.TNT,
    GAGS.ElephantTrunk,
    GAGS.ElephantTrunk,
  ];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 222,
    groupBonus: 9,
    lureBonus: 0,
    totalDamage: 231,
  });
});

describe('lure, drop', () => {
  const gags = [GAGS.TenDollarBill, GAGS.GrandPiano];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 0,
    groupBonus: 0,
    lureBonus: 0,
    totalDamage: 0,
  });
});

describe('lure, throw, squirt', () => {
  const gags = [GAGS.TenDollarBill, GAGS.WholeCreamPie, GAGS.FireHose];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 70,
    groupBonus: 0,
    lureBonus: 20,
    totalDamage: 90,
  });
});

describe('lure, sound, throw', () => {
  const gags = [GAGS.TenDollarBill, GAGS.BikeHorn, GAGS.Cupcake];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 10,
    groupBonus: 0,
    lureBonus: 0,
    totalDamage: 10,
  });
});

describe('organic throw', () => {
  const gags = [organic(GAGS.BirthdayCake)];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 110,
    groupBonus: 0,
    lureBonus: 0,
    totalDamage: 110,
  });
});

describe('lure, organic throw', () => {
  const gags = [GAGS.TenDollarBill, organic(GAGS.BirthdayCake)];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 110,
    groupBonus: 0,
    lureBonus: 55,
    totalDamage: 165,
  });
});

describe('multiple trap', () => {
  const gags = [GAGS.Rake, GAGS.Trapdoor, GAGS.Quicksand, GAGS.TenDollarBill];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 20,
    groupBonus: 0,
    lureBonus: 0,
    totalDamage: 20,
  });
});

describe('multiple traps cancel each other under the New rules', () => {
  // https://toontownrewritten.wiki/Trap: Traps on the same Cog cancel each other out.
  const gags = [GAGS.Rake, GAGS.Trapdoor, GAGS.Quicksand, GAGS.TenDollarBill];
  const result = calculateTotalDamage(gags, {}, 'updated');
  expectDamages(result, {
    baseDamage: 0,
    groupBonus: 0,
    lureBonus: 0,
    totalDamage: 0,
  });
});

describe('multiple group', () => {
  const gags = [
    GAGS.WholeCreamPie,
    GAGS.WholeCreamPie,
    GAGS.FireHose,
    GAGS.FireHose,
  ];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 140,
    groupBonus: 28,
    lureBonus: 0,
    totalDamage: 168,
  });
});

describe('trap + multi-lure should not re-lure after trap triggers', () => {
  // Bug fix: When a trap triggers, subsequent lures cannot re-lure the cog.
  // In Toontown, you cannot lure a cog that just had its trap triggered in the same round.
  // TNT (180) + $10 Bill (triggers trap) + Big Magnet (does nothing) + Fire Hose (30, no lure bonus)
  // Total should be 210, NOT 225 (which would include a 15 lure bonus)
  const gags = [
    GAGS.TNT,
    GAGS.TenDollarBill,
    GAGS.BigMagnet,
    GAGS.FireHose,
  ];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 210, // TNT 180 + Fire Hose 30
    groupBonus: 0,
    lureBonus: 0, // No lure bonus because trap triggered - cog is not lured
    totalDamage: 210,
  });
});

describe('single lure + trap + squirt still gets no lure bonus (trap consumed lure)', () => {
  // When trap triggers, the cog is NOT lured afterward
  const gags = [GAGS.TNT, GAGS.TenDollarBill, GAGS.FireHose];
  const result = calculateTotalDamage(gags);
  expectDamages(result, {
    baseDamage: 210, // TNT 180 + Fire Hose 30
    groupBonus: 0,
    lureBonus: 0, // No lure bonus - trap consumed the lure effect
    totalDamage: 210,
  });
});
