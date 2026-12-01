import { useCallback, useEffect, useRef, useState } from 'react';

import { GAGS } from '../data/gagsInfo';
import type { ExcludeLevels } from '../settings/calculatorSettings';
import type { GagInfo, GagTrack as GagTrackName } from '../types';
import type { FillToKillOption, FillToKillRequest, ToonRestriction, RankingMode, SortWeights, GagConserveWeights } from '../utils/fillToKillOptionsWorker';
import type { BattleRules } from '../utils/calculatorUtils';
import type { OrganicTrack } from '../utils/toonTracks';
import type { ValueRankingCosts } from '../utils/valueRanking';

// Keep searches available when an open tab outlives its deployment.
import FillToKillWorker from '../utils/fillToKillOptionsWorker?worker&inline';

export { defaultEnabledTracks, type ExcludeLevels } from '../settings/calculatorSettings';

type ComputeArgs = {
  targetLevel: number;
  isTargetAlreadyLured?: boolean;
  existingTrap?: GagInfo;
  targetHpOverride?: number | null;
  currentGags: GagInfo[];
  maxToons: 1 | 2 | 3 | 4;
  /** Most gags a line may add when only some Toons work on this Cog. */
  maxAddedGags?: number;
  /** Defense Up (Market Research): percent less damage the Cog takes. */
  damageReductionPct?: number;
  excludeLevels: ExcludeLevels;
  enabledTracks: Record<GagTrackName, boolean>;
  // 'value' runs the New ranking; gagConserveWeights is then its own weight table.
  sortMode: RankingMode;
  sortWeights: SortWeights;
  gagConserveWeights: GagConserveWeights;
  valueCosts?: ValueRankingCosts;
  rules?: BattleRules;
  lureTrackMultiplier?: number;
  preferAccuracy: boolean; // back-compat (ignored when sortMode='weighted')
  hideOverkillAdditions: boolean;
  conserveLevel7Gags: boolean;
  toonRestrictions?: ToonRestriction[];
  organicTracks?: OrganicTrack[];
  maxResults?: number;
  maxGenerated?: number;
  isPreview?: boolean;
};

type WorkerResponse = {
  options: FillToKillOption[];
  requestId: number;
};

const PREVIEW_SETTLE_MS = 60;
const CACHE_SIZE = 24;
const AVAILABLE_GAGS: GagInfo[] = Object.values(GAGS);

export function useFillToKillOptions() {
  const workerRef = useRef<Worker | null>(null);
  const previewTimer = useRef<number | null>(null);
  const inFlight = useRef<{ id: number; key: string } | null>(null);
  const nextRequestId = useRef(0);
  const cache = useRef(new Map<string, FillToKillOption[]>());

  const [fillToKillLoading, setFillToKillLoading] = useState(false);
  const [fillToKillOptions, setFillToKillOptions] = useState<FillToKillOption[]>([]);
  const [fillToKillFailed, setFillToKillFailed] = useState(false);

  const cancelSearch = useCallback(() => {
    if (previewTimer.current !== null) {
      window.clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }

    if (inFlight.current) {
      // The solver is synchronous inside the worker. Termination stops obsolete work.
      workerRef.current?.terminate();
      workerRef.current = null;
      inFlight.current = null;
    }
  }, []);

  useEffect(() => () => {
    cancelSearch();
    workerRef.current?.terminate();
    workerRef.current = null;
  }, [cancelSearch]);

  const failSearch = useCallback(() => {
    cancelSearch();
    setFillToKillOptions([]);
    setFillToKillLoading(false);
    setFillToKillFailed(true);
  }, [cancelSearch]);

  const getWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const worker = new FillToKillWorker();
    workerRef.current = worker;

    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const request = inFlight.current;
      if (workerRef.current !== worker || !request || data.requestId !== request.id) return;
      inFlight.current = null;
      const options = data.options ?? [];
      const entries = cache.current;
      entries.set(request.key, options);
      if (entries.size > CACHE_SIZE) {
        const oldest = entries.keys().next();
        if (!oldest.done) entries.delete(oldest.value);
      }
      setFillToKillOptions(options);
      setFillToKillLoading(false);
    };

    const onError = () => {
      if (workerRef.current !== worker) return;
      failSearch();
    };
    worker.onerror = onError;
    worker.onmessageerror = onError;
    return worker;
  }, [failSearch]);

  const computeFillToKillOptions = useCallback(
    ({
      targetLevel,
      isTargetAlreadyLured,
      existingTrap,
      targetHpOverride,
      lureTrackMultiplier,
      currentGags,
      maxToons,
      maxAddedGags,
      damageReductionPct,
      excludeLevels,
      enabledTracks,
      sortMode,
      sortWeights,
      gagConserveWeights,
      valueCosts,
      rules,
      preferAccuracy,
      hideOverkillAdditions,
      conserveLevel7Gags,
      toonRestrictions,
      organicTracks,
      maxResults = 30,
      maxGenerated = 2000,
      isPreview = false,
    }: ComputeArgs) => {
      cancelSearch();
      setFillToKillFailed(false);
      const request: Omit<FillToKillRequest, 'requestId' | 'availableGags'> = {
        targetLevel,
        isTargetAlreadyLured,
        existingTrap,
        targetHpOverride,
        excludeLevels,
        currentGags,
        maxToons,
        ...(maxAddedGags !== undefined ? { maxAddedGags } : {}),
        ...(damageReductionPct ? { damageReductionPct } : {}),
        maxResults,
        maxGenerated,
        preferAccuracy,
        sortMode,
        sortWeights,
        gagConserveWeights,
        ...(sortMode === 'value' ? { valueCosts } : {}),
        rules,
        toonRestrictions,
        organicTracks,
        conserveLevel7Gags,
        toggles: {
          excludeLow: excludeLevels.low1to3,
          excludeLevel7: excludeLevels.level7,
          excludeLevel6ByTrack: excludeLevels.level6ByTrack,
          hideOverkillAdditions,
          maxGenerated,
          enabledTracks,
          toonRestrictions,
          sortMode,
          sortWeights,
          gagConserveWeights,
          lureTrackMultiplier,
          isTargetAlreadyLured,
          targetHpOverride,
        },
      };

      // A hover ghost and the same committed gag have identical solver inputs.
      const key = JSON.stringify({
        ...request,
        currentGags: currentGags.map(({ track, level, name, isOrganic, accuracy, affectsNum, dmgType, maxDmg, organicBonus }) =>
          [track, level, name, Boolean(isOrganic), accuracy, affectsNum, dmgType, maxDmg, organicBonus],
        ),
      });
      const previous = cache.current.get(key);
      if (previous) {
        cache.current.delete(key);
        cache.current.set(key, previous);
        setFillToKillOptions(previous);
        setFillToKillLoading(false);
        return;
      }

      setFillToKillLoading(true);
      const start = () => {
        previewTimer.current = null;
        try {
          const worker = getWorker();
          const id = ++nextRequestId.current;
          inFlight.current = { id, key };
          worker.postMessage({ ...request, availableGags: AVAILABLE_GAGS, requestId: id });
        } catch {
          failSearch();
        }
      };

      if (isPreview) {
        previewTimer.current = window.setTimeout(start, PREVIEW_SETTLE_MS);
      } else {
        start();
      }
    },
    [cancelSearch, failSearch, getWorker],
  );

  return {
    fillToKillOptions,
    fillToKillLoading,
    fillToKillFailed,
    computeFillToKillOptions,
  };
}
