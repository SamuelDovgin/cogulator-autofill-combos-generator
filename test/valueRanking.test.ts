import { describe, expect, it } from 'vitest';
import { calculatorLineups } from '../src/battle/calculatorLineups';
import { battleGags, makeCog } from '../src/battle/model';
import {
  plannerExclusions,
  plannerSettingsFrom,
  toonsFromSettings,
} from '../src/battle/plannerSettings';
import { GAGS } from '../src/data/gagsInfo';
import {
  type CalculatorSettings,
  DEFAULT_EXCLUDE,
  defaultCalculatorSettings,
} from '../src/settings/calculatorSettings';
import type { GagInfo } from '../src/types';
import {
  DEFAULT_GAG_CONSERVE_WEIGHTS,
  DEFAULT_SORT_WEIGHTS,
  DEFAULT_VALUE_GAG_WEIGHTS,
} from '../src/utils/defaultSettings';
import {
  type FillToKillOption,
  type FillToKillRequest,
  solveFillToKill,
} from '../src/utils/fillToKill';
import {
  compareByValue,
  DEFAULT_VALUE_RANKING_COSTS,
  valueGagCost,
} from '../src/utils/valueRanking';

const G = GAGS as Record<string, GagInfo>;
const names = (option: FillToKillOption) =>
  option.addedGags.map(({ name }) => name).sort().join(' + ');
const request = (patch: Partial<FillToKillRequest> = {}): FillToKillRequest => ({
  targetLevel: 10,
  availableGags: Object.values(GAGS),
  currentGags: [],
  maxToons: 4,
  maxResults: 30,
  maxGenerated: 50000,
  excludeLevels: DEFAULT_EXCLUDE,
  sortMode: 'value',
  sortWeights: DEFAULT_SORT_WEIGHTS,
  gagConserveWeights: DEFAULT_VALUE_GAG_WEIGHTS,
  hideOverkillAdditions: true,
  toggles: { lureTrackMultiplier: 0.5 },
  ...patch,
});

describe('New ranking', () => {
  it('picks the two-Toon $10 Bill + TNT line for Lv. 10 and Lv. 11 under either rule set', () => {
    for (const rules of ['classic', 'updated'] as const) {
      for (const targetLevel of [10, 11]) {
        const [best] = solveFillToKill(request({ targetLevel, rules }));
        expect(names(best)).toBe('$10 Bill + TNT');
        expect(best.accuracy).toBe(0.95);
      }
    }
  });

  it('scores lines as 100 x KO minus gag and Toon costs', () => {
    const [best] = solveFillToKill(request({ targetLevel: 10 }));
    // $10 Bill is 10 x 5 x 0.06 = 3 points and TNT 10 x 6 x 0.1167 = 7; two Toons cost 8.
    expect(best.valueScore).toMatchObject({ ko: 95, toonCost: 8 });
    expect(best.valueScore?.gagCost).toBeCloseTo(10, 1);
    expect(best.valueScore?.total).toBeCloseTo(95 - 10 - 8, 1);
  });

  it('lists lines from best score to worst under either rule set', () => {
    for (const rules of ['classic', 'updated'] as const) {
      const options = solveFillToKill(request({ targetLevel: 13, rules }));
      const totals = options.map(({ valueScore }) => valueScore?.total ?? 0);
      for (let i = 1; i < totals.length; i++) {
        expect(totals[i]).toBeLessThanOrEqual(totals[i - 1] + 1e-6);
      }
    }
  });

  it('keeps four-Toon lines out of the lead below Lv. 13', () => {
    for (let targetLevel = 7; targetLevel <= 12; targetLevel++) {
      const [best] = solveFillToKill(request({ targetLevel }));
      expect(best.addedGags.length).toBeLessThanOrEqual(3);
    }
  });

  it('charges every premium gag, not just the most expensive one', () => {
    const costs = DEFAULT_VALUE_RANKING_COSTS;
    const one = valueGagCost([G.GrandPiano], DEFAULT_VALUE_GAG_WEIGHTS, costs);
    const two = valueGagCost([G.GrandPiano, G.GrandPiano], DEFAULT_VALUE_GAG_WEIGHTS, costs);
    expect(two).toBeCloseTo(2 * one);
  });

  it('gives a line the same score whatever else is in the list', () => {
    const full = solveFillToKill(request({ targetLevel: 10, maxResults: 200 }));
    const few = solveFillToKill(
      request({ targetLevel: 10, availableGags: [G.TenDollarBill, G.TNT, G.Safe] }),
    );
    const score = (options: FillToKillOption[]) =>
      options.find((option) => names(option) === '$10 Bill + TNT')?.valueScore?.total;
    expect(score(few)).toBeDefined();
    expect(score(few)).toBe(score(full));
  });

  it('ranks by KO chance alone when gags, Toons and damage credit are zero', () => {
    const options = solveFillToKill(
      request({ targetLevel: 12, valueCosts: { gagScale: 0, perToon: 0, damageCredit: 0 } }),
    );
    // Chances within float noise of each other count as tied and may swap.
    const chances = options.map(({ accuracy }) => accuracy);
    for (let i = 1; i < chances.length; i++) {
      expect(chances[i]).toBeLessThanOrEqual(chances[i - 1] + 1e-9);
    }
  });

  it('breaks score ties with expected damage, so a near miss beats a whiff', () => {
    const line = (expectedDamage: number) => ({
      addedGags: [G.Safe],
      overkill: 0,
      totalDamage: 70,
      valueScore: { total: 50, ko: 60, gagCost: 6, toonCost: 4, damageCredit: 0, expectedDamage },
    });
    const ranked = [line(40), line(65)].sort(compareByValue([]));
    expect(ranked.map(({ valueScore }) => valueScore.expectedDamage)).toEqual([65, 40]);
  });

  it('leaves Classic results alone when New ranking settings are passed', () => {
    const classic = request({
      sortMode: 'weighted',
      gagConserveWeights: DEFAULT_GAG_CONSERVE_WEIGHTS,
    });
    const withValueCosts = { ...classic, valueCosts: { gagScale: 99, perToon: 99 } };
    expect(solveFillToKill(withValueCosts)).toEqual(solveFillToKill(classic));
    expect(solveFillToKill(classic).every(({ valueScore }) => !valueScore)).toBe(true);
  });
});

