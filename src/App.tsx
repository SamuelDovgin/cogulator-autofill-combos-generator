import './App.css';

import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSound } from 'use-sound';

import { Header } from './components/Header';
import { PlannerToggle } from './components/PlannerToggle';
import { CogDamageTable } from './components/CogDamageTable';
import CalculationDisplay from './components/CalculationDisplay';
import GagTrack from './components/GagTrack';
import { KillOptionsTable } from './components/KillOptionsTable';
import SettingsJsonModal from './components/SettingsJsonModal';
import InfoTip from './components/InfoTip';
import { TeamSettingsPanel } from './components/TeamSettingsPanel';
import AccuracyPopover from './components/AccuracyPopover';
import { Footer } from './components/Footer';

import { GagTracks } from './data/gagTracksInfo';
import { type BattleRules, calculateComboAccuracy, calculateCogHealth, calculateMaxCogLevel, calculateTotalDamage, DEFAULT_BATTLE_RULES, DEFENSE_UP_LEVELS, explainComboAccuracy, getActiveTrap, getGagDmg } from './utils/calculatorUtils';
import { getUniqueId } from './utils/uniqueUtils';

import type { GagInfo, GagInstance, GagTrack as GagTrackName } from './types';
import type { ToonRestriction, SortMode, SortWeights, GagConserveWeights } from './utils/fillToKillOptionsWorker';
import { SfxContext } from './context/sfxContext';
import { defaultEnabledTracks, useFillToKillOptions } from './hooks/useFillToKillOptions';
import { findCanonicalGag } from './utils/gagLookup';
import { canAssignGagsToToons, eligibleToons, getSelectedToonMasks, toonAllows } from './utils/toonTracks';
import type { OrganicTrack } from './utils/toonTracks';
import { DEFAULT_GAG_CONSERVE_WEIGHTS, DEFAULT_MAX_GENERATED, DEFAULT_SORT_MODE, DEFAULT_SORT_WEIGHTS, DEFAULT_TARGET_LEVEL, DEFAULT_VALUE_GAG_WEIGHTS } from './utils/defaultSettings';
import { type ComboRanking, DEFAULT_EXCLUDE, useCalculatorSetting } from './settings/calculatorSettings';
import { DEFAULT_VALUE_RANKING_COSTS, normalizeValueCosts, type ValueRankingCosts } from './utils/valueRanking';

import clickSfxFile from '../assets/sounds/Click.mp3';
import hoverSfxFile from '../assets/sounds/GUI_rollover.mp3';

const HIDE_TOONUP = true;
const QuickPlanner = lazy(() => import('./battle/QuickPlanner'));
const priorTrapOptions = (GagTracks.find(({ name }) => name === 'Trap')?.gags ?? [])
  .flatMap((gag) => [
    { value: gag.name, label: gag.name, gag },
    { value: `Organic ${gag.name}`, label: `Organic ${gag.name}`, gag: { ...gag, isOrganic: true } },
  ]);


type ExportedGag = Pick<GagInfo, 'track' | 'level' | 'name' | 'isOrganic'>;

type FullSettingsV1 = {
  schemaVersion: 1;
  exportedAt: string;
  settings: {
    soundEnabled: boolean;
    maxToons: 1 | 2 | 3 | 4;
    toonRestrictions: ToonRestriction[];
    organicEnabled?: boolean;
    organicTracks?: OrganicTrack[];
    excludeLevels: typeof DEFAULT_EXCLUDE;
    enabledTracks: Record<GagTrackName, boolean>;
    sortMode: SortMode;
    sortWeights: SortWeights;
    gagConserveWeights: GagConserveWeights;
    comboRanking?: ComboRanking;
    valueGagWeights?: GagConserveWeights;
    valueCosts?: ValueRankingCosts;
    battleRules?: BattleRules;
    hideOverkillAdditions: boolean;
    conserveLevel7Gags: boolean;
    maxGenerated: number;
    showKillHints: boolean;
    greyOutExcludedLevels: boolean;
    isTargetAlreadyLured: boolean;
    priorTrap?: string;
    defenseUpPct?: number;
    toonsOnCog?: number | null;
    targetHpOverride: number | null;
    targetCurrentDamage: number | null;
    targetLevel: number | null;
    selectedGags: ExportedGag[];
  };
};

// Copies imported weights onto a base table, keeping only numbers and clamping them to 0..1.
function mergeWeights(base: GagConserveWeights, raw: object): GagConserveWeights {
  const next: GagConserveWeights = { ...base };
  for (const [key, value] of Object.entries(raw)) {
    const n = Number(value);
    if (Number.isFinite(n)) next[key] = Math.max(0, Math.min(1, n));
  }
  return next;
}

