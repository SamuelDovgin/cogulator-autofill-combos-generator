import type { GagInfo, GagTrack } from '../types';
import {
  type BattleRules,
  type ComboTarget,
  calculateCogHealth,
  calculateComboAccuracy,
  calculateComboOutcome,
  calculateTotalDamage,
  DEFAULT_BATTLE_RULES,
} from './calculatorUtils';
import { DEFAULT_GAG_CONSERVE_WEIGHTS } from './defaultSettings';
import { canAssignGagsToToons, eligibleToons, getSelectedToonMasks, toonAllows } from './toonTracks';
import type { OrganicTrack, ToonRestriction } from './toonTracks';
import {
  compareByValue,
  normalizeValueCosts,
  scoreByValue,
  type ValueRankingCosts,
  type ValueScore,
  valueGagCost,
} from './valueRanking';

export type { ToonRestriction } from './toonTracks';

export type SortMode = 'accuracy' | 'conserve' | 'weighted';
/** The Classic sort modes plus 'value', the New ranking (see valueRanking.ts). */
export type RankingMode = SortMode | 'value';

export type SortWeights = {
  accuracy: number;
  conserve: number;
  tracks: number;
};

// Per-gag "importance to retain" weights for the Levels portion of Weighted sort.
// Key format: `${track}:${level}:${name}` (e.g. "Throw:5:Whole Cream Pie").
// Range: 0..1 where 1 = strongly conserve (penalize using) and 0 = freely spend.
export type GagConserveWeights = Partial<Record<string, number>>;

export interface FillToKillRequest {
  requestId?: number;
  targetLevel: number;
  // If true, treat target as already lured at start of the round (no need to Lure/Trap).
  isTargetAlreadyLured?: boolean;
  existingTrap?: GagInfo;
  // Optional remaining HP override for KO calculations.
  targetHpOverride?: number | null;
  currentGags: GagInfo[];
  availableGags: GagInfo[];
  maxToons: number;
  /** Most gags a line may add, one per Toon, when only some Toons can work on this Cog. */
  maxAddedGags?: number;
  /** Defense Up (Market Research): percent less damage the Cog takes. */
  damageReductionPct?: number;

  // Optional shape — older callers or alternate message shapes may nest toggles
  excludeLevels?: {
    low1to3: boolean;
    level7: boolean;
    // Back-compat: treat as "exclude level 6 for all tracks" when true
    level6?: boolean;
    // New: per-track level 6 exclusion
    level6ByTrack?: Partial<Record<GagTrack, boolean>>;
  };

  enabledTracks?: Record<GagTrack, boolean>;
  preferAccuracy?: boolean;
  sortMode?: RankingMode;
  sortWeights?: Partial<SortWeights>;
  // Per-gag weights for the active ranking: the Classic table, or the New table with 'value'.
  gagConserveWeights?: GagConserveWeights;
  // New ranking only: KO points per effective gag level and per Toon.
  valueCosts?: Partial<ValueRankingCosts>;
  // Battle rules for damage and accuracy. Omitted means the Classic rules.
  rules?: BattleRules;
  hideOverkillAdditions?: boolean;
  conserveLevel7Gags?: boolean;
  maxResults?: number;
  maxGenerated?: number; // soft cap on number of successful kill options generated

  // Per-toon limitations (one missing track per toon)
  toonRestrictions?: ToonRestriction[];
  // Omitted when organic roster matching is off.
  organicTracks?: OrganicTrack[];

  // Some callers send a `toggles` object instead of top-level fields
  toggles?: any;
}

export interface FillToKillOption {
  addedGags: GagInfo[];
  totalDamage: number;
  overkill: number;
  accuracy: number;
  weightedScore?: WeightedScore;
  valueScore?: ValueScore;
}

function isLevelExcluded(
  level: number,
  track: GagTrack,
  exclude?: FillToKillRequest['excludeLevels'],
) {
  if (!exclude) return false;
  if (exclude.level7 && level === 7) return true;
  if (
    level === 6 &&
    ((exclude.level6 ?? false) || (exclude.level6ByTrack?.[track] ?? false))
  ) {
    return true;
  }
  if (exclude.low1to3 && level >= 1 && level <= 3) return true;
  return false;
}

