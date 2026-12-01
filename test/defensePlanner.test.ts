import { describe, expect, it } from 'vitest';
import { battleGags, type BoilerState, makeCog } from '../src/battle/model';
import { plannerSettingsFrom } from '../src/battle/plannerSettings';
import { type DefensePlan, solveDefense } from '../src/battle/solveDefense';
import { defaultCalculatorSettings } from '../src/settings/calculatorSettings';

const settings = plannerSettingsFrom(defaultCalculatorSettings());
const boiler: BoilerState = {
  tier: 2,
  hp: 4500,
  phase: 'Defensive',
  turns: 3,
};
const lineup = (...levels: number[]) =>
  levels.map((level, index) => makeCog(index + 1, level));
const plan = (levels: number[], roundsLeft = 3) => {
  const result = solveDefense({
    cogs: lineup(...levels),
    boiler,
    roundsLeft,
    settings,
  });
  if (!result) throw new Error('no plan');
  return result.best;
};
const remoteOn = (best: DefensePlan, target: number) =>
  best.remotes.find((remote) => remote.target === target);
const gagsIn = (best: DefensePlan) =>
  best.rounds.flatMap(({ actions }) =>
    actions.flatMap((action) =>
      action.kind === 'gag' ? [battleGags[action.gag]] : [],
    ),
  );

describe('Defense remotes', () => {
  it('holds a high-level line through Defensive and clears it as Fired Up starts', () => {
    const best = plan([14, 14, 13, 12]);
    expect(remoteOn(best, 1)?.kind).toBe('healing');
    expect(remoteOn(best, 2)?.kind).toBe('healing');
    expect(best.earlyFalls).toBe(0);
    expect(best.laffAtRisk).toBe(0);
    expect(best.promotions).toBe(0);
    expect(best.survivors).toEqual([]);
    expect(best.rounds.at(-1)?.fallen.sort()).toEqual([1, 2, 3, 4]);
  });

  it('puts a Joke remote on the lowest Cog and never lets the Boiler Promote one', () => {
    const best = plan([12, 11, 10, 9]);
    expect(remoteOn(best, 4)?.kind).toBe('damage');
    expect(best.promotions).toBe(0);
    expect(best.laffAtRisk).toBe(0);
  });

  it('only lets a Cog fall early when the next round is the last, and marks it pick fast', () => {
    for (const levels of [
      [12, 11, 10, 9],
      [15, 13, 9, 8],
      [7, 7, 10, 11],
    ]) {
      const best = plan(levels);
      best.rounds.forEach((round, index) => {
        if (index < best.rounds.length - 2) expect(round.fallen).toEqual([]);
        if (index > 0)
          expect(round.pickFast).toBe(best.rounds[index - 1].fallen.length > 0);
      });
    }
  });

  it('never exceeds 2 Dance and 2 Joke remotes or doubles up on a Cog', () => {
    for (const levels of [
      [7, 7, 10, 11],
      [15, 13, 9, 8],
      [12, 12, 12, 12],
    ]) {
      const best = plan(levels);
      const kinds = best.remotes.map(({ kind }) => kind);
      expect(
        kinds.filter((kind) => kind === 'healing').length,
      ).toBeLessThanOrEqual(2);
      expect(
        kinds.filter((kind) => kind === 'damage').length,
      ).toBeLessThanOrEqual(2);
      const targets = best.remotes.map(({ target }) => target);
      expect(new Set(targets).size).toBe(targets.length);
    }
  });

  it('never touches the Boiler', () => {
    for (const levels of [
      [12, 11, 10, 9],
      [15, 13, 9, 8],
    ]) {
      const best = plan(levels);
      expect(gagsIn(best).some(({ track }) => track === 'Sound')).toBe(false);
      for (const round of best.rounds) {
        expect(round.before.boiler?.hp).toBe(boiler.hp);
        for (const action of round.actions)
          if (action.kind === 'gag') expect(action.target).not.toBe('boiler');
      }
    }
  });

  it('plans only the rounds left in Defensive', () => {
    expect(plan([12, 11, 10, 9], 2).rounds).toHaveLength(2);
  });

  it('picks the last Toon’s remote around what teammates already chose', () => {
    const result = solveDefense({
      cogs: lineup(15, 13, 9, 8),
      boiler,
      roundsLeft: 3,
      settings,
      fixed: [
        { kind: 'healing', tier: 2, target: 1 },
        { kind: 'healing', tier: 2, target: 2 },
        { kind: 'damage', tier: 2, target: 4 },
      ],
    });
    expect(result?.options?.length).toBeGreaterThan(1);
    const [first] = result?.options ?? [];
    expect(first.plan).toBe(result?.best);
    // Teammates keep their picks, and the only open Cog gets the last remote.
    expect(
      result?.best.remotes.slice(0, 3).map(({ target }) => target),
    ).toEqual([1, 2, 4]);
    if (first.pick !== 'hold') {
      expect(first.pick.target).toBe(3);
      expect(first.pick.kind).toBe('damage');
    }
  });
});
