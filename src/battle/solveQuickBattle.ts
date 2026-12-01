import type { GagInfo } from '../types';
import { type BattleRules, calculateCogHealth } from '../utils/calculatorUtils';
import { DEFAULT_GAG_CONSERVE_WEIGHTS } from '../utils/defaultSettings';
import type { GagConserveWeights } from '../utils/fillToKill';
import { calculatorLineups } from './calculatorLineups';
import {
  type Action,
  type BattleRound,
  type BattleState,
  battleGags,
  reliableClear,
  type Strategy,
  trackGags,
} from './model';
import {
  escalationExclusions,
  excludesLevel6,
  legacyPlannerSettings,
  type PlannerSettings,
  plannerExclusions,
  toonsFromSettings,
} from './plannerSettings';
import { canHitBoiler, resolveRound } from './resolveRound';
import { actionCost, actionKey, roundCandidates } from './solveBattle';

export interface QuickPlan {
  round: BattleRound;
  clearChance: number | null;
  expectedKOs: number;
  koChances: number[];
  expectedDamage: number[];
  expectedThreats: number;
  expectedBossDamage: number;
  retaliationChance: number;
  level6: number;
  level7: number;
  cost: number;
  /** Expected threat from Cogs that still act this turn: the Laff at risk. */
  exposure: number;
  /** Expected threat still standing after the turn. Lured Cogs count in part. */
  lingering: number;
  /** Gags spent, priced with the calculator's conserve weights (level × weight). */
  gagCost: number;
  /** Reserve charge for Lv. 6 Sound, Throw or Squirt and Lv. 7 gags not aimed at the Boiler. */
  reserved: number;
  /** Safe & save score. Lower is better. */
  safeScore: number;
  /** Uses a Lv. 6 gag the calculator settings exclude. */
  escalated?: boolean;
}

export interface QuickPlans {
  recommended: QuickPlan;
  conserve?: QuickPlan;
  reliable?: QuickPlan;
  /** The next best lineups under the same strategy, one per distinct outcome (see optionKey). */
  alternatives?: QuickPlan[];
}

/** How many extra lineups the planner offers beside its main picks. */
export const MORE_OPTIONS = 5;

/**
 * Rough attack strength by Cog level. It grows faster than level so a
 * high-level Cog left standing outweighs a low-level one.
 */
export function threatWeight(level: number) {
  return (level * (level + 4)) / 10;
}

/** Safe & save weights, in Laff-like points. */
export const safeWeights = {
  /** Each point of expected threat from Cogs that act this turn. */
  exposure: 1,
  /** Each point of expected threat still standing after the turn. */
  linger: 0.5,
  /** Share of a lured or remote-held Cog's threat that still counts. */
  luredCarry: 0.4,
  /**
   * The same share under the updated battle rules. Their soft accuracy cap
   * lets a third Lure roll 96%, and at 0.4 that made luring a full-HP Lv. 13
   * beat knocking it out.
   */
  luredCarryUpdatedRules: 0.5,
  /** Missing a one-turn clear, scaled by the chance of missing it. */
  clear: 6,
  /** Each effective gag level spent (level × calculator conserve weight). */
  gag: 3,
  /** Each Lv. 6 Sound, Throw or Squirt not aimed at the Boiler. */
  reserve6: 6,
  /** Each Lv. 7 gag not aimed at the Boiler. */
  reserve7: 30,
  /** Each expected point of Boiler damage outside Defensive Strategy. */
  boss: 0.15,
};

/** Share of a lured or remote-held Cog's threat that still counts under these rules. */
export function luredCarry(rules?: BattleRules) {
  return rules === 'updated'
    ? safeWeights.luredCarryUpdatedRules
    : safeWeights.luredCarry;
}

/** A gag's spend in calculator terms: its level times your conserve weight. */
export function gagPrice(
  gag: Pick<GagInfo, 'track' | 'level' | 'name'>,
  weights: GagConserveWeights = DEFAULT_GAG_CONSERVE_WEIGHTS,
) {
  return gag.level * gagWeight(weights, `${gag.track}:${gag.level}:${gag.name}`);
}