function maxGagLevel(gags: GagInfo[]) {
  return gags.reduce((max, g) => Math.max(max, g.level), 0);
}

function isOneGagLevel7Finisher(option: FillToKillOption) {
  return option.addedGags.length === 1 && option.addedGags[0].level === 7;
}

function totalGagLevels(gags: GagInfo[]) {
  return gags.reduce((sum, g) => sum + g.level, 0);
}

// NOTE: Each Toon has their own gag inventory. When we say "conserve levels", we generally
// don't want the score to be purely additive across all toons/actions (e.g., 4 lower gags can
// be better than 2 high gags). So we use average level as the secondary tiebreaker.
function avgGagLevel(gags: GagInfo[]) {
  if (gags.length === 0) return 0;
  return totalGagLevels(gags) / gags.length;
}

function compareOptions(
  a: FillToKillOption,
  b: FillToKillOption,
  preferAccuracy: boolean,
) {
  const maxLevelA = maxGagLevel(a.addedGags);
  const maxLevelB = maxGagLevel(b.addedGags);
  const avgLevelsA = avgGagLevel(a.addedGags);
  const avgLevelsB = avgGagLevel(b.addedGags);

  if (preferAccuracy) {
    // Higher accuracy first
    if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;
    // Then prefer lower highest-level gag used
    if (maxLevelA !== maxLevelB) return maxLevelA - maxLevelB;
    // Then prefer lower average gag level used
    if (avgLevelsA !== avgLevelsB) return avgLevelsA - avgLevelsB;
  } else {
    // Prioritize conserving high-level gags (highest level used)
    if (maxLevelA !== maxLevelB) return maxLevelA - maxLevelB;
    // Then prefer lower average gag level used
    if (avgLevelsA !== avgLevelsB) return avgLevelsA - avgLevelsB;
  }

  // Then higher accuracy
  if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;
  // Then less overkill
  if (a.overkill !== b.overkill) return a.overkill - b.overkill;
  // Stable-ish tie-breaker
  return a.totalDamage - b.totalDamage;
}


type WeightedMetrics = {
  maxEff: number;
  avgEff: number;
  levelMetric: number; // lower is better
  trackCount: number; // lower is better
};

type WeightedScore = WeightedMetrics & {
  total: number;
  accuracy: number;
  conserve: number;
  tracks: number;
};

const DEFAULT_SORT_WEIGHTS: SortWeights = { accuracy: 1, conserve: 1, tracks: 1 };

function normalizeSortWeights(req: FillToKillRequest): SortWeights {
  const toggles = (req as any).toggles ?? {};

  const raw = (req as any).sortWeights ?? toggles.sortWeights ?? {};
  const merged = { ...DEFAULT_SORT_WEIGHTS, ...raw } as any;
  const clean = (v: any, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, n) : fallback;
  };
  return {
    accuracy: clean(merged.accuracy, DEFAULT_SORT_WEIGHTS.accuracy),
    conserve: clean(merged.conserve, DEFAULT_SORT_WEIGHTS.conserve),
    tracks: clean(merged.tracks, DEFAULT_SORT_WEIGHTS.tracks),
  };
}


function normalizeSortMode(req: FillToKillRequest, preferAccuracy: boolean): RankingMode {
  const toggles = (req as any).toggles ?? {};

  const raw = (req as any).sortMode ?? toggles.sortMode;
  if (raw === 'accuracy' || raw === 'conserve' || raw === 'weighted' || raw === 'value') return raw;
  return preferAccuracy ? 'accuracy' : 'conserve';
}

