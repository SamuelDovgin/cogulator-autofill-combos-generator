import { describe, expect, it } from 'vitest';
import { calculatorLineups } from '../src/battle/calculatorLineups';
import { type Action, battleGags, makeCog } from '../src/battle/model';
import {
  plannerExclusions,
  plannerSettingsFrom,
  toonsFromSettings,
} from '../src/battle/plannerSettings';
import {
  estimateQuickPlan,
  MORE_OPTIONS,
  optionKey,
  solveQuickBattle,
} from '../src/battle/solveQuickBattle';
import { defaultCalculatorSettings } from '../src/settings/calculatorSettings';

// Only Toons 1 and 2 carry Trap, so the planner can place one Trap at most.
const settings = plannerSettingsFrom({
  ...defaultCalculatorSettings(),
  toonRestrictions: ['none', 'none', 'trapless', 'trapless'],
});
const lineup = (...levels: number[]) =>
  levels.map((level, index) => makeCog(index + 1, level));
const isMagnetTntAndLuredFinish = (actions: Action[]) => {
  const gags = actions.flatMap((action) =>
    action.kind === 'gag' ? [{ ...action, info: battleGags[action.gag] }] : [],
  );
  const finishers = gags.filter(
    ({ info, target }) =>
      (info.track === 'Throw' || info.track === 'Squirt') && target !== 1,
  );
  return (
    gags.some(({ info }) => info.name === 'Big Magnet') &&
    gags.some(({ info, target }) => info.name === 'TNT' && target === 1) &&
    finishers.length === 2 &&
    finishers.every(({ target }) => target === finishers[0].target)
  );
};

describe('Battle Planner options', () => {
  it('builds a group Lure line whose spare Toons finish a Cog the Lure holds', () => {
    const cogs = lineup(10, 7, 7, 7);
    const exclude = plannerExclusions(settings);
    const state = { cogs, toons: toonsFromSettings(settings, exclude) };
    const lines = calculatorLineups(state, settings, exclude);
    // Big Magnet lures every Cog, TNT knocks out the Lv. 10, and two lure-bonus gags finish a Lv. 7.
    expect(lines.some(isMagnetTntAndLuredFinish)).toBe(true);
  });

  it('offers more lineups beside its main picks, each with a different outcome', () => {
    const plans = solveQuickBattle({ cogs: lineup(10, 7, 7, 7) }, 'safe', false, settings);
    const alternatives = plans.alternatives ?? [];
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.length).toBeLessThanOrEqual(MORE_OPTIONS);

    // No option repeats another's outcome, so none just pads a pick with an extra gag.
    const shown = [plans.recommended, plans.conserve, plans.reliable].flatMap(
      (plan) => (plan ? [optionKey(plan)] : []),
    );
    const keys = alternatives.map(optionKey);
    expect(new Set([...shown, ...keys]).size).toBe(shown.length + keys.length);
    expect(
      alternatives.every(({ round }) =>
        round.actions.some((action) => action.kind !== 'pass'),
      ),
    ).toBe(true);

    // The Magnet, TNT and two-pie style line is now one of the options to compare.
    expect(alternatives.some(({ round }) => isMagnetTntAndLuredFinish(round.actions))).toBe(true);
  });

  it('treats look-alike Cogs and Toons as the same option', () => {
    const cogs = lineup(10, 7, 7, 7);
    const state = { cogs, toons: toonsFromSettings(settings, plannerExclusions(settings)) };
    const id = (name: string) => battleGags.findIndex((gag) => gag.name === name);
    // Toons 1 and 2 (indexes 0 and 1) carry Trap.
    const finishOn = (target: number, toons = [0, 1, 2, 3]): Action[] => [
      { toon: toons[0], kind: 'gag', gag: id('Big Magnet') },
      { toon: toons[1], kind: 'gag', gag: id('TNT'), target: 1 },
      { toon: toons[2], kind: 'gag', gag: id('Seltzer Bottle'), target },
      { toon: toons[3], kind: 'gag', gag: id('Seltzer Bottle'), target },
    ];
    const key = (actions: Action[]) =>
      optionKey(estimateQuickPlan(state, actions, settings.gagConserveWeights));
    // The same finish on another Lv. 7, or with Toons swapped, is the same option.
    expect(key(finishOn(3))).toBe(key(finishOn(2)));
    expect(key(finishOn(2, [1, 0, 3, 2]))).toBe(key(finishOn(2)));
    // Holding every Lv. 7 instead of finishing one is a different option.
    const holdAll: Action[] = [
      { toon: 0, kind: 'gag', gag: id('Big Magnet') },
      { toon: 1, kind: 'gag', gag: id('TNT'), target: 1 },
      { toon: 2, kind: 'gag', gag: id('Big Magnet') },
      { toon: 3, kind: 'pass' },
    ];
    expect(key(holdAll)).not.toBe(key(finishOn(2)));
  });

  it('lists alternatives in the order the strategy ranks them', () => {
    const plans = solveQuickBattle({ cogs: lineup(12, 11, 9, 8) }, 'safe', false, settings);
    const scores = (plans.alternatives ?? []).map(({ safeScore }) => safeScore);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(scores.every((score) => score >= plans.recommended.safeScore)).toBe(true);
  });
});