function gagWeight(weights: GagConserveWeights, key: string) {
  const value = Number(
    weights[key] ?? DEFAULT_GAG_CONSERVE_WEIGHTS[key] ?? 0.5,
  );
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

export function estimateQuickPlan(
  state: BattleState,
  actions: Action[],
  conserveWeights: GagConserveWeights = DEFAULT_GAG_CONSERVE_WEIGHTS,
): QuickPlan {
  const round = {
    before: state,
    actions,
    ...resolveRound(state, actions, false),
  };
  const targets = state.cogs.filter(({ hp }) => hp > 0);
  const levels = new Map(state.cogs.map(({ id, level }) => [id, level]));
  let clearChance = 0;
  let expectedThreats = 0;
  let expectedBossDamage = 0;
  let retaliationChance = 0;
  let exposure = 0;
  let lingering = 0;
  const koChances = targets.map(() => 0);
  const expectedDamage = targets.map(() => 0);

  function visit(rolls: boolean[], probability: number) {
    let rollIndex = 0;
    let nextOdds = 1;
    const result = resolveRound(state, actions, false, (odds) => {
      if (odds === 1) return true;
      if (rollIndex === rolls.length && nextOdds === 1) nextOdds = odds;
      return rolls[rollIndex++] ?? true;
    });
    if (nextOdds < 1) {
      visit([...rolls, true], probability * nextOdds);
      visit([...rolls, false], probability * (1 - nextOdds));
      return;
    }
    let kos = 0;
    for (const [index, cog] of targets.entries()) {
      const after = result.after.cogs.find(({ id }) => id === cog.id);
      expectedDamage[index] +=
        probability * Math.max(0, cog.hp - (after?.hp ?? 0));
      if (after?.hp === 0) {
        kos++;
        koChances[index] += probability;
      }
    }
    if (kos === targets.length) clearChance += probability;
    expectedThreats += probability * result.threats;
    for (const id of result.attackers)
      exposure += probability * threatWeight(levels.get(id) ?? 0);
    for (const cog of result.after.cogs) {
      if (!cog.hp) continue;
      const health = Math.min(1, cog.hp / calculateCogHealth(cog.level));
      const held = cog.lure > 0 || cog.remote ? luredCarry(state.rules) : 1;
      lingering +=
        probability * threatWeight(cog.level) * (0.5 + 0.5 * health) * held;
    }
    expectedBossDamage +=
      probability * ((state.boiler?.hp ?? 0) - (result.after.boiler?.hp ?? 0));
    if (result.retaliation) retaliationChance += probability;
  }

  visit([], 1);
  const bossOpen = !!state.boiler?.hp && state.boiler.phase !== 'Defensive';
  // Boiler damage is worth 50% more while Fired Up, so Neutral keeps half the reserve.
  const bossDiscount = state.boiler?.phase === 'Neutral' ? 0.5 : 0;
  let gagCost = 0;
  let reserved = 0;
  for (const action of actions) {
    if (action.kind !== 'gag') continue;
    const gag = battleGags[action.gag];
    gagCost +=
      gag.level *
      gagWeight(conserveWeights, `${gag.track}:${gag.level}:${gag.name}`);
    const share =
      bossOpen &&
      canHitBoiler(gag) &&
      (action.target === 'boiler' || gag.affectsNum === 'All')
        ? bossDiscount
        : 1;
    if (gag.level === 7) reserved += safeWeights.reserve7 * share;
    else if (gag.level === 6 && canHitBoiler(gag))
      reserved += safeWeights.reserve6 * share;
  }
  const gagLevels = actions.flatMap((action) =>
    action.kind === 'gag' ? [battleGags[action.gag].level] : [],
  );
  const clear = targets.length ? Math.min(1, clearChance) : null;
  return {
    round,
    clearChance: clear,
    expectedKOs: koChances.reduce((total, chance) => total + chance, 0),
    koChances,
    expectedDamage,
    expectedThreats,
    expectedBossDamage,
    retaliationChance,
    level6: gagLevels.filter((level) => level === 6).length,
    level7: gagLevels.filter((level) => level === 7).length,
    cost: actions.reduce(
      (total, action) => total + actionCost(state, action),
      0,
    ),
    exposure,
    lingering,
    gagCost,
    reserved,
    safeScore:
      safeWeights.exposure * exposure +
      safeWeights.linger * lingering +
      (clear === null ? 0 : safeWeights.clear * (1 - clear)) +
      safeWeights.gag * gagCost +
      reserved -
      (bossOpen ? safeWeights.boss * expectedBossDamage : 0),
  };
}

/** Every Sound lineup the Toons can field, one gag or a pass each. */
function soundLineups(state: BattleState): Action[][] {
  if (
    state.boiler?.ordinance?.track === 'Sound' ||
    state.blockedTracks?.includes('Sound')
  )
    return [];
  const lineups: Action[][] = [];
  const seen = new Set<string>();
  const sign = (action: Action) =>
    action.kind === 'gag'
      ? `${action.gag}${state.toons[action.toon].organic === 'Sound' ? '*' : ''}`
      : '-';
  function build(prefix: Action[]) {
    // Later Toons see the same options, so one order per gag mix is enough.
    const key = `${prefix.length}/${prefix.map(sign).sort().join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    const toon = prefix.length;
    if (toon === state.toons.length) {
      lineups.push(prefix);
      return;
    }
    build([...prefix, { kind: 'pass', toon }]);
    for (const gag of trackGags.Sound) {
      if (state.toons[toon].stock[gag] > 0)
        build([...prefix, { kind: 'gag', gag, toon }]);
    }
  }
  build([]);
  return lineups;
}

const clear = (plan: QuickPlan) => plan.clearChance ?? 0;
const efficiency = (a: QuickPlan, b: QuickPlan) =>
  a.level7 - b.level7 || a.level6 - b.level6 || a.cost - b.cost;
const outcomes = (a: QuickPlan, b: QuickPlan) =>
  clear(b) - clear(a) ||
  b.expectedKOs - a.expectedKOs ||
  a.expectedThreats - b.expectedThreats;
const bossDamage = (a: QuickPlan, b: QuickPlan) =>
  b.expectedBossDamage - a.expectedBossDamage;

// Organic Toons change the outcome, so the key keeps them apart.
const lineupKey = (state: BattleState, actions: Action[]) =>
  actions
    .map(
      (action) =>
        `${actionKey(action)}${action.kind === 'gag' && state.toons[action.toon].organic === battleGags[action.gag].track ? '*' : ''}`,
    )
    .sort()
    .join('|');

function stacksTraps(actions: Action[]) {
  const traps = actions.flatMap((action) =>
    action.kind === 'gag' && battleGags[action.gag].track === 'Trap'
      ? [action.target]
      : [],
  );
  return (
    traps.length > 1 &&
    traps.some((target, index) =>
      traps
        .slice(index + 1)
        .some(
          (other) =>
            target === undefined || other === undefined || target === other,
        ),
    )
  );
}

function evaluate(
  state: BattleState,
  candidates: Action[][],
  conserveWeights: GagConserveWeights,
  seen: Set<string>,
) {
  const plans: QuickPlan[] = [];
  for (const actions of candidates) {
    const key = lineupKey(state, actions);
    if (seen.has(key) || stacksTraps(actions)) continue;
    seen.add(key);
    const plan = estimateQuickPlan(state, actions, conserveWeights);
    if (plan.retaliationChance === 0) plans.push(plan);
  }
  return plans;
}

/**
 * One-turn plans for the current lineup. With calculator settings, the Toons
 * follow the calculator's Toon count, missing tracks, organic tracks, level
 * exclusions and track toggles, and its kill lines join the candidates.
 * Without them, the planner assumes four maxed Toons with every gag.
 */
export function solveQuickBattle(
  board: Omit<BattleState, 'toons'>,
  strategy: Strategy,
  allowLevel7: boolean,
  settings?: PlannerSettings,
): QuickPlans {
  const options = settings ?? legacyPlannerSettings(allowLevel7);
  const exclude = plannerExclusions(options, board.boiler);
  const rules = options.rules ?? board.rules;
  const state: BattleState = {
    ...board,
    toons: toonsFromSettings(options, exclude),
    ...(rules ? { rules } : {}),
  };
  const cheapState = {
    ...state,
    toons: state.toons.map((toon) => ({
      ...toon,
      stock: toon.stock.map((stock, id) =>
        battleGags[id].level < 6 ? stock : 0,
      ),
    })),
  };
  const holdAll: Action[] = state.toons.map((_, toon) => ({
    toon,
    kind: 'pass',
  }));
  const seen = new Set<string>();
  const plans = evaluate(
    state,
    [
      holdAll,
      ...soundLineups(state),
      ...calculatorLineups(state, options, exclude),
      ...roundCandidates(cheapState, strategy, true).map(
        ({ actions }) => actions,
      ),
      ...roundCandidates(state, strategy, true).map(({ actions }) => actions),
    ],
    options.gagConserveWeights,
    seen,
  );

  // A fallback that may spend Lv. 6 gags the calculator hides. Only offered as an alternative.
  let escalated: QuickPlan[] = [];
  if (settings && excludesLevel6(exclude)) {
    const unlocked: BattleState = {
      ...board,
      ...(rules ? { rules } : {}),
      toons: toonsFromSettings(options, escalationExclusions(exclude)),
    };
    const excludedLevel6 = (action: Action) =>
      action.kind === 'gag' &&
      battleGags[action.gag].level === 6 &&
      !!exclude.level6ByTrack[battleGags[action.gag].track];
    escalated = evaluate(
      unlocked,
      [
        ...soundLineups(unlocked),
        ...roundCandidates(unlocked, strategy, true).map(
          ({ actions }) => actions,
        ),
      ].filter((actions) => actions.some(excludedLevel6)),
      options.gagConserveWeights,
      seen,
    ).map((plan) => ({ ...plan, escalated: true }));
  }

  const bossOnly = state.cogs.length === 0;
  const reliable = (a: QuickPlan, b: QuickPlan) =>
    outcomes(a, b) || bossDamage(a, b) || efficiency(a, b);
  const balanced = (a: QuickPlan, b: QuickPlan) => {
    if (bossOnly) return bossDamage(a, b) || efficiency(a, b);
    const aMeets = clear(a) >= reliableClear;
    const bMeets = clear(b) >= reliableClear;
    return (
      Number(bMeets) - Number(aMeets) ||
      (aMeets && bMeets ? efficiency(a, b) : 0) ||
      reliable(a, b)
    );
  };
  const conserve = (a: QuickPlan, b: QuickPlan) => {
    // Within the same spend tier, keep useful actions ahead of passing.
    return (
      a.level7 - b.level7 ||
      a.level6 - b.level6 ||
      (bossOnly ? bossDamage(a, b) : outcomes(a, b)) ||
      efficiency(a, b)
    );
  };
  const primary = {
    safe: (a: QuickPlan, b: QuickPlan) =>
      a.safeScore - b.safeScore || reliable(a, b),
    balanced,
    fast: reliable,
    conserve,
    control: (a: QuickPlan, b: QuickPlan) =>
      a.expectedThreats - b.expectedThreats || reliable(a, b),
  }[strategy];
  const recommended = [...plans].sort(primary)[0];
  const spend = (plan: QuickPlan) => plan.level6 + plan.level7;
  // Safe & save keeps its safety ranking when it trades away Lv. 6 or 7 gags.
  const economical =
    strategy === 'safe'
      ? plans
          .filter((plan) => spend(plan) < spend(recommended))
          .sort(primary)[0]
      : [...plans].sort(conserve)[0];
  // Excluded Lv. 6 gags are a fallback only when nothing allowed reaches the clear target.
  const fallback = clear(recommended) < reliableClear ? escalated : [];
  const safer = [...plans, ...fallback].sort(reliable)[0];
  const conservePick =
    economical && spend(economical) < spend(recommended)
      ? economical
      : undefined;
  const reliablePick =
    clear(safer) > clear(recommended) + 0.0001 ||
    (clear(safer) === clear(recommended) &&
      safer.expectedThreats < recommended.expectedThreats - 0.001)
      ? safer
      : undefined;

  // The next best lineups, one per distinct outcome, so no option just pads another.
  const offered = new Set(
    [recommended, conservePick, reliablePick].flatMap((plan) =>
      plan ? [optionKey(plan)] : [],
    ),
  );
  const alternatives: QuickPlan[] = [];
  for (const plan of [...plans].sort(primary)) {
    if (alternatives.length >= MORE_OPTIONS) break;
    if (plan.round.actions.every((action) => action.kind === 'pass')) continue;
    const key = optionKey(plan);
    if (offered.has(key)) continue;
    offered.add(key);
    alternatives.push(plan);
  }

  return {
    recommended,
    conserve: conservePick,
    reliable: reliablePick,
    alternatives,
  };
}

/**
 * What a lineup does: how it leaves each Cog (knocked out, held, hurt or free to
 * attack) and how many Lv. 6 and 7 gags it spends. Lineups with the same key are
 * the same option, whichever gags, Toons or look-alike Cogs they use.
 */
export function optionKey(plan: QuickPlan) {
  const { before, after } = plan.round;
  const outcomes = new Map<string, string[]>();
  before.cogs
    .filter(({ hp }) => hp > 0)
    .forEach((cog, index) => {
      const end = after.cogs.find(({ id }) => id === cog.id);
      const outcome =
        (plan.koChances[index] ?? 0) >= 0.5
          ? 'K'
          : end?.remote
            ? 'R'
            : end && end.lure > 0
              ? 'L'
              : (plan.expectedDamage[index] ?? 0) >= 1
                ? 'D'
                : 'F';
      const looks = `${cog.level}/${cog.hp}/${cog.lure}/${cog.trap ?? ''}/${cog.remote?.kind ?? ''}`;
      outcomes.set(looks, [...(outcomes.get(looks) ?? []), outcome]);
    });
  const cogs = [...outcomes.entries()]
    .map(([looks, list]) => `${looks}:${list.sort().join('')}`)
    .sort()
    .join(',');
  const boss = before.boiler?.hp
    ? `|boss ${Math.round(plan.expectedBossDamage / 50)}`
    : '';
  return `${cogs}|${plan.level6}|${plan.level7}${boss}`;
}