function clamp01(v: number) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function computeWeightedMetrics(
  current: GagInfo[],
  opt: FillToKillOption,
  gagWeights: GagConserveWeights,
  lureTrackMultiplier = 1,
): WeightedMetrics {
  const added = opt.addedGags;

  // Per-gag retain importance (0..1) -> "effective level" cost.
  // This is *only* used for the Levels portion of Weighted sort.
  let maxEff = 0;
  let sumEff = 0;
  for (const g of added) {
    const key = `${g.track}:${g.level}:${g.name}`;
    const wRaw = gagWeights[key];
    const w = Number.isFinite(wRaw) ? clamp01(Number(wRaw)) : clamp01(Number(DEFAULT_GAG_CONSERVE_WEIGHTS[key] ?? 0.5));
    const eff = g.level * w;
    if (eff > maxEff) maxEff = eff;
    sumEff += eff;
  }

  // Average (effective) level spent per action/toon.
  // This prevents "fewer gags" from always dominating even if they require higher-level gags.
  const avgEff = added.length ? sumEff / added.length : 0;

  // Keep behavior close to existing "conserve gags" tiebreakers:
  // - max (effective) level matters most
  // - then average (effective) levels matters next
  const levelMetric = maxEff * 10 + avgEff;

  // Compute trackCount allowing Lure to contribute fractionally via `lureTrackMultiplier`.
  const tracksExcludingLure = new Set<string>();
  let hasLure = false;
  for (const g of current) {
    if (g.track === 'Lure') {
      hasLure = true;
      continue;
    }
    tracksExcludingLure.add(g.track);
  }
  for (const g of added) {
    if (g.track === 'Lure') {
      hasLure = true;
      continue;
    }
    tracksExcludingLure.add(g.track);
  }
  const trackCount = tracksExcludingLure.size + (hasLure ? clamp01(Number(lureTrackMultiplier)) : 0);

  return { maxEff, avgEff, levelMetric, trackCount };
}

function normalize01(value: number, min: number, max: number) {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return 0;
  if (max <= min) return 1;
  return (value - min) / (max - min);
}

function sortOptionsWeighted(
  options: FillToKillOption[],
  currentGags: GagInfo[],
  weights: SortWeights,
  gagWeights: GagConserveWeights,
  lureTrackMultiplier = 1,
) {
  const metrics = options.map((o) => computeWeightedMetrics(currentGags, o, gagWeights, lureTrackMultiplier));
  const levelMin = Math.min(...metrics.map((m) => m.levelMetric));
  const levelMax = Math.max(...metrics.map((m) => m.levelMetric));
  const trackMin = Math.min(...metrics.map((m) => m.trackCount));
  const trackMax = Math.max(...metrics.map((m) => m.trackCount));

  const scores = metrics.map((metric, idx): WeightedScore => {
    const accuracy = clamp01(options[idx].accuracy);
    const conserve = 1 - normalize01(metric.levelMetric, levelMin, levelMax);
    const tracks = 1 - normalize01(metric.trackCount, trackMin, trackMax);
    const total = weights.accuracy * accuracy + weights.conserve * conserve + weights.tracks * tracks;
    return { ...metric, total, accuracy, conserve, tracks };
  });

  const idxs = options.map((_, i) => i);
  idxs.sort((ia, ib) => {
    const sa = scores[ia].total;
    const sb = scores[ib].total;
    if (sa !== sb) return sb - sa;

    // Tie-breakers: higher accuracy, then lower level metric, then fewer tracks
    const a = options[ia];
    const b = options[ib];
    if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;

    const ma = metrics[ia];
    const mb = metrics[ib];
    if (ma.levelMetric !== mb.levelMetric) return ma.levelMetric - mb.levelMetric;
    if (ma.trackCount !== mb.trackCount) return ma.trackCount - mb.trackCount;

    if (a.overkill !== b.overkill) return a.overkill - b.overkill;
    return a.totalDamage - b.totalDamage;
  });

  return idxs.map((i) => ({ ...options[i], weightedScore: scores[i] }));
}



