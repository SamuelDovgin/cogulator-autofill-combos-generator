import { type SetStateAction, useSyncExternalStore } from 'react';
import { GagTracks } from '../data/gagTracksInfo';
import type { GagTrack } from '../types';
import {
  DEFAULT_GAG_CONSERVE_WEIGHTS,
  DEFAULT_SORT_MODE,
  DEFAULT_SORT_WEIGHTS,
  DEFAULT_VALUE_GAG_WEIGHTS,
} from '../utils/defaultSettings';
import type {
  GagConserveWeights,
  SortMode,
  SortWeights,
} from '../utils/fillToKill';
import type { OrganicTrack, ToonRestriction } from '../utils/toonTracks';
import {
  DEFAULT_VALUE_RANKING_COSTS,
  type ValueRankingCosts,
} from '../utils/valueRanking';
import {
  type BattleRules,
  DEFAULT_BATTLE_RULES,
} from '../utils/calculatorUtils';

/** Classic keeps the original sort modes and weights; 'value' is the New ranking. */
export type ComboRanking = 'classic' | 'value';

export type ExcludeLevels = {
  low1to3: boolean; // levels 1-3
  level7: boolean;
  // Per-track exclusion for level 6 (e.g., exclude L6 Throw but allow L6 Lure)
  level6ByTrack: Partial<Record<GagTrack, boolean>>;
};

// Level 6 Trap and Drop stay available by default.
export const DEFAULT_EXCLUDE: ExcludeLevels = {
  low1to3: true,
  level7: true,
  level6ByTrack: {
    Trap: false,
    Lure: true,
    Sound: true,
    Throw: true,
    Squirt: true,
    Drop: false,
  },
};

export const defaultEnabledTracks = (): Record<GagTrack, boolean> =>
  Object.fromEntries(GagTracks.map(({ name }) => [name, true])) as Record<
    GagTrack,
    boolean
  >;

/** Settings the Combo Calculator and the Battle Planner share. */
export interface CalculatorSettings {
  maxToons: 1 | 2 | 3 | 4;
  toonRestrictions: ToonRestriction[];
  organicEnabled: boolean;
  organicTracks: OrganicTrack[];
  excludeLevels: ExcludeLevels;
  enabledTracks: Record<GagTrack, boolean>;
  sortMode: SortMode;
  sortWeights: SortWeights;
  gagConserveWeights: GagConserveWeights;
  hideOverkillAdditions: boolean;
  conserveLevel7Gags: boolean;
  lureTracksMultiplierEnabled: boolean;
  lureTracksMultiplier: number;
  /** Which kill-combo ranking is active. Classic uses the settings above unchanged. */
  comboRanking: ComboRanking;
  /** Per-gag weights for the New ranking, separate from the Classic gagConserveWeights. */
  valueGagWeights: GagConserveWeights;
  valueCosts: ValueRankingCosts;
  /** Accuracy and Trap rules for every calculation: Classic, or 'updated' (shown as New). */
  battleRules: BattleRules;
}

export function defaultCalculatorSettings(): CalculatorSettings {
  return {
    maxToons: 4,
    toonRestrictions: ['none', 'none', 'none', 'none'],
    organicEnabled: false,
    organicTracks: [],
    excludeLevels: DEFAULT_EXCLUDE,
    enabledTracks: defaultEnabledTracks(),
    sortMode: DEFAULT_SORT_MODE,
    sortWeights: DEFAULT_SORT_WEIGHTS,
    gagConserveWeights: { ...DEFAULT_GAG_CONSERVE_WEIGHTS },
    hideOverkillAdditions: true,
    conserveLevel7Gags: false,
    lureTracksMultiplierEnabled: true,
    lureTracksMultiplier: 0.5,
    comboRanking: 'classic',
    valueGagWeights: { ...DEFAULT_VALUE_GAG_WEIGHTS },
    valueCosts: { ...DEFAULT_VALUE_RANKING_COSTS },
    battleRules: DEFAULT_BATTLE_RULES,
  };
}

type Key = keyof CalculatorSettings;
type Setter<K extends Key> = (
  value: SetStateAction<CalculatorSettings[K]>,
) => void;

let settings = defaultCalculatorSettings();
const listeners = new Set<() => void>();
const setters = new Map<Key, Setter<Key>>();

export function getCalculatorSettings() {
  return settings;
}

export function updateCalculatorSettings(patch: Partial<CalculatorSettings>) {
  settings = { ...settings, ...patch };
  for (const listener of listeners) listener();
}

export function resetCalculatorSettings() {
  updateCalculatorSettings(defaultCalculatorSettings());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The whole shared settings object, for views that only read it. */
export function useCalculatorSettings() {
  return useSyncExternalStore(
    subscribe,
    getCalculatorSettings,
    getCalculatorSettings,
  );
}

function setterFor<K extends Key>(key: K): Setter<K> {
  const cached = setters.get(key);
  if (cached) return cached as unknown as Setter<K>;
  const setter: Setter<K> = (value) => {
    const next =
      typeof value === 'function'
        ? (value as (previous: CalculatorSettings[K]) => CalculatorSettings[K])(
            settings[key],
          )
        : value;
    if (Object.is(next, settings[key])) return;
    updateCalculatorSettings({ [key]: next } as Partial<CalculatorSettings>);
  };
  setters.set(key, setter as unknown as Setter<Key>);
  return setter;
}

/** Works like useState, but every view reads and writes the same value. */
export function useCalculatorSetting<K extends Key>(key: K) {
  const value = useSyncExternalStore(
    subscribe,
    () => settings[key],
    () => settings[key],
  );
  return [value, setterFor(key)] as const;
}