function subscribeToMode(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function isPlannerRoute() {
  return window.location.hash === '#planner';
}

export default function App() {
  const planner = useSyncExternalStore(subscribeToMode, isPlannerRoute);
  const [openedPlanner, setOpenedPlanner] = useState(planner);
  if (planner && !openedPlanner) setOpenedPlanner(true);

  return (
    <>
      <div hidden={planner}><ComboCalculator /></div>
      {openedPlanner && (
        <div hidden={!planner}>
          <Suspense fallback={
            <div className="flex justify-end p-4">
              <output className="mr-auto text-sm text-slate-200">Loading Battle Planner…</output>
              <PlannerToggle active />
            </div>
          }>
            <QuickPlanner visible={planner} />
          </Suspense>
        </div>
      )}
    </>
  );
}

function ComboCalculator() {
  const [selectedGags, setSelectedGags] = useState<GagInstance[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Shared with the Battle Planner, so both views use the same Toons, exclusions and weights.
  const [maxToons, setMaxToons] = useCalculatorSetting('maxToons');
  const [toonRestrictions, setToonRestrictions] = useCalculatorSetting('toonRestrictions');
  const [organicEnabled, setOrganicEnabled] = useCalculatorSetting('organicEnabled');
  const [organicTracks, setOrganicTracks] = useCalculatorSetting('organicTracks');
  const [excludeLevels, setExcludeLevels] = useCalculatorSetting('excludeLevels');
  const [enabledTracks, setEnabledTracks] = useCalculatorSetting('enabledTracks');
  const [sortMode, setSortMode] = useCalculatorSetting('sortMode');
  const [sortWeights, setSortWeights] = useCalculatorSetting('sortWeights');
  const [gagConserveWeights, setGagConserveWeights] = useCalculatorSetting('gagConserveWeights');
  // The New ranking has its own weights and costs, so switching never touches the Classic ones.
  const [comboRanking, setComboRanking] = useCalculatorSetting('comboRanking');
  const [valueGagWeights, setValueGagWeights] = useCalculatorSetting('valueGagWeights');
  const [valueCosts, setValueCosts] = useCalculatorSetting('valueCosts');
  // Classic or updated (New) accuracy and Trap rules, for every number on the page.
  const [battleRules, setBattleRules] = useCalculatorSetting('battleRules');
  const preferAccuracy = sortMode === 'accuracy';
  const [hideOverkillAdditions, setHideOverkillAdditions] = useCalculatorSetting('hideOverkillAdditions');
  const [conserveLevel7Gags, setConserveLevel7Gags] = useCalculatorSetting('conserveLevel7Gags');
  const [showScores, setShowScores] = useState(false);
  const [maxGenerated, setMaxGenerated] = useState(DEFAULT_MAX_GENERATED);
  const [maxDisplayed, setMaxDisplayed] = useState(30);

  const [showKillHints, setShowKillHints] = useState(true);
  const [greyOutExcludedLevels, setGreyOutExcludedLevels] = useState(true);
  const [isTargetAlreadyLured, setIsTargetAlreadyLured] = useState(false);
  const [priorTrap, setPriorTrap] = useState('');
  // Market Research's Defense Up: the Cog takes this many percent less damage (0 = none).
  const [defenseUpPct, setDefenseUpPct] = useState(0);
  // Most Toons the kill lines may use on this Cog; null means every Toon on the team.
  const [toonsOnCog, setToonsOnCog] = useState<number | null>(null);
  const [lureTracksMultiplierEnabled, setLureTracksMultiplierEnabled] = useCalculatorSetting('lureTracksMultiplierEnabled');
  const [lureTracksMultiplier, setLureTracksMultiplier] = useCalculatorSetting('lureTracksMultiplier');
  const [targetHpText, setTargetHpText] = useState('');
  const [currentDmgText, setCurrentDmgText] = useState('');

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  // Hover preview state (temporary, not committed)
  const [previewGag, setPreviewGag] = useState<GagInstance | null>(null);
  const [previewLevel, setPreviewLevel] = useState<number | null>(null);

  // Fill-to-kill state
  const [targetLevel, setTargetLevel] = useState<number | null>(DEFAULT_TARGET_LEVEL);

  const {
    fillToKillLoading: isFillLoading,
    fillToKillOptions: fillOptions,
    fillToKillFailed: isFillFailed,
    computeFillToKillOptions,
  } = useFillToKillOptions();

  const [playClickRaw] = useSound(clickSfxFile, { soundEnabled, volume: 0.5 });
  const [playHoverRaw] = useSound(hoverSfxFile, { soundEnabled, volume: 0.35 });

  const playClickSfx = useCallback(() => {
    try {
      playClickRaw();
    } catch {
      // ignore
    }
  }, [playClickRaw]);

  const playHoverSfx = useCallback(() => {
    try {
      playHoverRaw();
    } catch {
      // ignore
    }
  }, [playHoverRaw]);

  // Keep selection capped to maxToons
  useEffect(() => {
    setSelectedGags((prev) => (prev.length > maxToons ? prev.slice(0, maxToons) : prev));
  }, [maxToons]);

  // If the target is already lured, we treat this round as a pure attack round: no Lure/Trap gags.
  useEffect(() => {
    if (!isTargetAlreadyLured) return;
    setPriorTrap('');
    setSelectedGags((prev) => prev.filter((g) => g.track !== 'Lure' && g.track !== 'Trap'));
    setPreviewGag((prev) => (prev && (prev.track === 'Lure' || prev.track === 'Trap') ? null : prev));
  }, [isTargetAlreadyLured]);

  // Keep toon restriction list in sync with maxToons
  useEffect(() => {
    setToonRestrictions((prev) => {
      const next = [...prev];
      while (next.length < maxToons) next.push('none');
      return next.slice(0, maxToons);
    });
  }, [maxToons]);

  // Effective (possibly previewed) level & selection
  const effectiveTargetLevel = useMemo(() => (previewLevel !== null ? previewLevel : targetLevel), [previewLevel, targetLevel]);

  const targetHpOverride = useMemo(() => {
    const t = targetHpText.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.floor(n));
  }, [targetHpText]);
  const targetCurrentDamage = useMemo(() => {
    const t = currentDmgText.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.floor(n));
  }, [currentDmgText]);

  const effectiveTargetHpOverride = useMemo(() => {
    if (targetHpOverride !== null) return targetHpOverride;
    if (targetCurrentDamage === null) return null;
    if (effectiveTargetLevel === null) return null;
    return Math.max(0, calculateCogHealth(effectiveTargetLevel) - targetCurrentDamage);
  }, [targetHpOverride, targetCurrentDamage, effectiveTargetLevel]);
  const displaySelectedGags = useMemo(() => {
    const base = selectedGags.slice(0, maxToons);
    const canAddPreview = !!previewGag && base.length < maxToons;
    if (canAddPreview) return [...base, previewGag!];
    return base;
  }, [selectedGags, previewGag, maxToons]);

  const calcSelectedGags = useMemo(() => {
    if (!isTargetAlreadyLured) return displaySelectedGags;
    return displaySelectedGags.filter((g) => g.track !== 'Lure' && g.track !== 'Trap');
  }, [displaySelectedGags, isTargetAlreadyLured]);

  const organicRoster = organicEnabled ? organicTracks : undefined;
  const activeToonRestrictions = useMemo(
    () => Array.from({ length: maxToons }, (_, i) => toonRestrictions[i] ?? 'none'),
    [maxToons, toonRestrictions],
  );
  const selectedToonMasks = useMemo(
    () => getSelectedToonMasks(calcSelectedGags, activeToonRestrictions, organicRoster),
    [calcSelectedGags, activeToonRestrictions, organicRoster],
  );
  const canAddToRoster = useCallback(
    (added: GagInfo[]) => {
      const eligibility = added.map((gag) => eligibleToons(gag, activeToonRestrictions, organicRoster));
      return selectedToonMasks.some((occupied) => canAssignGagsToToons(eligibility, occupied));
    },
    [activeToonRestrictions, organicRoster, selectedToonMasks],
  );
  const existingTrap = isTargetAlreadyLured
    ? undefined
    : priorTrapOptions.find(({ value }) => value === priorTrap)?.gag;
  const cogStatus = useMemo(
    () => ({ lured: isTargetAlreadyLured, trapGag: existingTrap, ...(defenseUpPct ? { damageReductionPct: defenseUpPct } : {}) }),
    [isTargetAlreadyLured, existingTrap, defenseUpPct],
  );
  const comboTarget = useMemo(() => ({
    initialLured: isTargetAlreadyLured,
    existingTrap,
    targetHpOverride: effectiveTargetHpOverride,
    rules: battleRules,
    ...(defenseUpPct ? { damageReductionPct: defenseUpPct } : {}),
  }), [isTargetAlreadyLured, existingTrap, effectiveTargetHpOverride, battleRules, defenseUpPct]);
  // A per-Cog Toon limit below the team size; the Toon setup itself doesn't change.
  const cogToonLimit = toonsOnCog !== null && toonsOnCog < maxToons ? toonsOnCog : maxToons;
  const { totalDamage, baseDamage, groupBonus, lureBonus, defenseUp: defenseUpDamage = 0 } = useMemo(
    () => calculateTotalDamage(calcSelectedGags, cogStatus, battleRules),
    [calcSelectedGags, cogStatus, battleRules],
  );
  const selectedTraps = calcSelectedGags.filter(({ track }) => track === 'Trap');
  const activeTrap = getActiveTrap(selectedTraps, battleRules, existingTrap);
  const trapsCancel = !activeTrap && selectedTraps.length + Number(!!existingTrap) > 1;
  const pendingTrap = calcSelectedGags.some(({ track }) => track === 'Lure')
    ? undefined
    : activeTrap;

  const selectionAccuracy = useMemo(
    () => calculateComboAccuracy(calcSelectedGags, effectiveTargetLevel, comboTarget),
    [calcSelectedGags, effectiveTargetLevel, comboTarget],
  );

  const accuracyExplanation = useMemo(
    () => explainComboAccuracy(calcSelectedGags, effectiveTargetLevel, comboTarget),
    [calcSelectedGags, effectiveTargetLevel, comboTarget],
  );

  const damageExplanation = useMemo(() => {
    if (displaySelectedGags.length === 0) return 'No gags selected.';
    const parts: string[] = [];
    parts.push('Damage numbers below assume all selected gags hit (separate from Accuracy).');
    parts.push(
      defenseUpDamage
        ? `Total = Base (${baseDamage}) + Group (${groupBonus}) + Lure (${lureBonus}) - Defense Up (${defenseUpDamage}) = ${totalDamage}`
        : `Total = Base (${baseDamage}) + Group (${groupBonus}) + Lure (${lureBonus}) = ${totalDamage}`,
    );
    parts.push('Base: sum of each track\'s damage after track interactions (Trap triggers on Lure hit; Drop deals 0 to lured).');
    parts.push('Group: for each non-Lure track where 2+ gags are used together, +ceil(trackDamage/5).');
    parts.push('Lure: if target becomes lured and a non-Sound damage track hits, +ceil(trackDamage/2), then lure ends.');
    parts.push('Organic damage is included in Base before Group and Lure bonuses. Organic Lure raises base accuracy.');
    if (defenseUpDamage) {
      parts.push(`Defense Up: the Cog takes ${defenseUpPct}% less damage, so the total is cut by ${defenseUpPct}% and rounded down.`);
    }
    return parts.join('\n');
  }, [displaySelectedGags, baseDamage, groupBonus, lureBonus, defenseUpDamage, defenseUpPct, totalDamage]);

  const maxCogLevel = useMemo(
    () => calculateMaxCogLevel(calcSelectedGags, cogStatus, battleRules),
    [calcSelectedGags, cogStatus, battleRules],
  );

  const maxCogExplanation = useMemo(() => {
    if (displaySelectedGags.length === 0) return 'No gags selected.';
    return (
      'Max Cog Level is the highest level (1..20) whose HP is <= the Total Damage shown (assuming all gags hit).\n' +
      'It does NOT account for Accuracy; use Accuracy / combo list for KO probability.'
    );
  }, [displaySelectedGags]);

  const handleGagSelect = (gag: GagInfo) => {
    // If you're committing a gag while it's being previewed, avoid double-adding.
    setPreviewGag(null);
    setSelectedGags((prev) => {
      if (prev.length >= maxToons) return prev;
      return [...prev, { ...gag, id: getUniqueId() }];
    });
  };

  const handleSelectionChanged = (gags: GagInstance[]) => {
    // Never commit preview gags.
    const committed = gags.filter((g) => !g.isPreview);
    setSelectedGags(committed.slice(0, maxToons));
  };

  const handleCogLevelClick = (level: number) => {
    // Commit target level on click.
    setPreviewLevel(null);
    setTargetLevel(level);
    playClickSfx();
  };

  const resetDefaults = useCallback(() => {
    setSelectedGags([]);
    setTargetLevel(DEFAULT_TARGET_LEVEL);
    setPreviewLevel(null);
    setPreviewGag(null);
    setMaxToons(4);
    setToonRestrictions(['none', 'none', 'none', 'none']);
    setOrganicEnabled(false);
    setOrganicTracks([]);
    setExcludeLevels(DEFAULT_EXCLUDE);
    setEnabledTracks(defaultEnabledTracks());
    setSortMode(DEFAULT_SORT_MODE);
    setSortWeights(DEFAULT_SORT_WEIGHTS);
    setGagConserveWeights({ ...DEFAULT_GAG_CONSERVE_WEIGHTS });
    setComboRanking('classic');
    setValueGagWeights({ ...DEFAULT_VALUE_GAG_WEIGHTS });
    setValueCosts({ ...DEFAULT_VALUE_RANKING_COSTS });
    setBattleRules(DEFAULT_BATTLE_RULES);
    setHideOverkillAdditions(true);
    setConserveLevel7Gags(false);
    setMaxGenerated(DEFAULT_MAX_GENERATED);
    setShowKillHints(true);
    setGreyOutExcludedLevels(true);
    setIsTargetAlreadyLured(false);
    setPriorTrap('');
    setDefenseUpPct(0);
    setToonsOnCog(null);
    setTargetHpText('');
    setSoundEnabled(true);
  }, []);

  const getFullSettingsJson = useCallback(() => {
    const exported: FullSettingsV1 = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        soundEnabled,
        maxToons,
        toonRestrictions,
        organicEnabled,
        organicTracks,
        excludeLevels,
        enabledTracks,
        sortMode,
        sortWeights,
        gagConserveWeights,
        comboRanking,
        valueGagWeights,
        valueCosts,
        battleRules,
        hideOverkillAdditions,
        conserveLevel7Gags,
        maxGenerated,
        showKillHints,
        greyOutExcludedLevels,
        isTargetAlreadyLured,
        ...(priorTrap ? { priorTrap } : {}),
        ...(defenseUpPct ? { defenseUpPct } : {}),
        ...(toonsOnCog !== null ? { toonsOnCog } : {}),
        targetHpOverride,
        targetCurrentDamage,
        targetLevel,
        selectedGags: selectedGags
          .filter((g) => !g.isPreview)
          .slice(0, maxToons)
          .map((g) => ({
            track: g.track,
            level: g.level,
            name: g.name,
            isOrganic: !!g.isOrganic,
          })),
      },
    };
    return JSON.stringify(exported, null, 2);
  }, [
    soundEnabled,
    maxToons,
    toonRestrictions,
    organicEnabled,
    organicTracks,
    excludeLevels,
    enabledTracks,
    sortMode,
    sortWeights,
    gagConserveWeights,
    comboRanking,
    valueGagWeights,
    valueCosts,
    battleRules,
    hideOverkillAdditions,
    conserveLevel7Gags,
    maxGenerated,
    showKillHints,
    greyOutExcludedLevels,
    isTargetAlreadyLured,
    priorTrap,
    defenseUpPct,
    toonsOnCog,
    targetHpOverride,
    targetCurrentDamage,
    targetLevel,
    selectedGags,
  ]);

  const getWeightsJson = useCallback(() => {
    const weightsOnly = {
      schemaVersion: 1,
      weightsOnly: true,
      sortMode,
      sortWeights,
      gagConserveWeights,
      comboRanking,
      valueGagWeights,
      valueCosts,
    };
    return JSON.stringify(weightsOnly, null, 2);
  }, [sortMode, sortWeights, gagConserveWeights, comboRanking, valueGagWeights, valueCosts]);

  const applySettingsJson = useCallback(
    (raw: string): { ok: boolean; message: string } => {
      let obj: any;
      try {
        obj = JSON.parse(raw);
      } catch {
        return { ok: false, message: 'Invalid JSON (could not parse).' };
      }

      // Weights-only import
      if (obj && obj.weightsOnly) {
        if (obj.sortMode === 'accuracy' || obj.sortMode === 'conserve' || obj.sortMode === 'weighted') {
          setSortMode(obj.sortMode);
        }
        if (obj.sortWeights && typeof obj.sortWeights === 'object') {
          const next: SortWeights = {
            accuracy: Number.isFinite(Number(obj.sortWeights.accuracy)) ? Math.max(0, Number(obj.sortWeights.accuracy)) : sortWeights.accuracy,
            conserve: Number.isFinite(Number(obj.sortWeights.conserve)) ? Math.max(0, Number(obj.sortWeights.conserve)) : sortWeights.conserve,
            tracks: Number.isFinite(Number(obj.sortWeights.tracks)) ? Math.max(0, Number(obj.sortWeights.tracks)) : sortWeights.tracks,
          };
          setSortWeights(next);
        }

        if (obj.gagConserveWeights && typeof obj.gagConserveWeights === 'object') {
          // Shallow-merge onto existing weights; values are clamped to 0..1
          const next: GagConserveWeights = { ...gagConserveWeights };
          for (const [k, v] of Object.entries(obj.gagConserveWeights)) {
            const n = Number(v);
            if (!Number.isFinite(n)) continue;
            next[k] = Math.max(0, Math.min(1, n));
          }
          setGagConserveWeights(next);
        }
        if (obj.comboRanking === 'classic' || obj.comboRanking === 'value') {
          setComboRanking(obj.comboRanking);
        }
        if (obj.valueGagWeights && typeof obj.valueGagWeights === 'object') {
          setValueGagWeights(mergeWeights(valueGagWeights, obj.valueGagWeights));
        }
        if (obj.valueCosts && typeof obj.valueCosts === 'object') {
          setValueCosts(normalizeValueCosts(obj.valueCosts));
        }
        return { ok: true, message: 'Applied weights-only JSON.' };
      }

      // Full settings import (Option B)
      if (!obj || obj.schemaVersion !== 1 || !obj.settings) {
        return { ok: false, message: 'JSON did not look like an exported settings object.' };
      }

      const s = obj.settings;

      if (typeof s.soundEnabled === 'boolean') setSoundEnabled(s.soundEnabled);

      if (s.maxToons === 1 || s.maxToons === 2 || s.maxToons === 3 || s.maxToons === 4) {
        setMaxToons(s.maxToons);
      }

      if (Array.isArray(s.toonRestrictions)) {
        setToonRestrictions(
          s.toonRestrictions
            .slice(0, 4)
            .map((v: any) => (typeof v === 'string' ? v : 'none')),
        );
      }

      setOrganicEnabled(s.organicEnabled === true);
      setOrganicTracks(
        Array.isArray(s.organicTracks)
          ? s.organicTracks.slice(0, 4).map((track: unknown, i: number) => {
            const restriction = s.toonRestrictions?.[i] ?? 'none';
            const knownTrack = GagTracks.find(({ name }) => name === track)?.name;
            return knownTrack && toonAllows(knownTrack, restriction) ? knownTrack : '';
          })
          : [],
      );

      if (s.excludeLevels && typeof s.excludeLevels === 'object') {
        // Be forgiving: merge with defaults.
        const merged = {
          ...DEFAULT_EXCLUDE,
          ...s.excludeLevels,
          level6ByTrack: {
            ...DEFAULT_EXCLUDE.level6ByTrack,
            ...(s.excludeLevels.level6ByTrack ?? {}),
          },
        };
        setExcludeLevels(merged);
      }

      if (s.enabledTracks && typeof s.enabledTracks === 'object') {
        setEnabledTracks((prev) => ({ ...prev, ...s.enabledTracks }));
      }

      if (s.sortMode === 'accuracy' || s.sortMode === 'conserve' || s.sortMode === 'weighted') {
        setSortMode(s.sortMode);
      }

      if (s.sortWeights && typeof s.sortWeights === 'object') {
        setSortWeights({
          accuracy: Number.isFinite(Number(s.sortWeights.accuracy)) ? Math.max(0, Number(s.sortWeights.accuracy)) : 1,
          conserve: Number.isFinite(Number(s.sortWeights.conserve)) ? Math.max(0, Number(s.sortWeights.conserve)) : 1,
          tracks: Number.isFinite(Number(s.sortWeights.tracks)) ? Math.max(0, Number(s.sortWeights.tracks)) : 1,
        });
      }

      if (s.gagConserveWeights && typeof s.gagConserveWeights === 'object') {
        const next: GagConserveWeights = { ...DEFAULT_GAG_CONSERVE_WEIGHTS };
        for (const [k, v] of Object.entries(s.gagConserveWeights)) {
          const n = Number(v);
          if (!Number.isFinite(n)) continue;
          next[k] = Math.max(0, Math.min(1, n));
        }
        setGagConserveWeights(next);
      }

      // Older exports predate the New ranking and rules, so they restore Classic.
      setComboRanking(s.comboRanking === 'value' ? 'value' : 'classic');
      setBattleRules(s.battleRules === 'updated' ? 'updated' : 'classic');
      if (s.valueGagWeights && typeof s.valueGagWeights === 'object') {
        setValueGagWeights(mergeWeights(DEFAULT_VALUE_GAG_WEIGHTS, s.valueGagWeights));
      }
      if (s.valueCosts && typeof s.valueCosts === 'object') {
        setValueCosts(normalizeValueCosts(s.valueCosts));
      }

      if (typeof s.hideOverkillAdditions === 'boolean') setHideOverkillAdditions(s.hideOverkillAdditions);
      setConserveLevel7Gags(s.conserveLevel7Gags === true);

      if (typeof (s as any).showKillHints === 'boolean') setShowKillHints((s as any).showKillHints);
      if (typeof (s as any).greyOutExcludedLevels === 'boolean') setGreyOutExcludedLevels((s as any).greyOutExcludedLevels);

      if (typeof (s as any).isTargetAlreadyLured === 'boolean') setIsTargetAlreadyLured((s as any).isTargetAlreadyLured);
      setPriorTrap(!s.isTargetAlreadyLured && priorTrapOptions.some(({ value }) => value === s.priorTrap) ? s.priorTrap ?? '' : '');
      // Older exports have neither, so they restore full damage and every Toon.
      setDefenseUpPct((DEFENSE_UP_LEVELS as readonly number[]).includes(Number(s.defenseUpPct)) ? Number(s.defenseUpPct) : 0);
      setToonsOnCog([1, 2, 3].includes(Number(s.toonsOnCog)) ? Number(s.toonsOnCog) : null);
      if ((s as any).targetHpOverride === null || Number.isFinite(Number((s as any).targetHpOverride))) {
        const v = (s as any).targetHpOverride;
        setTargetHpText(v == null ? '' : String(Math.max(0, Math.floor(Number(v)))));
      }

      if ((s as any).targetCurrentDamage === null || Number.isFinite(Number((s as any).targetCurrentDamage))) {
        const v = (s as any).targetCurrentDamage;
        setCurrentDmgText(v == null ? '' : String(Math.max(0, Math.floor(Number(v)))));
      }

      if (Number.isFinite(Number(s.maxGenerated))) {
        const safe = Math.max(50, Math.min(50000, Math.floor(Number(s.maxGenerated) || 0)));
        setMaxGenerated(safe);
      }

      if (s.targetLevel === null || Number.isFinite(Number(s.targetLevel))) {
        setTargetLevel(s.targetLevel === null ? null : Number(s.targetLevel));
      }

      if (Array.isArray(s.selectedGags)) {
        const next: GagInstance[] = [];
        for (const eg of s.selectedGags) {
          if (!eg || typeof eg !== 'object') continue;
          const base: GagInfo = {
            track: eg.track,
            level: Number(eg.level),
            name: eg.name,
            // image will be corrected from canonical lookup
            image: '',
            damage: 0,
            accuracy: 0,
          } as any;
          const canonical = findCanonicalGag(base);
          if (!canonical) continue;
          next.push({
            ...canonical,
            isOrganic: !!eg.isOrganic,
            id: getUniqueId(),
          });
        }
        setSelectedGags(next.slice(0, s.maxToons ?? 4));
      }

      // Ensure preview doesn't get stuck
      setPreviewGag(null);
      setPreviewLevel(null);

      return { ok: true, message: 'Applied full settings JSON.' };
    },
    [sortWeights, gagConserveWeights, valueGagWeights],
  );

  const applyAddedGags = useCallback(
    (added: GagInfo[]) => {
      if (calcSelectedGags.length + added.length > maxToons) return;
      if (organicEnabled && !canAddToRoster(added)) return;
      const base = calcSelectedGags.map((gag) =>
        gag.isPreview ? { ...gag, id: getUniqueId(), isPreview: false } : gag,
      );
      const additions: GagInstance[] = added.map((g) => ({ ...g, id: getUniqueId() }));
      setSelectedGags([...base, ...additions]);
      setTargetLevel(effectiveTargetLevel);
      setPreviewGag(null);
      setPreviewLevel(null);
      playClickSfx();
    },
    [calcSelectedGags, effectiveTargetLevel, maxToons, organicEnabled, canAddToRoster, playClickSfx],
  );

  const panelClassName =
    'w-full rounded-2xl border border-slate-800/80 bg-slate-900/55 p-3 shadow-[0_18px_40px_rgba(2,8,23,0.35)] backdrop-blur-sm';

  // Auto-apply top option after click

  const toggleTrack = (track: GagTrackName) => {
    setEnabledTracks((prev) => ({ ...prev, [track]: !prev[track] }));
  };

  const buildTrackRecord = (value: boolean) =>
    Object.fromEntries(
      GagTracks.map((track) => [track.name as GagTrackName, value]),
    ) as Record<GagTrackName, boolean>;

  const allowAllTracks = () => setEnabledTracks(buildTrackRecord(true));
  const disableAllTracks = () => setEnabledTracks(buildTrackRecord(false));

  const onlyTrack = (trackName: GagTrackName) => {
    setEnabledTracks(
      Object.fromEntries(
        GagTracks.map((track) => [track.name as GagTrackName, track.name === trackName]),
      ) as Record<GagTrackName, boolean>,
    );
  };

  // Preview a gag without adding it to the selected combo.
  const handlePaletteGagHover = useCallback(
    (gag?: GagInfo) => {
      if (!gag) {
        setPreviewGag(null);
        return;
      }
      // Mimic click behavior: if we're already at the toon limit, don't preview-add.
      if (selectedGags.length >= maxToons) {
        setPreviewGag(null);
        return;
      }
      setPreviewGag({ ...gag, id: '__preview__', isPreview: true });
    },
    [selectedGags.length, maxToons],
  );

  const handleCogLevelHover = useCallback((level: number | undefined) => {
    setPreviewLevel(level ?? null);
  }, []);

  const isPreviewSearch = previewLevel !== null || calcSelectedGags.some((gag) => gag.isPreview);

  // Keep fill suggestions up to date for the effective selection & level.
  const valueRanking = comboRanking === 'value';
  useEffect(() => {
    if (effectiveTargetLevel === null) return;
    const currentGags = calcSelectedGags.slice(0, maxToons);
    void computeFillToKillOptions({
      targetLevel: effectiveTargetLevel,
      currentGags,
      maxToons,
      ...(cogToonLimit < maxToons ? { maxAddedGags: Math.max(0, cogToonLimit - currentGags.length) } : {}),
      ...(defenseUpPct ? { damageReductionPct: defenseUpPct } : {}),
      isTargetAlreadyLured,
      existingTrap,
      targetHpOverride: effectiveTargetHpOverride,
      lureTrackMultiplier: lureTracksMultiplierEnabled ? lureTracksMultiplier : 1,
      excludeLevels,
      enabledTracks,
      sortMode: valueRanking ? 'value' : sortMode,
      sortWeights,
      gagConserveWeights: valueRanking ? valueGagWeights : gagConserveWeights,
      valueCosts,
      rules: battleRules,
      preferAccuracy,
      hideOverkillAdditions,
      conserveLevel7Gags,
      toonRestrictions: activeToonRestrictions,
      organicTracks: organicRoster,
      isPreview: isPreviewSearch,
      maxResults: maxDisplayed,
      maxGenerated,
    });
  }, [
    effectiveTargetLevel,
    calcSelectedGags,
    lureTracksMultiplierEnabled,
    lureTracksMultiplier,
    maxToons,
    excludeLevels,
    enabledTracks,
    sortMode,
    sortWeights,
    gagConserveWeights,
    valueRanking,
    valueGagWeights,
    valueCosts,
    battleRules,
    preferAccuracy,
    hideOverkillAdditions,
    conserveLevel7Gags,
    activeToonRestrictions,
    organicRoster,
    isPreviewSearch,
    maxGenerated,
    maxDisplayed,
    isTargetAlreadyLured,
    existingTrap,
    effectiveTargetHpOverride,
    cogToonLimit,
    defenseUpPct,
    computeFillToKillOptions,
  ]);


  const handleSortModeChange = useCallback((nextMode: SortMode) => {
    setSortMode(nextMode);
  }, []);

  const handleSortWeightsChange = useCallback((nextWeights: SortWeights) => {
    setSortWeights(nextWeights);
  }, []);

  const handleHideOverkillChange = useCallback((nextHideOverkill: boolean) => {
    setHideOverkillAdditions(nextHideOverkill);
  }, []);


  const handleMaxGeneratedChange = useCallback((nextMaxGenerated: number) => {
    const safe = Math.max(50, Math.min(50000, Math.floor(nextMaxGenerated || 0)));
    setMaxGenerated(safe);
  }, []);

  const handleMaxDisplayedChange = useCallback((nextMaxDisplayed: number) => {
    const safe = Math.max(5, Math.min(100, Math.floor(nextMaxDisplayed || 20)));
    setMaxDisplayed(safe);
  }, []);

  // NOTE: Settings JSON export/import and Reset to Defaults are implemented earlier in this file.

  const tracksToRender = useMemo(() => {
    return GagTracks.filter((t) => {
      const name = t.name as GagTrackName;
      return !(HIDE_TOONUP && name === 'Toonup');
    });
  }, []);

  // Highlight "next gags" that appear in the ranked kill-combo list.
  // We compute a smooth 0..1 strength value per gag:
  //  - 1.0 = appears in the best (highest-ranked) combos
  //  - 0.0 = only appears in the worst combos
  // This allows highlighting *many* candidates with a gradient, not just the top 3.
  // Orange highlight hints: based on current selection (including hover preview),
  // highlight any gag that would *improve* the one-turn KO chance if you add one copy of it next.
  // Brightness is relative among all highlighted gags (worst = muted orange, best = bright orange).
  // Orange highlight hints: based on current selection (including hover preview),
  // highlight any gag that would make your *all-hit* damage reach (or exceed) the selected Cog's HP.
  // Brightness reflects the one-turn KO chance for (current selection + that gag).
  const paletteHighlightStrengths = useMemo(() => {
    if (!showKillHints) return {} as Partial<Record<string, number>>;
    if (effectiveTargetLevel === null) return {} as Partial<Record<string, number>>;
    if (calcSelectedGags.length >= cogToonLimit) return {} as Partial<Record<string, number>>;

    const hp = effectiveTargetHpOverride ?? calculateCogHealth(effectiveTargetLevel);

    const baseAllHitDamage = calculateTotalDamage(calcSelectedGags, cogStatus, battleRules).totalDamage;
    const alreadyKills = baseAllHitDamage >= hp;

    const keyOf = (g: Pick<GagInfo, 'track' | 'level' | 'name'>) => `${g.track}:${g.level}:${g.name}`;

    const scored: Array<{ key: string; p: number }> = [];
    const variants = organicEnabled ? [false, true] : [false];

    for (const t of GagTracks) {
      if (t.name === 'Toonup') continue;
      if (!enabledTracks[t.name as GagTrackName]) continue;

      for (const gag of t.gags) {
        for (const isOrganic of variants) {
          const candidate = { ...gag, isOrganic };
          if (organicEnabled && !canAddToRoster([candidate])) continue;
          const next = [...calcSelectedGags, candidate];

          const dmg = calculateTotalDamage(next, cogStatus, battleRules).totalDamage;
          if (!alreadyKills && dmg < hp) continue;

          const p = calculateComboAccuracy(next, effectiveTargetLevel, comboTarget);
          scored.push({ key: `${keyOf(gag)}${isOrganic ? ':organic' : ''}`, p });
        }
      }
    }

    if (scored.length === 0) return {} as Partial<Record<string, number>>;

    const ps = scored.map((s) => s.p);
    const minP = Math.min(...ps);
    const maxP = Math.max(...ps);

    const out: Partial<Record<string, number>> = {};
    for (const s of scored) {
      const t = maxP === minP ? 1 : (s.p - minP) / (maxP - minP);
      out[s.key] = Math.max(0, Math.min(1, t));
    }
    return out;
  }, [showKillHints, effectiveTargetLevel, calcSelectedGags, cogToonLimit, enabledTracks, cogStatus, comboTarget, effectiveTargetHpOverride, organicEnabled, canAddToRoster, battleRules]);




  return (
    <SfxContext.Provider
      value={{
        playClickSfx,
        playHoverSfx,
      }}
    >
      <div className="flex min-h-screen w-full justify-center overflow-visible bg-[#020618] text-white">
        <div className="app-shell-scale flex min-h-screen w-full flex-col">
          <Header
            soundEnabled={soundEnabled}
            setSoundEnabled={setSoundEnabled}
            onOpenSettings={() => setSettingsModalOpen(true)}
          />

          <main className="mx-auto flex w-full max-w-[96rem] flex-1 flex-col gap-4 px-4 pt-6 pb-12 sm:px-6 lg:pb-16">
            <div className="flex flex-col items-center gap-2">
              <div className="flex w-full flex-col items-center justify-center gap-3">
                <div className="flex w-full flex-col items-center gap-2">
                <CogDamageTable
                  selectedGags={displaySelectedGags}
                  hoveredGag={undefined}
                  onLevelClick={handleCogLevelClick}
                  onLevelHover={handleCogLevelHover}
                  activeLevel={effectiveTargetLevel}
                  isTargetAlreadyLured={isTargetAlreadyLured}
                  existingTrap={existingTrap}
                  damageReductionPct={defenseUpPct}
                  battleRules={battleRules}
                />

                {/* Controls under graph */}
                <TeamSettingsPanel
                  targetControls={
                      <div className="flex flex-wrap items-center gap-3 [&>button:first-child]:hidden">
                        <button
                          type="button"
                          title="Toggle: treat the target as already lured at the start of the round (no need to use Lure/Trap this turn)."
                          onClick={() => setIsTargetAlreadyLured((v) => !v)}
                          className={[
                            'rounded-md border px-3 py-1 text-sm font-bold',
                            isTargetAlreadyLured
                              ? 'border-orange-400 bg-orange-500/20 text-orange-100'
                              : 'border-slate-700 bg-slate-800/40 text-slate-200 hover:bg-slate-800/70',
                          ].join(' ')}
                        >
                          🧲 {isTargetAlreadyLured ? 'Already lured' : 'Not lured'}
                        </button>

                        {/* Moved: exclude-Lure toggle relocated to the combos menu */}

                        <label className="flex items-center gap-2 text-xs text-slate-200">
                          <span className="font-bold text-slate-200">Remaining HP</span>
                          <input
                            className="w-24 rounded-md border border-blue-800 bg-blue-950 px-2 py-1 text-xs text-slate-100"
                            placeholder="(full)"
                            inputMode="numeric"
                            value={targetHpText}
                            onChange={(e) => {
                              const v = e.target.value;
                              // Allow empty, or digits only
                              if (v === '' || /^\d+$/.test(v)) setTargetHpText(v);
                            }}
                            title="If set, KO% / kill combos will be computed against this remaining HP instead of the cog's full HP for the selected level."
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-200">
                          <span className="font-bold text-slate-200">Current DMG</span>
                          <input
                            className="w-24 rounded-md border border-blue-800 bg-blue-950 px-2 py-1 text-xs text-slate-100"
                            placeholder="0"
                            inputMode="numeric"
                            value={currentDmgText}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === '' || /^\d+$/.test(v)) setCurrentDmgText(v);
                            }}
                            title="If Remaining HP is blank, this damage is subtracted from the selected cog level's full HP to compute remaining HP for KO% / kill combos."
                          />
                        </label>
                        <button
                          type="button"
                          className="rounded-md border border-slate-700 bg-slate-800/40 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800/70"
                          title="Clear Remaining HP, Current DMG, and target status"
                          onClick={() => {
                            setTargetHpText('');
                            setCurrentDmgText('');
                            setIsTargetAlreadyLured(false);
                            setPriorTrap('');
                            setDefenseUpPct(0);
                          }}
                        >
                          Clear
                        </button>
                      </div>
                  }
                >
                  <div className="mt-3 flex max-w-[55rem] flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-100">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showKillHints}
                        onChange={(e) => setShowKillHints(e.target.checked)}
                      />
                      Highlight helpful gags (orange)
                      <InfoTip text="Orange marks a gag that reaches the Cog’s HP with your current selection. An orange outline on a leaf marks the organic version. Brighter orange means a higher one-turn KO chance." />
                    </label>

                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={greyOutExcludedLevels}
                        onChange={(e) => setGreyOutExcludedLevels(e.target.checked)}
                      />
                      Grey out excluded levels
                      <InfoTip text="Purely visual: when enabled, gags that are excluded by the level filters above appear muted, but they remain clickable and can still be previewed/selected." />
                    </label>
                  </div>

                  <div className="mt-2 max-w-[55rem] text-xs text-slate-300/80">
                    Tip: click any Cog level to auto-fill your remaining toon slots and show alternate kill lines.
                  </div>
                </TeamSettingsPanel>
              </div>
            </div>
          </div>

          <div className="grid w-full grid-cols-[minmax(0,1fr)] items-start gap-4 min-[900px]:grid-cols-[55rem_minmax(0,1fr)]">
            <div className="relative z-10 min-w-0 space-y-3">
              <div className={panelClassName}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/25 bg-cyan-400/8 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-200/80">
                      Target State
                    </div>
                    <div className="text-sm text-slate-200">
                      Set the Cog&apos;s status at the start of the turn.
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Treat the target as already lured at the start of the round. This changes combo damage, accuracy, and whether Lure or Trap are needed."
                    onClick={() => setIsTargetAlreadyLured((v) => !v)}
                    className={[
                      'shrink-0 rounded-lg border px-3 py-2 text-sm font-bold transition-colors',
                      isTargetAlreadyLured
                        ? 'border-amber-300 bg-amber-500/18 text-amber-50 hover:bg-amber-500/26'
                        : 'border-rose-300/55 bg-rose-500/14 text-rose-50 hover:bg-rose-500/22',
                    ].join(' ')}
                  >
                    {isTargetAlreadyLured ? '🧲 Already lured' : '🧲 Not lured'}
                  </button>
                  <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-200">
                    Trap from prior turn
                    <select
                      className="max-w-full rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-slate-100 disabled:opacity-50"
                      value={priorTrap}
                      disabled={isTargetAlreadyLured}
                      onChange={(event) => setPriorTrap(event.target.value)}
                    >
                      <option value="">None</option>
                      {priorTrapOptions.map(({ value, label }) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label
                    className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-200"
                    title="The Boiler's Market Research gives Cogs Defense Up: 10%, 15%, 20% or 25% less damage at 1 to 4 stars, for 3 or 4 rounds. Kill lines then need that much more damage. The game doesn't publish its rounding, so totals round down."
                  >
                    Defense Up
                    <select
                      aria-label="Defense Up"
                      className={[
                        'max-w-full rounded-md border px-2 py-1.5 text-slate-100',
                        defenseUpPct ? 'border-amber-300 bg-amber-500/18' : 'border-slate-600 bg-slate-900',
                      ].join(' ')}
                      value={defenseUpPct}
                      onChange={(event) => setDefenseUpPct(Number(event.target.value))}
                    >
                      <option value={0}>None</option>
                      {DEFENSE_UP_LEVELS.map((pct, index) => (
                        <option key={pct} value={pct}>
                          {pct}% less damage ({index + 1}★ Boiler)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <CalculationDisplay
                  selectedGags={displaySelectedGags}
                  isTargetAlreadyLured={isTargetAlreadyLured}
                  activeTrap={activeTrap}
                  onAlreadyLuredChange={setIsTargetAlreadyLured}
                  onSelectionChanged={handleSelectionChanged}
                  totalDamage={totalDamage}
                />
                <div className="mt-3 space-y-1 text-sm text-slate-200">
                  <div>
                    <span className="font-bold text-white">Total Damage:</span>{' '}
                    <InfoTip text={damageExplanation} />
                    <span className="font-cog" title={damageExplanation}>- {totalDamage}</span>
                  </div>
                  <div className="opacity-90" title={damageExplanation}>
                    Base <span className="font-cog">- {baseDamage}</span> | Group{' '}
                    <span className="font-cog">- {groupBonus}</span> | Lure{' '}
                    <span className="font-cog">- {lureBonus}</span>
                    {defenseUpDamage > 0 && (
                      <>
                        {' '}| <span className="text-amber-200">Defense Up blocks</span>{' '}
                        <span className="font-cog text-amber-200">{defenseUpDamage}</span>
                      </>
                    )}
                  </div>
                  <div className="h-10 text-xs leading-5 text-amber-200 sm:h-5">
                    {trapsCancel && 'Two Traps on one Cog cancel each other, so neither deals damage.'}
                    {pendingTrap && (
                      <>
                        {pendingTrap.isOrganic ? 'Organic ' : ''}{pendingTrap.name} deals{' '}
                        <span className="font-bold">{getGagDmg(pendingTrap)} damage</span> when Lure triggers it.
                      </>
                    )}
                  </div>
                  <div>
                    <span className="font-bold text-white">Max Cog Level:</span>{' '}
                    <InfoTip text={maxCogExplanation} />
                    <span className="font-cog" title={maxCogExplanation}>- {maxCogLevel}</span>
                  </div>
                  <div className="flex h-6 items-center gap-1">
                    <span className="font-bold text-white">Accuracy to kill:</span>{' '}
                    {calcSelectedGags.length ? (
                      <AccuracyPopover
                        accuracy={selectionAccuracy}
                        explanation={accuracyExplanation}
                        className="font-cog"
                      />
                    ) : (
                      <span className="font-cog">N/A</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Gag tracks list with inline allow toggles */}
              <div className={panelClassName}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-lg font-semibold text-white">Gag Tracks</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={allowAllTracks}
                      className="rounded-md border border-blue-800 bg-blue-950 px-2 py-1 text-xs font-bold text-blue-100 hover:bg-blue-900"
                    >
                      Allow all
                    </button>
                    <button
                      type="button"
                      onClick={disableAllTracks}
                      className="rounded-md border border-blue-800 bg-blue-950 px-2 py-1 text-xs font-bold text-blue-100 hover:bg-blue-900"
                    >
                      Disable all
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto px-1 pt-[13px] pb-2">
                  <div className="isolate flex w-max min-w-full flex-col gap-4">
                    {tracksToRender.map((track, idx) => (
                      <div
                        key={track.name}
                        className="relative transition-[z-index] hover:z-40 focus-within:z-40"
                        style={{ zIndex: idx + 1 }}
                      >
                        <GagTrack
                          track={track}
                          onGagSelect={handleGagSelect}
                          onGagHover={handlePaletteGagHover}
                          disabled={selectedGags.length >= maxToons}
                          excludeLevels={excludeLevels}
                          greyOutExcludedLevels={greyOutExcludedLevels}
                          highlightStrengths={paletteHighlightStrengths}
                          isTrackEnabled={enabledTracks[track.name as GagTrackName] !== false}
                          onToggleTrack={() => toggleTrack(track.name as GagTrackName)}
                          onOnlyTrack={() => onlyTrack(track.name as GagTrackName)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Use the gag column's height on desktop so the results can scroll independently. */}
            <div className="relative z-20 min-w-0 max-[900px]:h-[clamp(30rem,75vh,46rem)] min-[900px]:self-stretch min-[900px]:[contain:size]">
              {effectiveTargetLevel !== null ? (
                <KillOptionsTable
                  targetLevel={effectiveTargetLevel}
                  isTargetAlreadyLured={isTargetAlreadyLured}
                  existingTrap={existingTrap}
                  damageReductionPct={defenseUpPct}
                  targetHpOverride={effectiveTargetHpOverride}
                  maxToons={maxToons}
                  toonsOnCog={cogToonLimit}
                  onToonsOnCogChange={(toons) => setToonsOnCog(toons >= maxToons ? null : toons)}
                  currentGags={calcSelectedGags}
                  options={isFillLoading ? [] : fillOptions}
                  isLoading={isFillLoading}
                  hasSearchError={isFillFailed}
                  sortMode={sortMode}
                  onSortModeChange={handleSortModeChange}
                  comboRanking={comboRanking}
                  onComboRankingChange={setComboRanking}
                  battleRules={battleRules}
                  onBattleRulesChange={setBattleRules}
                  sortWeights={sortWeights}
                  onSortWeightsChange={handleSortWeightsChange}
                  gagConserveWeights={gagConserveWeights}
                  onGagConserveWeightsChange={setGagConserveWeights}
                  valueGagWeights={valueGagWeights}
                  onValueGagWeightsChange={setValueGagWeights}
                  valueCosts={valueCosts}
                  onValueCostsChange={setValueCosts}
                  hideOverkillAdditions={hideOverkillAdditions}
                  onHideOverkillChange={handleHideOverkillChange}
                  conserveLevel7Gags={conserveLevel7Gags}
                  onConserveLevel7GagsChange={setConserveLevel7Gags}
                  showScores={showScores}
                  onShowScoresChange={setShowScores}
                  maxGenerated={maxGenerated}
                  onMaxGeneratedChange={handleMaxGeneratedChange}
                  maxDisplayed={maxDisplayed}
                  onMaxDisplayedChange={handleMaxDisplayedChange}
                  onApply={applyAddedGags}
                  lureTracksMultiplierEnabled={lureTracksMultiplierEnabled}
                  lureTracksMultiplier={lureTracksMultiplier}
                  onToggleLureTracksMultiplierEnabled={setLureTracksMultiplierEnabled}
                  onSetLureTracksMultiplier={setLureTracksMultiplier}
                />
              ) : (
                <div className={`${panelClassName} h-full text-slate-200`}>
                  <div className="text-lg font-semibold text-white">Kill combos</div>
                  <div className="mt-2 text-sm text-slate-300/80">
                    Hover (preview) or click (commit) a Cog level to see one-turn kill options.
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>

          <Footer />
        </div>
      </div>

      {settingsModalOpen && (
        <SettingsJsonModal
          onClose={() => setSettingsModalOpen(false)}
          getFullJson={getFullSettingsJson}
          getWeightsJson={getWeightsJson}
          onApplyJson={applySettingsJson}
          onResetDefaults={resetDefaults}
        />
      )}
    </SfxContext.Provider>
  );
}
