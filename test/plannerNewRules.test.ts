import { describe, expect, it } from 'vitest';
import {
  type Action,
  type BattleState,
  battleGags,
  makeCog,
  makeToon,
} from '../src/battle/model';
import { resolveRound } from '../src/battle/resolveRound';
import type { BattleRules } from '../src/utils/calculatorUtils';
import { getGagDmg } from '../src/utils/calculatorUtils';

const id = (name: string) => battleGags.findIndex((gag) => gag.name === name);
const toons = () => Array.from({ length: 4 }, makeToon);

// Every hit chance the round rolls, in order, as percentages.
function rolledOdds(state: BattleState, actions: Action[]) {
  const odds: number[] = [];
  resolveRound(state, actions, false, (chance) => {
    if (chance < 1) odds.push(Math.round(chance * 1000) / 10);
    return true;
  });
  return odds;
}

describe('Battle Planner group gags under New rules', () => {
  it('adds the lured share to Sound, as the wiki works it: Foghorn on two Lv. 16 Cogs, one lured', () => {
    const cogs = () => [{ ...makeCog(1, 16), lure: 3 }, makeCog(2, 16)];
    const foghorn: Action[] = [{ toon: 0, kind: 'gag', gag: id('Foghorn') }];
    // 95 + 60 - 65 + 100 x 1/2 = 140, which the soft cap turns into 97%.
    expect(rolledOdds({ cogs: cogs(), toons: toons(), rules: 'updated' }, foghorn)).toEqual([97]);
    // Classic keeps its own math: -60 defense at Lv. 16 and no lured share.
    expect(rolledOdds({ cogs: cogs(), toons: toons(), rules: 'classic' }, foghorn)).toEqual([95]);
  });

  it('gives a group gag stun from earlier hits on any Cog', () => {
    const state = (rules: BattleRules): BattleState => ({
      cogs: [makeCog(1, 14), makeCog(2, 14)],
      toons: toons(),
      rules,
    });
    // A Whole Cream Pie hits Cog 1 only. Geyser reaches both Cogs, so it counts that hit (+25).
    const actions: Action[] = [
      { toon: 0, kind: 'gag', gag: id('Whole Cream Pie'), target: 1 },
      { toon: 1, kind: 'gag', gag: id('Geyser') },
    ];
    expect(rolledOdds(state('updated'), actions)).toEqual([75, 96]);
    expect(rolledOdds(state('classic'), actions)).toEqual([75, 95]);
  });

  it('counts a sprung Trap once for a group roll, alongside the lured share', () => {
    const state = (rules: BattleRules): BattleState => ({
      cogs: [makeCog(1, 16), makeCog(2, 16)],
      toons: toons(),
      rules,
    });
    // TNT on Cog 1 springs and Cog 2 stays lured: 95 + 60 - 65 + 50 stun + 50 lured share = 190 -> 99%.
    const actions: Action[] = [
      { toon: 0, kind: 'gag', gag: id('TNT'), target: 1 },
      { toon: 1, kind: 'gag', gag: id('Big Magnet') },
      { toon: 2, kind: 'gag', gag: id('Foghorn') },
    ];
    expect(rolledOdds(state('updated'), actions)).toEqual([70, 99]);
    expect(rolledOdds(state('classic'), actions)).toEqual([75, 95]);
  });

  it('leaves single-target rolls alone', () => {
    const actions: Action[] = [
      { toon: 0, kind: 'gag', gag: id('Whole Cream Pie'), target: 1 },
      { toon: 1, kind: 'gag', gag: id('Fire Hose'), target: 2 },
    ];
    // Lv. 12 defense is -55: the pie rolls 75 + 60 - 55 = 80, the Fire Hose 100, which the soft cap holds at 95.
    const state = { cogs: [makeCog(1, 12), makeCog(2, 12)], toons: toons(), rules: 'updated' as const };
    expect(rolledOdds(state, actions)).toEqual([80, 95]);
  });
});

describe('Battle Planner Toon-Up under New rules', () => {
  const hurtTeam = () =>
    toons().map((toon) => ({ ...toon, laff: { current: 20, max: 120 } }));
  const lipstick: Action[] = [{ toon: 0, kind: 'gag', gag: id('Lipstick'), target: 1 }];
  const heal = battleGags[id('Lipstick')];

  it('heals 20% of the gag, rounded up, when it misses', () => {
    const miss = resolveRound({ cogs: [makeCog(1, 10)], toons: hurtTeam(), rules: 'updated' }, lipstick, false, () => false);
    expect(miss.healing).toBe(Math.ceil(getGagDmg(heal) * 0.2));
    expect(miss.after.toons[1].laff?.current).toBe(20 + Math.ceil(getGagDmg(heal) * 0.2));
  });

  it('heals nothing on a miss under Classic rules, and in full on a hit either way', () => {
    const miss = resolveRound({ cogs: [makeCog(1, 10)], toons: hurtTeam(), rules: 'classic' }, lipstick, false, () => false);
    expect(miss.healing).toBe(0);
    for (const rules of ['classic', 'updated'] as const) {
      const hit = resolveRound({ cogs: [makeCog(1, 10)], toons: hurtTeam(), rules }, lipstick, false, () => true);
      expect(hit.healing).toBe(getGagDmg(heal));
    }
  });
});