function normalizeGenerationCap(req: FillToKillRequest): number {
  const toggles = (req as any).toggles ?? {};

  const maxResultsCap = req.maxResults ?? toggles.maxResults ?? 12;
  const raw = (req as any).maxGenerated ?? toggles.maxGenerated ?? maxResultsCap * 30;
  const n = Number(raw);
  if (!Number.isFinite(n)) return maxResultsCap * 30;
  // Clamp to keep runtime sane on mobile; user can increase but we cap hard.
  const clamped = Math.max(50, Math.min(50000, Math.floor(n)));
  return clamped;
}

function normalizeToonRestrictions(req: FillToKillRequest): ToonRestriction[] {
  const incoming: ToonRestriction[] =
    (req.toonRestrictions ?? req.toggles?.toonRestrictions ?? []) as ToonRestriction[];
  const out: ToonRestriction[] = [];
  for (let i = 0; i < req.maxToons; i++) {
    out.push(incoming[i] ?? 'none');
  }
  return out;
}

function buildTrackCapacity(restrictions: ToonRestriction[], enabledTracks?: Record<GagTrack, boolean>) {
  const capacity: Record<GagTrack, number> = {
    Toonup: 0,
    Trap: 0,
    Lure: 0,
    Sound: 0,
    Throw: 0,
    Squirt: 0,
    Drop: 0,
  };

  const tracks = Object.keys(capacity) as GagTrack[];
  for (const t of tracks) {
    const enabled = enabledTracks ? enabledTracks[t] !== false : true;
    if (!enabled) {
      capacity[t] = 0;
      continue;
    }
    let count = 0;
    for (const r of restrictions) {
      if (toonAllows(t, r)) count += 1;
    }
    capacity[t] = count;
  }

  // Single-target rule: only one trap can be placed on a Cog.
  capacity.Trap = Math.min(capacity.Trap, 1);
  return capacity;
}

function trackCountKey(gags: GagInfo[]) {
  const counts: Record<string, number> = {};
  for (const g of gags) {
    const track = g.isOrganic ? `${g.track}:organic` : g.track;
    counts[track] = (counts[track] ?? 0) + 1;
  }
  return Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([track, count]) => `${track}:${count}`)
    .join('|');
}

// Three points let the one-Opera exact kill tie the cheapest two-Opera line
// on cost even when levels 1–3 are allowed.
const LEVEL_7_CONSERVATION_PENALTY = 3;

function filterDuplicateOrganicVariants(options: FillToKillOption[]): FillToKillOption[] {
  const preferred = new Map<string, { option: FillToKillOption; organicCount: number }>();
  for (const option of options) {
    // Generated options list each base gag in the same order, with its organic variant adjacent.
    const gags = option.addedGags.map(({ track, level, name }) => `${track}:${level}:${name}`).join('|');
    const key = `${gags}|${(option.accuracy * 100).toFixed(1)}`;
    const organicCount = option.addedGags.filter(({ isOrganic }) => isOrganic).length;
    const previous = preferred.get(key);
    // Among legal variants with the same displayed KO chance, require as few organic gags as possible.
    if (
      !previous ||
      organicCount < previous.organicCount ||
      (organicCount === previous.organicCount && option.overkill < previous.option.overkill)
    ) {
      preferred.set(key, { option, organicCount });
    }
  }
  return Array.from(preferred.values(), ({ option }) => option);
}

function bestOfEquivalent(
  a: FillToKillOption,
  b: FillToKillOption,
  level7Penalty: number,
): FillToKillOption {
  // Choose the one that "conserves" gags better among equivalent OHKO% + track composition.
  const maxA = maxGagLevel(a.addedGags);
  const maxB = maxGagLevel(b.addedGags);
  if (maxA !== maxB) return maxA < maxB ? a : b;

  const cost = (gags: GagInfo[]) => gags.reduce(
    (sum, gag) => sum + gag.level + (gag.level === 7 ? level7Penalty : 0),
    0,
  );
  const sumA = cost(a.addedGags);
  const sumB = cost(b.addedGags);
  if (sumA !== sumB) return sumA < sumB ? a : b;

  if (a.overkill !== b.overkill) return a.overkill < b.overkill ? a : b;
  if (a.totalDamage !== b.totalDamage) return a.totalDamage < b.totalDamage ? a : b;
  // Default stable
  return a;
}

