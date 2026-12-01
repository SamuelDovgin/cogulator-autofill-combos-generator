import { describe, expect, it } from 'vitest';
import { GAGS } from '../src/data/gagsInfo';
import { DEFAULT_EXCLUDE } from '../src/settings/calculatorSettings';
import type { GagInfo } from '../src/types';
import {
  calculateComboAccuracy,
  calculateMaxCogLevel,
  calculateTotalDamage,
  explainComboAccuracy,
} from '../src/utils/calculatorUtils';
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
  DEFAULT_VALUE_RANKING_COSTS,
  failedKoDamageCredit,
  normalizeValueCosts,
  scoreByValue,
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
  sortMode: 'weighted',
  sortWeights: DEFAULT_SORT_WEIGHTS,
  gagConserveWeights: DEFAULT_GAG_CONSERVE_WEIGHTS,
  hideOverkillAdditions: true,
  toggles: { lureTrackMultiplier: 0.5 },
  ...patch,
});

describe('Defense Up (Market Research)', () => {
  it('cuts total damage by its percent and rounds down', () => {
    // Two Whole Cream Pies: 40 + 40 + 16 group = 96, so 20% less is 76.8 -> 76.
    const pies = [G.WholeCreamPie, G.WholeCreamPie];
    expect(calculateTotalDamage(pies).totalDamage).toBe(96);
    const reduced = calculateTotalDamage(pies, { damageReductionPct: 20 });
    expect(reduced).toMatchObject({ baseDamage: 80, groupBonus: 16, totalDamage: 76, defenseUp: 20 });
    expect(calculateTotalDamage(pies, { damageReductionPct: 0 })).toEqual(calculateTotalDamage(pies));
  });

  it('takes knockouts away when the reduced total falls short', () => {
    // $10 Bill + TNT deals 180 against a Lv. 11's 156 HP.
    const line = [G.TenDollarBill, G.TNT];
    expect(calculateComboAccuracy(line, 11)).toBe(0.95);
    // 10% less leaves 162, which still knocks it out; 15% leaves 153, which doesn't.
    expect(calculateComboAccuracy(line, 11, { damageReductionPct: 10 })).toBe(0.95);
    expect(calculateComboAccuracy(line, 11, { damageReductionPct: 15 })).toBe(0);
    expect(calculateMaxCogLevel(line, { damageReductionPct: 15 })).toBe(10);
    expect(explainComboAccuracy(line, 11, { damageReductionPct: 15 })).toContain('Defense Up');
  });

  it('makes kill lines bring enough damage to beat the reduction', () => {
    const plain = solveFillToKill(request({ targetLevel: 11 }));
    const defended = solveFillToKill(request({ targetLevel: 11, damageReductionPct: 25 }));
    expect(defended.length).toBeGreaterThan(0);
    for (const option of defended) {
      const full = calculateTotalDamage(option.addedGags).totalDamage;
      expect(option.totalDamage).toBe(Math.floor((full * 75) / 100));
      expect(option.totalDamage).toBeGreaterThanOrEqual(156);
    }
    expect(defended.map(names)).not.toEqual(plain.map(names));
  });

  it('changes nothing when it is off', () => {
    for (const targetLevel of [8, 12, 16]) {
      expect(solveFillToKill(request({ targetLevel, damageReductionPct: 0 }))).toEqual(
        solveFillToKill(request({ targetLevel })),
      );
    }
  });
});

describe('Toons on this Cog', () => {
  it('keeps every line within the chosen number of Toons', () => {
    // A lone Grand Piano can take a Lv. 10, so every limit has lines to show.
    for (const maxAddedGags of [1, 2, 3]) {
      const options = solveFillToKill(request({ targetLevel: 10, maxAddedGags, maxResults: 60 }));
      expect(options.length).toBeGreaterThan(0);
      expect(options.every(({ addedGags }) => addedGags.length <= maxAddedGags)).toBe(true);
    }
  });

  it('counts gags already selected, so two Toons with a Lure selected adds one gag', () => {
    const options = solveFillToKill(
      request({ targetLevel: 9, currentGags: [G.BigMagnet], maxAddedGags: 1 }),
    );
    expect(options.length).toBeGreaterThan(0);
    expect(options.every(({ addedGags }) => addedGags.length <= 1)).toBe(true);
    expect(options.map(names)).toContain('TNT');
  });

  it('lists the same lines as before when it allows the whole team', () => {
    expect(solveFillToKill(request({ targetLevel: 12, maxAddedGags: 4 }))).toEqual(
      solveFillToKill(request({ targetLevel: 12 })),
    );
  });
});

describe('New ranking damage credit', () => {
  it('pays for HP a line removes on turns it misses the knockout', () => {
    // KO 90%, and the misses still take 60% of the HP on average: 0.9 + 0.1 x 0.6 = 0.96 of HP.
    expect(failedKoDamageCredit(0.9, 96, 100, 0.25)).toBeCloseTo(25 * 0.06);
    expect(failedKoDamageCredit(0.9, 90, 100, 0.25)).toBe(0);
    expect(failedKoDamageCredit(0.9, 96, 100, 0)).toBe(0);
    expect(failedKoDamageCredit(1, 100, 100, 0.25)).toBe(0);
  });

  it('adds the credit to the score and reports it', () => {
    const costs = DEFAULT_VALUE_RANKING_COSTS;
    const score = scoreByValue([G.Safe, G.SeltzerBottle], 0.9, 96, DEFAULT_VALUE_GAG_WEIGHTS, costs, 100);
    expect(score.damageCredit).toBeCloseTo(1.5);
    expect(score.total).toBeCloseTo(score.ko - score.gagCost - score.toonCost + 1.5);
  });

  it('defaults to a quarter of a KO and stays within 0 to 1', () => {
    expect(DEFAULT_VALUE_RANKING_COSTS.damageCredit).toBe(0.25);
    expect(normalizeValueCosts({ gagScale: 10, perToon: 4 }).damageCredit).toBe(0.25);
    expect(normalizeValueCosts({ damageCredit: 3 }).damageCredit).toBe(1);
    expect(normalizeValueCosts({ damageCredit: -1 }).damageCredit).toBe(0);
  });

  it('only settles near ties: the Lv. 10 and Lv. 11 picks stay $10 Bill + TNT', () => {
    for (const targetLevel of [10, 11]) {
      const [best] = solveFillToKill(
        request({ targetLevel, sortMode: 'value', gagConserveWeights: DEFAULT_VALUE_GAG_WEIGHTS }),
      );
      expect(names(best)).toBe('$10 Bill + TNT');
    }
  });

  it('prefers a line that still deals damage when both miss as often', () => {
    // Lv. 8, New rules: Safe + Seltzer Bottle (2 Toons, 91.2%) keeps 30 HP of work on most misses,
    // so it now edges out three Whole Fruit Pies (3 Toons, 95%), which deal nothing when they miss.
    const [best] = solveFillToKill(
      request({
        targetLevel: 8,
        sortMode: 'value',
        gagConserveWeights: DEFAULT_VALUE_GAG_WEIGHTS,
        rules: 'updated',
      }),
    );
    expect(names(best)).toBe('Safe + Seltzer Bottle');
    expect(best.valueScore?.damageCredit).toBeGreaterThan(0);
  });
});
