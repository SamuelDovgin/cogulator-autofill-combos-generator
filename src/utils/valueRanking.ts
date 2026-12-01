import type { GagInfo } from '../types';
import { DEFAULT_VALUE_GAG_WEIGHTS } from './defaultSettings';
import type { GagConserveWeights } from './fillToKill';

/**
 * The New ranking scores each kill line in KO points:
 *   100 x KO chance - gag cost - Toon cost + damage credit
 * Gag cost is gagScale x the sum of level x weight over every gag the line adds,
 * so a second Grand Piano costs as much as the first. Toon cost is perToon for
 * each Toon the line uses. Damage credit pays for the HP a line still removes on
 * the turns it misses the knockout, since a hurt Cog is cheaper to finish next
 * turn. Scores are absolute, so a line's score never depends on which other
 * lines are in the list.
 */
export interface ValueRankingCosts {
  /** KO points per effective gag level (level x weight). */
  gagScale: number;
  /** KO points per Toon turn a line spends. */
  perToon: number;
  /**
   * What the HP a line removes on a failed knockout is worth, as a share of a KO.
   * 0.25 means taking a Cog's full HP without the KO would earn 25 points.
   */
  damageCredit: number;
}

export const DEFAULT_VALUE_RANKING_COSTS: ValueRankingCosts = {
  gagScale: 10,
  perToon: 4,
  damageCredit: 0.25,
};

export interface ValueScore {
  /** 100 x KO chance - gag cost - Toon cost + damage credit. Higher is better. */
  total: number;
  /** 100 x KO chance. */
  ko: number;
  gagCost: number;
  toonCost: number;
  /** KO points for the HP the line removes on turns it misses the knockout. */
  damageCredit: number;
  /** Expected damage this turn, capped at the Cog's HP. Breaks ties, so a near miss beats a whiff. */
  expectedDamage: number;
}

function clampCost(value: unknown, fallback: number, max = 100) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback;
}

export function normalizeValueCosts(
  raw?: Partial<ValueRankingCosts> | null,
): ValueRankingCosts {
  return {
    gagScale: clampCost(raw?.gagScale, DEFAULT_VALUE_RANKING_COSTS.gagScale),
    perToon: clampCost(raw?.perToon, DEFAULT_VALUE_RANKING_COSTS.perToon),
    damageCredit: clampCost(raw?.damageCredit, DEFAULT_VALUE_RANKING_COSTS.damageCredit, 1),
  };
}

export function valueGagWeight(
  gag: Pick<GagInfo, 'track' | 'level' | 'name'>,
  weights: GagConserveWeights = DEFAULT_VALUE_GAG_WEIGHTS,
) {
  const key = `${gag.track}:${gag.level}:${gag.name}`;
  const value = Number(weights[key] ?? DEFAULT_VALUE_GAG_WEIGHTS[key] ?? 0.5);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

/** KO points it costs to spend these gags. */
export function valueGagCost(
  gags: Pick<GagInfo, 'track' | 'level' | 'name'>[],
  weights: GagConserveWeights,
  costs: ValueRankingCosts,
) {
  return gags.reduce(
    (total, gag) => total + costs.gagScale * gag.level * valueGagWeight(gag, weights),
    0,
  );
}

/**
 * KO points for the HP a line removes when it misses the knockout: credit x 100
 * x the expected share of the Cog's HP dealt beyond the knockout branches.
 */
export function failedKoDamageCredit(
  koChance: number,
  expectedDamage: number,
  hp: number,
  credit: number,
) {
  if (!(hp > 0) || !(credit > 0)) return 0;
  const share = Math.min(1, expectedDamage / hp);
  return 100 * credit * Math.max(0, share - koChance);
}

export function scoreByValue(
  addedGags: GagInfo[],
  koChance: number,
  expectedDamage: number,
  weights: GagConserveWeights,
  costs: ValueRankingCosts,
  hp = 0,
): ValueScore {
  const ko = 100 * koChance;
  const gagCost = valueGagCost(addedGags, weights, costs);
  const toonCost = costs.perToon * addedGags.length;
  const damageCredit = failedKoDamageCredit(koChance, expectedDamage, hp, costs.damageCredit ?? 0);
  return {
    total: ko - gagCost - toonCost + damageCredit,
    ko,
    gagCost,
    toonCost,
    damageCredit,
    expectedDamage,
  };
}

type Ranked = {
  addedGags: GagInfo[];
  overkill: number;
  totalDamage: number;
  valueScore?: ValueScore;
};

// Scores within a millionth of a point count as tied, so float noise can't reorder them.
const scoreKey = (score?: ValueScore) => Math.round((score?.total ?? 0) * 1e6);

/**
 * Best score first. Ties go to more expected damage, then fewer tracks, then
 * lower total gag level, then less overkill.
 */
export function compareByValue(currentGags: GagInfo[]) {
  const tracks = (option: Ranked) =>
    new Set([...currentGags, ...option.addedGags].map(({ track }) => track)).size;
  const levels = (option: Ranked) =>
    option.addedGags.reduce((total, gag) => total + gag.level, 0);
  return (a: Ranked, b: Ranked) =>
    scoreKey(b.valueScore) - scoreKey(a.valueScore) ||
    (b.valueScore?.expectedDamage ?? 0) - (a.valueScore?.expectedDamage ?? 0) ||
    tracks(a) - tracks(b) ||
    levels(a) - levels(b) ||
    a.overkill - b.overkill ||
    a.totalDamage - b.totalDamage;
}