describe('New ranking settings', () => {
  const settings = (patch: Partial<CalculatorSettings> = {}) =>
    plannerSettingsFrom({ ...defaultCalculatorSettings(), ...patch });

  it('keeps separate weights so switching never edits the Classic ones', () => {
    const defaults = defaultCalculatorSettings();
    expect(defaults.comboRanking).toBe('classic');
    expect(defaults.gagConserveWeights).toEqual(DEFAULT_GAG_CONSERVE_WEIGHTS);
    expect(defaults.valueGagWeights).toEqual(DEFAULT_VALUE_GAG_WEIGHTS);

    const classic = settings();
    expect(classic.sortMode).toBe('weighted');
    expect(classic.gagConserveWeights).toEqual(DEFAULT_GAG_CONSERVE_WEIGHTS);
    expect('valueCosts' in classic).toBe(false);
    expect(classic.rules).toBe('classic');
    expect(settings({ battleRules: 'updated' }).rules).toBe('updated');

    const value = settings({ comboRanking: 'value' });
    expect(value.sortMode).toBe('value');
    expect(value.gagConserveWeights).toEqual(DEFAULT_VALUE_GAG_WEIGHTS);
    expect(value.valueCosts).toEqual(DEFAULT_VALUE_RANKING_COSTS);
  });

  it('gives the Battle Planner the New ranking kill lines when New is on', () => {
    const value = settings({ comboRanking: 'value' });
    const exclude = plannerExclusions(value);
    const state = { cogs: [makeCog(1, 10)], toons: toonsFromSettings(value, exclude) };
    const [first] = calculatorLineups(state, value, exclude);
    const gags = first
      .flatMap((action) => (action.kind === 'gag' ? [battleGags[action.gag].name] : []))
      .sort();
    expect(gags).toEqual(['$10 Bill', 'TNT']);
  });

  it('derives the default New weights from carry limits and Boiler damage', () => {
    const cost = (key: string, level: number) =>
      10 * level * Number(DEFAULT_VALUE_GAG_WEIGHTS[key]);
    // Anchored to the Classic Safe and Whole Cream Pie costs.
    expect(cost('Drop:5:Safe', 5)).toBeCloseTo(3);
    expect(cost('Throw:5:Whole Cream Pie', 5)).toBeCloseTo(9);
    // Boiler gags you carry few of cost more: Foghorn (2 carried) sits near Birthday Cake,
    // and Elephant Trunk (5 carried) sits beside Fire Hose instead of far below it.
    expect(cost('Sound:6:Foghorn', 6)).toBeCloseTo(18);
    expect(cost('Throw:6:Birthday Cake', 6)).toBeCloseTo(22, 1);
    expect(cost('Sound:5:Elephant Trunk', 5)).toBeCloseTo(7.35);
    expect(cost('Squirt:5:Fire Hose', 5)).toBeCloseTo(7.5);
  });
});
