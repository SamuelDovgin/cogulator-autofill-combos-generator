import { useEffect, useMemo, useRef, useState } from 'react';

import type { ComboRanking } from '../settings/calculatorSettings';
import type { GagInfo, GagInstance } from '../types';
import {
  type BattleRules,
  calculateCogHealth,
  calculateComboAccuracy,
  calculateTotalDamage,
  explainComboAccuracy,
} from '../utils/calculatorUtils';
import { DEFAULT_GAG_CONSERVE_WEIGHTS, DEFAULT_VALUE_GAG_WEIGHTS } from '../utils/defaultSettings';
import type { ValueRankingCosts } from '../utils/valueRanking';
import { Buttoon } from './Buttoon';
import type {
  FillToKillOption,
  GagConserveWeights,
  SortMode,
  SortWeights,
} from '../utils/fillToKillOptionsWorker';
import GagConserveWeightsModal from './GagConserveWeightsModal';
import KillComboSettingsModal from './KillComboSettingsModal';
import ComboPreview from './ComboPreview';
import AccuracyPopover from './AccuracyPopover';

const formatAccuracy = (value: number) =>
  Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '0.0%';

function buildComboItems(gags: GagInfo[]) {
  const counts: Record<string, { gag: GagInfo; count: number }> = {};

  for (const g of gags) {
    const key = `${g.track}:${g.level}:${g.name}:${!!g.isOrganic}`;
    counts[key] = counts[key] ?? { gag: g, count: 0 };
    counts[key].count += 1;
  }

  return Object.values(counts)
    .sort(
      (a, b) =>
        a.gag.track.localeCompare(b.gag.track) ||
        a.gag.level - b.gag.level ||
        a.gag.name.localeCompare(b.gag.name),
    )
    .map(({ gag, count }) => ({ gag, count }));
}

interface Props {
  targetLevel: number;
  isTargetAlreadyLured: boolean;
  existingTrap?: GagInfo;
  /** Defense Up (Market Research): percent less damage the Cog takes. */
  damageReductionPct?: number;
  targetHpOverride?: number | null;
  /** Toons on the team, and how many of them the lines may use on this Cog. */
  maxToons?: number;
  toonsOnCog?: number;
  onToonsOnCogChange?: (toons: number) => void;
  currentGags: GagInstance[];
  options?: FillToKillOption[];
  isLoading: boolean;
  hasSearchError: boolean;
  sortMode: SortMode;
  onSortModeChange: (mode: SortMode) => void;
  comboRanking: ComboRanking;
  onComboRankingChange: (next: ComboRanking) => void;
  battleRules: BattleRules;
  onBattleRulesChange: (next: BattleRules) => void;
  sortWeights: SortWeights;
  onSortWeightsChange: (next: SortWeights) => void;
  gagConserveWeights: GagConserveWeights;
  onGagConserveWeightsChange: (next: GagConserveWeights) => void;
  valueGagWeights: GagConserveWeights;
  onValueGagWeightsChange: (next: GagConserveWeights) => void;
  valueCosts: ValueRankingCosts;
  onValueCostsChange: (next: ValueRankingCosts) => void;
  hideOverkillAdditions: boolean;
  onHideOverkillChange: (hide: boolean) => void;
  conserveLevel7Gags: boolean;
  onConserveLevel7GagsChange: (conserve: boolean) => void;
  showScores: boolean;
  onShowScoresChange: (show: boolean) => void;
  maxGenerated: number;
  onMaxGeneratedChange: (next: number) => void;
  maxDisplayed: number;
  onMaxDisplayedChange: (next: number) => void;
  onApply: (added: GagInfo[]) => void;
  lureTracksMultiplierEnabled?: boolean;
  lureTracksMultiplier?: number;
  onToggleLureTracksMultiplierEnabled?: (next: boolean) => void;
  onSetLureTracksMultiplier?: (next: number) => void;
}

