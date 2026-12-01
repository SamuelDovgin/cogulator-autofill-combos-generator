import type {
  CalculatorSettings,
  ExcludeLevels,
} from '../settings/calculatorSettings';
import type { GagInfo, GagTrack } from '../types';
import type { BattleRules } from '../utils/calculatorUtils';
import {
  DEFAULT_GAG_CONSERVE_WEIGHTS,
  DEFAULT_SORT_MODE,
  DEFAULT_SORT_WEIGHTS,
} from '../utils/defaultSettings';
import type {
  GagConserveWeights,
  RankingMode,
  SortWeights,
} from '../utils/fillToKill';
import type { ValueRankingCosts } from '../utils/valueRanking';
import {
  type OrganicTrack,
  type ToonRestriction,
  toonAllows,
} from '../utils/toonTracks';
import {
  battleGags,
  type BoilerState,
  makeToon,
  type ToonState,
} from './model';

/** Calculator settings in the plain form the planner worker receives. */
export interface PlannerSettings {
  toons: 1 | 2 | 3 | 4;
  toonRestrictions: ToonRestriction[];
  /** Omitted when organic gags are off in the calculator. */
  organicTracks?: OrganicTrack[];
  excludeLevels: ExcludeLevels;
  enabledTracks: Partial<Record<GagTrack, boolean>>;
  /** 'value' when the calculator's New ranking is on. */
  sortMode: RankingMode;
  sortWeights: SortWeights;
  /** The active ranking's gag weights: Classic, or the New ranking's own table. */
  gagConserveWeights: GagConserveWeights;
  hideOverkillAdditions: boolean;
  conserveLevel7Gags: boolean;
  lureTrackMultiplier: number;
  /** New ranking costs. Omitted means the defaults. */
  valueCosts?: ValueRankingCosts;
  /** Battle rules for accuracy and Traps. Omitted means the Classic rules. */
  rules?: BattleRules;
  /**
   * Experimental, off unless set: also try one group Lure that springs a Trap on
   * each Cog a Trap can knock out. Omitted keeps the planner's original candidates.
   */
  lureTrapOpener?: boolean;
}

export function plannerSettingsFrom(
  settings: CalculatorSettings,
): PlannerSettings {
  const toons = settings.maxToons;
  const perToon = <T>(values: T[], fallback: T) =>
    Array.from({ length: toons }, (_, toon) => values[toon] ?? fallback);
  // The planner follows whichever ranking the calculator shows.
  const value = settings.comboRanking === 'value';
  return {
    toons,
    toonRestrictions: perToon(settings.toonRestrictions, 'none'),
    organicTracks: settings.organicEnabled
      ? perToon(settings.organicTracks, '')
      : undefined,
    excludeLevels: settings.excludeLevels,
    enabledTracks: settings.enabledTracks,
    sortMode: value ? 'value' : settings.sortMode,
    sortWeights: settings.sortWeights,
    gagConserveWeights: value
      ? settings.valueGagWeights
      : settings.gagConserveWeights,
    hideOverkillAdditions: settings.hideOverkillAdditions,
    conserveLevel7Gags: settings.conserveLevel7Gags,
    lureTrackMultiplier: settings.lureTracksMultiplierEnabled
      ? settings.lureTracksMultiplier
      : 1,
    ...(value ? { valueCosts: settings.valueCosts } : {}),
    rules: settings.battleRules,
  };
}

/** The planner's original assumptions: four maxed Toons, every track and level. */
export function legacyPlannerSettings(allowLevel7: boolean): PlannerSettings {
  return {
    toons: 4,
    toonRestrictions: ['none', 'none', 'none', 'none'],
    excludeLevels: { low1to3: false, level7: !allowLevel7, level6ByTrack: {} },
    enabledTracks: {},
    sortMode: DEFAULT_SORT_MODE,
    sortWeights: DEFAULT_SORT_WEIGHTS,
    gagConserveWeights: DEFAULT_GAG_CONSERVE_WEIGHTS,
    hideOverkillAdditions: true,
    conserveLevel7Gags: false,
    lureTrackMultiplier: 0.5,
  };
}

export function isLevelExcluded(
  gag: Pick<GagInfo, 'track' | 'level'>,
  exclude: ExcludeLevels,
) {
  if (exclude.level7 && gag.level === 7) return true;
  if (gag.level === 6 && exclude.level6ByTrack[gag.track]) return true;
  return exclude.low1to3 && gag.level <= 3;
}

const bossTracks: GagTrack[] = ['Sound', 'Throw', 'Squirt'];

/**
 * Lv. 6 gags are saved for the Boiler. Once it can take damage, the planner
 * may spend Lv. 6 Sound, Throw and Squirt even when the calculator hides them.
 */
export function plannerExclusions(
  settings: PlannerSettings,
  boiler?: BoilerState,
): ExcludeLevels {
  const exclude = settings.excludeLevels;
  if (!boiler?.hp || boiler.phase === 'Defensive') return exclude;
  return {
    ...exclude,
    level6ByTrack: {
      ...exclude.level6ByTrack,
      ...Object.fromEntries(bossTracks.map((track) => [track, false])),
    },
  };
}

/** Every Lv. 6 gag, for a clearly labeled fallback when nothing else is safe. */
export function escalationExclusions(exclude: ExcludeLevels): ExcludeLevels {
  return { ...exclude, level6ByTrack: {} };
}

export function excludesLevel6(exclude: ExcludeLevels) {
  return Object.values(exclude.level6ByTrack).some(Boolean);
}

/** Maxed Toons with enough of every gag the calculator settings allow. */
export function toonsFromSettings(
  settings: PlannerSettings,
  exclude = settings.excludeLevels,
): ToonState[] {
  return Array.from({ length: settings.toons }, (_, toon) => ({
    ...makeToon(),
    stock: battleGags.map((gag) =>
      settings.enabledTracks[gag.track] !== false &&
      toonAllows(gag.track, settings.toonRestrictions[toon] ?? 'none') &&
      !isLevelExcluded(gag, exclude)
        ? 2
        : 0,
    ),
    organic: settings.organicTracks?.[toon] ?? '',
  }));
}