function filterEquivalentOverkill(
  options: FillToKillOption[],
  conserveLevel7Gags: boolean,
): FillToKillOption[] {
  // User-defined: only remove options that have the SAME
  // - number of added gags
  // - track composition
  // - one-turn KO chance (to 0.1% as displayed)
  // keeping the one with lower gag cost.
  const level7Penalty = conserveLevel7Gags ? LEVEL_7_CONSERVATION_PENALTY : 0;
  const map = new Map<string, FillToKillOption>();
  for (const opt of options) {
    const accKey = Math.round(opt.accuracy * 1000); // 0.1% bins in probability space
    // Keep one-gag level 7 alternatives even when a cheaper gag has the same KO chance.
    const finisherKey = isOneGagLevel7Finisher(opt) ? formatExactKey(opt.addedGags) : '';
    const key = `${opt.addedGags.length}|${trackCountKey(opt.addedGags)}|${accKey}|${finisherKey}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, opt);
      continue;
    }
    map.set(key, bestOfEquivalent(prev, opt, level7Penalty));
  }
  return [...map.values()];
}

function filterSupersetsWithNoDisplayedAccuracyGain(options: FillToKillOption[]): FillToKillOption[] {
  // Core intent:
  //   If a combo is just another combo + extra gag(s), and it does NOT improve the
  //   displayed one-turn KO chance (0.1% bins), hide it.
  //
  // This is *subset/superset* based (multiset of added gags), not purely by length.
  // That keeps legitimate tradeoffs like "more low-level gags" vs "fewer high-level gags".
  const accKey = (opt: FillToKillOption) => Math.round(opt.accuracy * 1000); // 0.1% bins

  // Map exact added gag multiset -> displayed accuracy bucket
  const byKey = new Map<string, number>();
  for (const opt of options) {
    const key = formatExactKey(opt.addedGags);
    byKey.set(key, accKey(opt));
  }
  // For each option, see if any subset (including the empty subset) exists with
  // >= displayed accuracy.
  //
  // Why include the empty subset?
  // If the current selection already kills with X% accuracy, then any option
  // that only *adds* gags but does not improve (or even lowers) that displayed
  // kill chance should be hidden when "Hide overkill additions" is enabled.
  return options.filter((opt) => {
    const optAcc = accKey(opt);
    if (opt.addedGags.length <= 0) return true;

    // Enumerate subsets via bitmask (<= 15 subsets)
    const n = opt.addedGags.length;
    const seen = new Set<string>();
    for (let mask = 0; mask < (1 << n); mask++) {
      if (mask === (1 << n) - 1) continue; // skip full set (itself)
      const subset = opt.addedGags.filter((_, i) => mask & (1 << i));
      const exact = formatExactKey(subset);
      if (seen.has(exact)) continue;
      seen.add(exact);

      const subsetAcc = byKey.get(exact);
      if (subsetAcc !== undefined && subsetAcc >= optAcc) {
        return false;
      }
    }
    return true;
  });
}


// New ranking: among lines with the same gag count, track mix and displayed KO chance,
// keep the one that costs the fewest KO points. One-gag Lv. 7 finishers stay distinct.
function filterEquivalentByValue(
  options: FillToKillOption[],
  cost: (option: FillToKillOption) => number,
): FillToKillOption[] {
  const best = new Map<string, { option: FillToKillOption; cost: number }>();
  for (const option of options) {
    const finisherKey = isOneGagLevel7Finisher(option) ? formatExactKey(option.addedGags) : '';
    const key = `${option.addedGags.length}|${trackCountKey(option.addedGags)}|${Math.round(option.accuracy * 1000)}|${finisherKey}`;
    const optionCost = cost(option);
    const previous = best.get(key);
    if (
      !previous ||
      optionCost < previous.cost - 1e-9 ||
      (Math.abs(optionCost - previous.cost) <= 1e-9 && option.overkill < previous.option.overkill)
    ) {
      best.set(key, { option, cost: optionCost });
    }
  }
  return Array.from(best.values(), ({ option }) => option);
}

// New ranking: score every line in absolute KO points, then sort best first.
function sortOptionsByValue(
  options: FillToKillOption[],
  req: FillToKillRequest,
  target: ComboTarget,
  weights: GagConserveWeights,
  costs: ValueRankingCosts,
  hp: number,
): FillToKillOption[] {
  const scored = options.map((option) => {
    const { expectedDamage } = calculateComboOutcome(
      [...req.currentGags, ...option.addedGags],
      req.targetLevel,
      target,
    );
    return {
      ...option,
      valueScore: scoreByValue(option.addedGags, option.accuracy, expectedDamage, weights, costs, hp),
    };
  });
  return scored.sort(compareByValue(req.currentGags));
}

function computeCandidatePool(req: FillToKillRequest, trackCapacity: Record<GagTrack, number>): GagInfo[] {
  const toggles = (req as any).toggles ?? {};

  const initialLured = !!(req.isTargetAlreadyLured ?? toggles.isTargetAlreadyLured);

  const resolvedEnabledTracks: Record<GagTrack, boolean> =
    (req as any).enabledTracks ?? toggles.enabledTracks ?? {};

  const resolvedExclude =
    req.excludeLevels ?? {
      low1to3: !!toggles.excludeLow,
      level7: !!toggles.excludeLevel7,
      level6: !!toggles.excludeLevel6,
      level6ByTrack: toggles.excludeLevel6ByTrack ?? undefined,
    };

  return (req.availableGags ?? [])
    .filter((g) => g.affectsType === 'Cog')
    .filter((g) => g.dmgType !== 'Heal')
    .filter((g) => resolvedEnabledTracks[g.track] !== false)
    .filter((g) => !isLevelExcluded(g.level, g.track, resolvedExclude))
    .filter((g) => g.track !== 'Toonup')
    .filter((g) => !initialLured || (g.track !== 'Lure' && g.track !== 'Trap'))
    .filter((g) => trackCapacity[g.track] > 0)
    .sort(
      (a, b) =>
        a.level - b.level || a.track.localeCompare(b.track) || a.name.localeCompare(b.name),
    );
}

// Generate combinations WITH repetition (multiset) of size k
function generateAndEvaluate(
  req: FillToKillRequest,
  candidates: { gag: GagInfo; eligible: number }[],
  k: number,
  hp: number,
  target: ComboTarget,
  out: FillToKillOption[],
  seenExactAdded: Set<string>,
  selectedToonMasks: number[],
  trackCapacity: Record<GagTrack, number>,
) {
  const base = req.currentGags;
  const maxToons = req.maxToons;
  const { initialLured, existingTrap, rules, damageReductionPct } = target;
  const status = damageReductionPct
    ? { lured: initialLured, trapGag: existingTrap, damageReductionPct }
    : { lured: initialLured, trapGag: existingTrap };

  // Pre-compute base track counts for capacity pruning
  const baseCounts: Partial<Record<GagTrack, number>> = {};
  for (const g of base) {
    baseCounts[g.track] = (baseCounts[g.track] ?? 0) + 1;
  }

  const added: GagInfo[] = [];
  const eligibility: number[] = [];
  const addedCounts: Partial<Record<GagTrack, number>> = {};

  const generationCap = normalizeGenerationCap(req);

  function wouldExceedCapacity(track: GagTrack): boolean {
    const used = (baseCounts[track] ?? 0) + (addedCounts[track] ?? 0);
    // Trap is special: only one trap can be placed on a single target.
    if (track === 'Trap') return used >= 1;

    return used + 1 > (trackCapacity[track] ?? 0);
  }

  function recurse(startIdx: number, depth: number) {
    if (out.length >= generationCap) {
      // soft cap to keep runtime sane; sorting later keeps best
      return;
    }

    if (depth === k) {
      const all = [...base, ...added];
      if (all.length > maxToons) return;

      const total = calculateTotalDamage(all, status, rules).totalDamage;
      if (total < hp) return;

      // De-dupe exact identical gag selection (track+level+name+count)
      const exactKey = formatExactKey(added);
      if (seenExactAdded.has(exactKey)) return;
      seenExactAdded.add(exactKey);

      out.push({
        addedGags: [...added],
        totalDamage: total,
        overkill: total - hp,
        accuracy: calculateComboAccuracy(all, req.targetLevel, target),
      });
      return;
    }

    for (let i = startIdx; i < candidates.length; i++) {
      const { gag: g, eligible } = candidates[i];
      if (wouldExceedCapacity(g.track)) continue;

      eligibility.push(eligible);
      if ((req.organicTracks === undefined && depth + 1 < k) ||
          selectedToonMasks.some((occupied) => canAssignGagsToToons(eligibility, occupied))) {
        const previousCount = addedCounts[g.track] ?? 0;
        added.push(g);
        addedCounts[g.track] = previousCount + 1;
        recurse(i, depth + 1);
        addedCounts[g.track] = previousCount;
        added.pop();
      }
      eligibility.pop();
    }
  }

  recurse(0, 0);
}

function formatExactKey(gags: GagInfo[]) {
  // Sort by track then level then name for deterministic key
  const sorted = [...gags].sort(
    (x, y) =>
      x.track.localeCompare(y.track) ||
      x.level - y.level ||
      x.name.localeCompare(y.name) ||
      Number(!!x.isOrganic) - Number(!!y.isOrganic),
  );
  const counts: Record<string, number> = {};
  for (const g of sorted) {
    const k = `${g.track}:${g.level}:${g.name}${g.isOrganic ? ':organic' : ''}`;
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([k, v]) => `${k}x${v}`)
    .join('|');
}

// Shared by the calculator worker and the Battle Planner.
export function solveFillToKill(req: FillToKillRequest): FillToKillOption[] {
  const toggles = (req as any).toggles ?? {};
  const initialLured = !!(req.isTargetAlreadyLured ?? toggles.isTargetAlreadyLured);
  const rules: BattleRules = req.rules ?? toggles.rules ?? DEFAULT_BATTLE_RULES;
  const hpOverrideRaw = (req.targetHpOverride ?? toggles.targetHpOverride ?? null);
  const hpOverride = (hpOverrideRaw ?? null) !== null && Number.isFinite(Number(hpOverrideRaw))
    ? Math.max(0, Math.floor(Number(hpOverrideRaw)))
    : null;
  const hp = hpOverride ?? calculateCogHealth(req.targetLevel);
  const existingTrap = initialLured ? undefined : req.existingTrap;
  const damageReductionPct = Number(req.damageReductionPct) > 0 ? Number(req.damageReductionPct) : undefined;
  const target: ComboTarget = damageReductionPct
    ? { initialLured, existingTrap, targetHpOverride: hpOverride, rules, damageReductionPct }
    : { initialLured, existingTrap, targetHpOverride: hpOverride, rules };
  const addLimit = Number(req.maxAddedGags);
  const remaining = Math.max(
    0,
    Math.min(
      req.maxToons - req.currentGags.length,
      Number.isFinite(addLimit) && addLimit >= 0 ? Math.floor(addLimit) : Number.POSITIVE_INFINITY,
    ),
  );

  const preferAccuracy =
    req.preferAccuracy ?? (req as any).toggles?.preferAccuracy ?? true;

  const restrictions = normalizeToonRestrictions(req);
  const organicTracks = req.organicTracks;
  const selectedToonMasks = getSelectedToonMasks(req.currentGags, restrictions, organicTracks);
  if (selectedToonMasks.length === 0) return [];
  const sortMode = normalizeSortMode(req, preferAccuracy);
  const sortWeights = normalizeSortWeights(req);

  const enabledTracks: Record<GagTrack, boolean> =
    (req as any).enabledTracks ?? toggles.enabledTracks ?? {};

  const trackCapacity = buildTrackCapacity(restrictions, enabledTracks);
  const candidates = computeCandidatePool(req, trackCapacity)
    .flatMap((gag) => organicTracks && !gag.isOrganic ? [gag, { ...gag, isOrganic: true }] : [gag])
    .map((gag) => ({ gag, eligible: eligibleToons(gag, restrictions, organicTracks) }))
    .filter(({ eligible }) => eligible !== 0);

  const allOptions: FillToKillOption[] = [];
  const seenExactAdded = new Set<string>();

  // Include "already kills" option first (no added gags), so the UI can show it.
  const currentTotal = calculateTotalDamage(
    req.currentGags,
    damageReductionPct
      ? { lured: initialLured, trapGag: existingTrap, damageReductionPct }
      : { lured: initialLured, trapGag: existingTrap },
    rules,
  ).totalDamage;
  if (currentTotal >= hp) {
    allOptions.push({
      addedGags: [],
      totalDamage: currentTotal,
      overkill: currentTotal - hp,
      accuracy: calculateComboAccuracy(req.currentGags, req.targetLevel, target),
    });
    seenExactAdded.add(formatExactKey([]));
  }

  for (let k = 1; k <= remaining; k++) {
    generateAndEvaluate(
      req,
      candidates,
      k,
      hp,
      target,
      allOptions,
      seenExactAdded,
      selectedToonMasks,
      trackCapacity,
    );
  }

  const hideOverkillAdditions =
    !!(
      (req as any).hideOverkillAdditions ??
      (req as any).toggles?.hideOverkillAdditions
    );

  const distinctOptions = candidates.some(({ gag }) => gag.isOrganic)
    ? filterDuplicateOrganicVariants(allOptions)
    : allOptions;
  const gagWeights: GagConserveWeights =
    req.gagConserveWeights ?? req.toggles?.gagConserveWeights ?? {};
  const valueCosts = normalizeValueCosts(req.valueCosts ?? req.toggles?.valueCosts);
  let optionsToSort = distinctOptions;
  if (hideOverkillAdditions && sortMode === 'value') {
    // Drop redundant gags first, so a padded line can't knock out a cheaper finisher.
    optionsToSort = filterEquivalentByValue(
      filterSupersetsWithNoDisplayedAccuracyGain(distinctOptions),
      (option) => valueGagCost(option.addedGags, gagWeights, valueCosts),
    );
  } else if (hideOverkillAdditions) {
    // Under level 7 conservation, compare only lines that survive without redundant gags.
    // Otherwise a redundant winner can knock out every finisher in its group.
    optionsToSort = req.conserveLevel7Gags
      ? filterEquivalentOverkill(filterSupersetsWithNoDisplayedAccuracyGain(distinctOptions), true)
      : filterSupersetsWithNoDisplayedAccuracyGain(filterEquivalentOverkill(distinctOptions, false));
  }

  const maxResults = req.maxResults ?? (req as any).toggles?.maxResults ?? 20;

  const sorted =
    sortMode === 'value'
      ? sortOptionsByValue(
        optionsToSort,
        req,
        target,
        gagWeights,
        valueCosts,
        hp,
      )
      : sortMode === 'weighted'
      ? sortOptionsWeighted(
        optionsToSort,
        req.currentGags,
        sortWeights,
        (req as any).gagConserveWeights ?? (req as any).toggles?.gagConserveWeights ?? {},
        Number((req as any).toggles?.lureTrackMultiplier ?? 1),
      )
      : [...optionsToSort].sort((a, b) =>
        compareOptions(a, b, sortMode === 'accuracy'),
      );

  if (currentTotal >= hp) return sorted.slice(0, maxResults);

  // Reserve room for direct level 7 finishers while preserving the selected ranking.
  const finisherCount = sorted.filter(isOneGagLevel7Finisher).length;
  let regularSlots = Math.max(0, maxResults - finisherCount);
  return sorted.filter((option) => {
    if (isOneGagLevel7Finisher(option)) return true;
    if (regularSlots <= 0) return false;
    regularSlots -= 1;
    return true;
  }).slice(0, maxResults);
}