export function KillOptionsTable({
  targetLevel,
  isTargetAlreadyLured,
  existingTrap,
  damageReductionPct = 0,
  targetHpOverride,
  maxToons = 4,
  toonsOnCog = maxToons,
  onToonsOnCogChange,
  currentGags,
  options = [],
  isLoading,
  hasSearchError,
  sortMode,
  onSortModeChange,
  comboRanking,
  onComboRankingChange,
  battleRules,
  onBattleRulesChange,
  sortWeights,
  onSortWeightsChange,
  gagConserveWeights,
  onGagConserveWeightsChange,
  valueGagWeights,
  onValueGagWeightsChange,
  valueCosts,
  onValueCostsChange,
  hideOverkillAdditions,
  onHideOverkillChange,
  conserveLevel7Gags,
  onConserveLevel7GagsChange,
  showScores,
  onShowScoresChange,
  maxGenerated,
  onMaxGeneratedChange,
  maxDisplayed,
  onMaxDisplayedChange,
  onApply,
  lureTracksMultiplierEnabled = false,
  lureTracksMultiplier = 1,
  onToggleLureTracksMultiplierEnabled,
  onSetLureTracksMultiplier,
}: Props) {
  const [showGagWeights, setShowGagWeights] = useState(false);
  const [showValueWeights, setShowValueWeights] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const valueRanking = comboRanking === 'value';
  const showScoreColumn = showScores && (valueRanking || sortMode === 'weighted');

  const hp = useMemo(
    () => targetHpOverride ?? calculateCogHealth(targetLevel),
    [targetLevel, targetHpOverride],
  );

  const currentTotal = useMemo(
    () =>
      calculateTotalDamage(
        currentGags,
        { lured: isTargetAlreadyLured, trapGag: existingTrap, ...(damageReductionPct ? { damageReductionPct } : {}) },
        battleRules,
      ).totalDamage,
    [currentGags, isTargetAlreadyLured, existingTrap, damageReductionPct, battleRules],
  );

  const target = useMemo(
    () => ({
      initialLured: isTargetAlreadyLured,
      existingTrap,
      targetHpOverride,
      rules: battleRules,
      ...(damageReductionPct ? { damageReductionPct } : {}),
    }),
    [isTargetAlreadyLured, existingTrap, targetHpOverride, battleRules, damageReductionPct],
  );

  const currentAccuracy = useMemo(
    () => calculateComboAccuracy(currentGags, targetLevel, target),
    [currentGags, targetLevel, target],
  );

  const rowTooltips = useMemo(() => {
    const combinedGagsByOption = options.map((opt) => [...currentGags, ...opt.addedGags]);

    const weights = sortWeights ?? { accuracy: 1, levels: 1, tracks: 1 };
    const wAcc = weights.accuracy ?? 0;
    const wLevels = weights.conserve ?? 0;
    const wTracks = weights.tracks ?? 0;

    return combinedGagsByOption.map((allGags, idx) => {
      const accTip = explainComboAccuracy(allGags, targetLevel, target);

      const v = options[idx].valueScore;
      if (v) {
        return [
          accTip,
          '',
          'New ranking score details:',
          '  Score = 100 x KO - gag cost - Toon cost + damage credit',
          `  KO = ${v.ko.toFixed(1)}`,
          `  Gag cost = ${v.gagCost.toFixed(1)}  (${valueCosts.gagScale} x level x weight, summed over added gags)`,
          `  Toon cost = ${v.toonCost.toFixed(1)}  (${valueCosts.perToon} per Toon)`,
          `  Damage credit = ${(v.damageCredit ?? 0).toFixed(1)}  (${valueCosts.damageCredit ?? 0} x 100 x share of HP dealt on turns without the KO)`,
          `  Score = ${v.total.toFixed(1)}`,
          `  Expected damage this turn = ${v.expectedDamage.toFixed(1)} of ${hp} HP`,
        ].join('\n');
      }

      const s = options[idx].weightedScore;
      if (!s) return accTip;

      const scoreTip =
        sortMode === 'weighted'
          ? [
              'Weighted score details:',
              '  Score = wAcc*Acc + wLevels*Conserve + wTracks*Tracks',
              `  wAcc=${wAcc}, wLevels=${wLevels}, wTracks=${wTracks}`,
              `  Acc (0..1) = ${s.accuracy.toFixed(4)}`,
              `  Conserve (0..1) = ${s.conserve.toFixed(4)}  (higher = uses lower-value gags)`,
              '    levelMetric = maxEff*10 + avgEff',
              `    maxEff=${s.maxEff.toFixed(2)}, avgEff=${s.avgEff.toFixed(2)}, levelMetric=${s.levelMetric.toFixed(2)}`,
              `  Tracks (0..1) = ${s.tracks.toFixed(4)}  (fewer unique tracks is better)`,
              `    trackCount=${s.trackCount}`,
              `  WeightedScore = ${s.total.toFixed(4)}`,
            ].join('\n')
          : '';

      return scoreTip ? `${accTip}\n\n${scoreTip}` : accTip;
    });
  }, [
    options,
    currentGags,
    targetLevel,
    sortMode,
    sortWeights,
    target,
    valueCosts,
    hp,
  ]);

  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      if (listRef.current) listRef.current.scrollTop = 0;
    } catch {
      // ignore
    }
  }, [options]);

  return (
    <div className="flex h-full w-full flex-col rounded-2xl border-2 border-blue-900/60 bg-slate-900/70 p-3 md:p-4">
      <div className="mb-3 space-y-3">
        <div className="flex flex-col gap-2">
          <div className="font-minnie text-lg text-white md:text-xl">
            Kill combos for <span className="text-yellow-300">Level {targetLevel}</span>{' '}
            <span className="opacity-70">(HP: {hp})</span>
            {damageReductionPct > 0 && ' '}
            {damageReductionPct > 0 && (
              <span className="ml-1 align-middle font-sans text-xs font-bold text-amber-200">
                Defense Up {damageReductionPct}%
              </span>
            )}
          </div>
          <div className="space-y-1 text-xs text-slate-300 md:text-sm">
            <div>
              Current damage: <span className="font-bold text-red-300">- {currentTotal}</span>
            </div>
            <div>
              Accuracy to kill:{' '}
              <span className="font-bold text-yellow-300">
                {currentGags.length ? formatAccuracy(currentAccuracy) : 'N/A'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] uppercase tracking-wide text-slate-400">Ranking:</span>
              <div className="flex overflow-hidden rounded-md border border-blue-800">
                {(['classic', 'value'] as const).map((ranking) => (
                  <button
                    key={ranking}
                    type="button"
                    aria-pressed={comboRanking === ranking}
                    title={
                      ranking === 'classic'
                        ? 'Your original sort modes and weights, unchanged.'
                        : 'Scores each line in KO points: KO chance minus the gags and Toons it spends, plus credit for damage when the KO fails.'
                    }
                    onClick={() => onComboRankingChange(ranking)}
                    className={[
                      'px-2 py-1 text-[11px] font-bold',
                      comboRanking === ranking
                        ? 'bg-emerald-500 text-white'
                        : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                    ].join(' ')}
                  >
                    {ranking === 'classic' ? 'Classic' : 'New'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] uppercase tracking-wide text-slate-400">Rules:</span>
              <div className="flex overflow-hidden rounded-md border border-blue-800">
                {(['classic', 'updated'] as const).map((rules) => (
                  <button
                    key={rules}
                    type="button"
                    aria-pressed={battleRules === rules}
                    title={
                      rules === 'classic'
                        ? 'The original accuracy math: a hard 95% cap, -60 defense for Lv. 13-19, Lure bonus by level gap, and the first of two Traps counts.'
                        : 'The current game per the TTR wiki: a soft cap past 95%, -65 defense from Lv. 16, Lure bonus by tier, and two Traps on one Cog cancel. In the Battle Planner, group gags also take stun from hits on any Cog and the lured-Cog bonus, and a missed Toon-Up heals 20%.'
                    }
                    onClick={() => onBattleRulesChange(rules)}
                    className={[
                      'px-2 py-1 text-[11px] font-bold',
                      battleRules === rules
                        ? 'bg-emerald-500 text-white'
                        : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                    ].join(' ')}
                  >
                    {rules === 'classic' ? 'Classic' : 'New'}
                  </button>
                ))}
              </div>
            </div>
            {maxToons > 1 && onToonsOnCogChange && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span
                  className="text-[11px] uppercase tracking-wide text-slate-400"
                  title="How many Toons can work on this Cog. Lower it when the rest are busy with other Cogs. Your Toon setup above stays the same."
                >
                  Toons on this Cog:
                </span>
                <div className="flex overflow-hidden rounded-md border border-blue-800">
                  {Array.from({ length: maxToons }, (_, index) => index + 1).map((toons) => (
                    <button
                      key={toons}
                      type="button"
                      aria-pressed={toonsOnCog === toons}
                      title={
                        toons === maxToons
                          ? 'Any line your team can play.'
                          : `Only lines that use ${toons === 1 ? '1 Toon' : `${toons} Toons`} or fewer, counting gags already selected.`
                      }
                      onClick={() => onToonsOnCogChange(toons)}
                      className={[
                        'min-w-7 px-2 py-1 text-[11px] font-bold tabular-nums',
                        toonsOnCog === toons
                          ? 'bg-blue-500 text-white'
                          : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                      ].join(' ')}
                    >
                      {toons === maxToons ? `All ${toons}` : toons}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {valueRanking ? (
              <div className="pt-1 text-[11px] text-slate-400">
                Score = KO chance minus the gags and Toons each line spends, plus a little credit for damage when the KO fails.
              </div>
            ) : (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] uppercase tracking-wide text-slate-400">Sort:</span>

              <div className="flex overflow-hidden rounded-md border border-blue-800">
                <button
                  type="button"
                  onClick={() => onSortModeChange('accuracy')}
                  className={[
                    'px-2 py-1 text-[11px] font-bold',
                    sortMode === 'accuracy'
                      ? 'bg-blue-500 text-white'
                      : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                  ].join(' ')}
                >
                  Accuracy
                </button>
                <button
                  type="button"
                  onClick={() => onSortModeChange('conserve')}
                  className={[
                    'px-2 py-1 text-[11px] font-bold',
                    sortMode === 'conserve'
                      ? 'bg-blue-500 text-white'
                      : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                  ].join(' ')}
                >
                  Conserve gags
                </button>
                <button
                  type="button"
                  onClick={() => onSortModeChange('weighted')}
                  className={[
                    'px-2 py-1 text-[11px] font-bold',
                    sortMode === 'weighted'
                      ? 'bg-blue-500 text-white'
                      : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                  ].join(' ')}
                >
                  Weighted
                </button>
              </div>
            </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Buttoon
            onClick={() => setShowSettingsModal(true)}
            className="border border-blue-800 bg-blue-950 px-3 py-2 text-sm font-bold text-blue-100 hover:bg-blue-900"
          >
            Combo settings
          </Buttoon>
          <div className="text-[11px] text-slate-400">
            Weights, limits, and display options are in the settings modal.
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {options.length === 0 ? (
          <>
            {isLoading && (
              <div className="text-sm text-slate-300/80">Finding low-level options...</div>
            )}
            {!isLoading && (
              <div
                className="flex h-full items-center text-sm text-slate-300/80"
              >
                {hasSearchError
                  ? 'The combo search failed. Reload the page and try again.'
                  : 'No valid one-turn kill found with the current constraints / toon count.'}
              </div>
            )}
          </>
        ) : (
          <div
            ref={listRef}
            role="region"
            aria-label="Kill combo results"
            tabIndex={0}
            className="kill-combo-results h-full w-full overflow-auto pr-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-400"
          >
            <table className="w-full table-auto text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-300/80">
                <tr>
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3">Add</th>
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3 whitespace-nowrap">
                    Toons
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3 whitespace-nowrap">
                    Total
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3 whitespace-nowrap">
                    Acc
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3 whitespace-nowrap">
                    Over
                  </th>
                  {showScoreColumn && (
                    <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3 whitespace-nowrap">
                      Score
                    </th>
                  )}
                  <th className="sticky top-0 z-10 bg-slate-900 py-2 pr-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/60">
                {options.map((opt, idx) => {
                  const toonsUsed = currentGags.length + opt.addedGags.length;
                  const score = opt.weightedScore;
                  const value = opt.valueScore;
                  const comboItems = buildComboItems(opt.addedGags);

                  return (
                    <tr key={idx} className="align-top">
                      <td className="py-2 pr-3">
                        {opt.addedGags.length === 0 ? (
                          <span className="font-bold text-emerald-300">
                            No extra gags needed
                          </span>
                        ) : (
                          <ComboPreview items={comboItems} />
                        )}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-slate-200">{toonsUsed}</td>
                      <td className="py-2 pr-3 tabular-nums text-slate-200">
                        {opt.totalDamage}
                      </td>
                      <td className="py-2 pr-3 text-slate-200">
                        <AccuracyPopover
                          accuracy={opt.accuracy}
                          explanation={rowTooltips[idx]}
                        />
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-slate-200">{opt.overkill}</td>
                      {showScoreColumn && value && (
                        <td className="py-2 pr-3 text-slate-200">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-bold tabular-nums text-emerald-300">
                              {value.total.toFixed(1)}
                            </span>
                            <div className="flex gap-1.5 text-[10px] text-slate-400">
                              <span title="100 x KO chance">KO:{value.ko.toFixed(0)}</span>
                              <span title="Gag cost in KO points">G:-{value.gagCost.toFixed(1)}</span>
                              <span title="Toon cost in KO points">T:-{value.toonCost.toFixed(0)}</span>
                              {(value.damageCredit ?? 0) >= 0.05 && (
                                <span title="Credit for HP the line removes on turns it misses the KO">
                                  D:+{value.damageCredit.toFixed(1)}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                      )}
                      {showScoreColumn && !valueRanking && score && (
                        <td className="py-2 pr-3 text-slate-200">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-bold tabular-nums text-yellow-300">
                              {score.total.toFixed(3)}
                            </span>
                            <div className="flex gap-1.5 text-[10px] text-slate-400">
                              <span title="Accuracy component">
                                A:{(score.accuracy * 100).toFixed(0)}
                              </span>
                              <span title="Conserve component (higher = uses cheaper gags)">
                                C:{(score.conserve * 100).toFixed(0)}
                              </span>
                              <span title="Tracks component (higher = fewer tracks)">
                                T:{(score.tracks * 100).toFixed(0)}
                              </span>
                            </div>
                          </div>
                        </td>
                      )}
                      <td className="py-2 pr-0 text-right">
                        <div className="flex items-center justify-end">
                          <Buttoon
                            className="px-3 py-1 text-sm"
                            onClick={() => onApply(opt.addedGags)}
                          >
                            Use
                          </Buttoon>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-2 text-xs text-slate-400/90">
        {toonsOnCog < maxToons && (
          <>
            <span className="font-bold text-blue-200">
              Lines with up to {toonsOnCog === 1 ? '1 Toon' : `${toonsOnCog} Toons`}.
            </span>{' '}
          </>
        )}
        {valueRanking
          ? 'New ranking: KO chance minus the gags and Toons each line spends, plus credit for damage when the KO fails.'
          : sortMode === 'accuracy'
          ? 'Ranked by kill chance, then by gag level used.'
          : sortMode === 'conserve'
            ? 'Ranked by gag level used, then by kill chance.'
            : 'Ranked by weighted score (accuracy, conserve levels, fewer tracks).'}
      </div>

      {showSettingsModal && (
        <KillComboSettingsModal
          sortMode={sortMode}
          comboRanking={comboRanking}
          sortWeights={sortWeights}
          onSortWeightsChange={onSortWeightsChange}
          onOpenGagWeights={() => setShowGagWeights(true)}
          valueCosts={valueCosts}
          onValueCostsChange={onValueCostsChange}
          onOpenValueWeights={() => setShowValueWeights(true)}
          hideOverkillAdditions={hideOverkillAdditions}
          onHideOverkillChange={onHideOverkillChange}
          conserveLevel7Gags={conserveLevel7Gags}
          onConserveLevel7GagsChange={onConserveLevel7GagsChange}
          showScores={showScores}
          onShowScoresChange={onShowScoresChange}
          maxGenerated={maxGenerated}
          onMaxGeneratedChange={onMaxGeneratedChange}
          maxDisplayed={maxDisplayed}
          onMaxDisplayedChange={onMaxDisplayedChange}
          lureTracksMultiplierEnabled={lureTracksMultiplierEnabled}
          lureTracksMultiplier={lureTracksMultiplier}
          onToggleLureTracksMultiplierEnabled={onToggleLureTracksMultiplierEnabled}
          onSetLureTracksMultiplier={onSetLureTracksMultiplier}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showGagWeights && (
        <GagConserveWeightsModal
          weights={gagConserveWeights}
          onChange={onGagConserveWeightsChange}
          onClose={() => setShowGagWeights(false)}
        />
      )}

      {showValueWeights && (
        <GagConserveWeightsModal
          title="New ranking gag weights"
          description={
            <>
              Used only by the <span className="font-bold">New</span> ranking; your Classic weights stay as they are.
              A gag costs {valueCosts.gagScale} × level × weight KO points.
            </>
          }
          weights={valueGagWeights}
          defaults={DEFAULT_VALUE_GAG_WEIGHTS}
          costScale={valueCosts.gagScale}
          copyFrom={{ label: 'Copy Classic weights', weights: { ...DEFAULT_GAG_CONSERVE_WEIGHTS, ...gagConserveWeights } }}
          onChange={onValueGagWeightsChange}
          onClose={() => setShowValueWeights(false)}
        />
      )}
    </div>
  );
}
