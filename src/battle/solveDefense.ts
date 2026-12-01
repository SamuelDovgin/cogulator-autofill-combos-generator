import type { GagTrack } from '../types';
import {
  type BattleRules,
  calculateCogHealth,
  finalHitChance,
  getTargetDefense,
} from '../utils/calculatorUtils';
import { type FillToKillOption, solveFillToKill } from '../utils/fillToKill';
import { assignToons } from './calculatorLineups';
import {
  type Action,
  type BattleState,
  type BoilerState,
  battleGags,
  type CogState,
  type RemoteKey,
  type RemoteKind,
  type RemoteTier,
  remoteKeys,
  remoteStats,
} from './model';
import { type PlannerSettings, toonsFromSettings } from './plannerSettings';
import { resolveRound } from './resolveRound';
import {
  gagPrice,
  luredCarry,
  safeWeights,
  threatWeight,
} from './solveQuickBattle';

/** A remote a Toon places this round. */
export interface RemotePick {
  kind: RemoteKind;
  tier: RemoteTier;
  target: number;
}

export interface DefenseInput {
  /** Cogs at the start of this round. Remotes already running are ignored. */
  cogs: CogState[];
  boiler: BoilerState;
  /** Defensive Strategy rounds left, counting this one (1-3). */
  roundsLeft: number;
  settings: PlannerSettings;
  /** Remotes the team brings. Defaults to 2 Dance (healing) and 2 Joke (damage). */
  remotes?: { healing: number; damage: number };
  /** Per Toon: a teammate's committed remote, 'hold' for no remote, or undefined to let the planner choose. */
  fixed?: (RemotePick | 'hold' | undefined)[];
}

export interface DefenseRound {
  /** The battle as the round starts. */
  before: BattleState;
  /** One action per Toon. */
  actions: Action[];
  /** Chance every gag planned this round lands. 1 when there are none. */
  hitChance: number;
  /** Cogs after the round. */
  cogs: CogState[];
  attackers: number[];
  /** Alive Cogs that took no damage, which the Boiler can Promote. */
  untouched: number[];
  fallen: number[];
  /** A Cog fell last round: pick fast so its replacement, still walking in, can't join this round. */
  pickFast: boolean;
}

export interface DefensePlan {
  remotes: (RemotePick & { toon: number })[];
  rounds: DefenseRound[];
  /** Cogs still standing when Fired Up starts. */
  survivors: number[];
  stars: number;
  /** Cogs that fall before Defensive ends, letting new Cogs join. */
  earlyFalls: number;
  laffAtRisk: number;
  promotions: number;
  /** Toon-Up each Toon gets from Dance remotes over the window. */
  healing: number;
  gagCost: number;
  score: number;
}

export interface DefenseOption {
  /** The remote for the one Toon left to choose, or 'hold' to keep it. */
  pick: RemotePick | 'hold';
  plan: DefensePlan;
}

export interface DefensePlans {
  best: DefensePlan;
  /** When exactly one Toon is left to choose: every remote it could use, best first. */
  options?: DefenseOption[];
}

/** Defense planner weights, in the same Laff-like points as Safe & save. */
export const defenseWeights = {
  /** A Cog that falls before the last Defensive round: its replacement walks in and needs handling. */
  earlyFall: 30,
  /** Added per round the replacement fights after one fast-picked round keeps it out. */
  earlyFallPerRound: 30,
  /** An early fall that one fast-picked round fully covers, because Fired Up starts next. */
  quickPick: 8,
  /** Every Cog down before the last Defensive round: a whole new set walks in. */
  wipe: 200,
  /** Share of a leftover Cog's threat carried into Fired Up, where Sound or a Lv. 7 gag clears it. */
  carry: 0.25,
  /** An alive Cog that takes no damage in a round, so the Boiler can Promote it. */
  promotion: 10,
  /** Each remote star spent. */
  star: 4,
  /** Scaled by the chance the final round's finishers miss. */
  missedFinish: 25,
  /** Each point of Toon-Up across the team. */
  healing: 0.04,
};

const finisherTracks: GagTrack[] = ['Throw', 'Squirt', 'Drop'];
const tiers: RemoteTier[] = [1, 2, 3];
// Few enough to fully plan the finishing gags for each.
const SHORTLIST = 12;

function* choose<T>(items: T[], count: number, start = 0): Generator<T[]> {
  if (count === 0) {
    yield [];
    return;
  }
  for (let i = start; i <= items.length - count; i++)
    for (const rest of choose(items, count - 1, i + 1))
      yield [items[i], ...rest];
}

function* tierSets(count: number): Generator<RemoteTier[]> {
  if (count === 0) {
    yield [];
    return;
  }
  for (const tier of tiers)
    for (const rest of tierSets(count - 1)) yield [tier, ...rest];
}

const hitChance = (accuracy: number, level: number, rules?: BattleRules) =>
  finalHitChance(accuracy + 60 + getTargetDefense(level, rules), rules) / 100;

/** Every set of remote picks the free Toons can place this round. */
function remotePickSets(
  open: CogState[],
  healing: number,
  damage: number,
  slots: number,
) {
  // Fewer remotes can be better: two Joke remotes knock low-level Cogs out early.
  const room = Math.min(slots, open.length);
  const sets: RemotePick[][] = [];
  for (let heal = Math.min(healing, room); heal >= 0; heal--)
    for (let joke = Math.min(damage, room - heal); joke >= 0; joke--)
      for (const healTargets of choose(open, heal)) {
        const rest = open.filter((cog) => !healTargets.includes(cog));
        for (const jokeTargets of choose(rest, joke)) {
          const targets = [
            ...healTargets.map((cog) => ({ kind: 'healing' as const, cog })),
            ...jokeTargets.map((cog) => ({ kind: 'damage' as const, cog })),
          ];
          for (const stars of tierSets(targets.length))
            sets.push(
              targets.map(({ kind, cog }, index) => ({
                kind,
                tier: stars[index],
                target: cog.id,
              })),
            );
        }
      }
  return sets;
}

function simulate(start: BattleState, schedule: Action[][]) {
  let state = start;
  const rounds: DefenseRound[] = [];
  for (const actions of schedule) {
    const result = resolveRound(state, actions);
    const before = new Map(state.cogs.map((cog) => [cog.id, cog.hp]));
    rounds.push({
      before: state,
      actions,
      hitChance: result.accuracy,
      cogs: result.after.cogs,
      attackers: result.attackers,
      untouched: result.after.cogs.flatMap((cog) =>
        cog.hp > 0 && cog.hp === before.get(cog.id) ? [cog.id] : [],
      ),
      fallen: result.after.cogs.flatMap((cog) =>
        cog.hp === 0 && (before.get(cog.id) ?? 0) > 0 ? [cog.id] : [],
      ),
      pickFast: (rounds[rounds.length - 1]?.fallen.length ?? 0) > 0,
      healing: result.healing,
    } as DefenseRound & { healing: number });
    state = result.after;
  }
  return { rounds: rounds as (DefenseRound & { healing: number })[], state };
}

/**
 * Plans the rest of a Defensive Strategy phase: which remote each Toon places
 * on which Cog, then the gags that tag Cogs the Boiler could Promote and finish
 * Cogs in the last round, so one low-level Cog is left for Fired Up. Nothing
 * ever hits the Boiler.
 */
export function solveDefense(input: DefenseInput): DefensePlans | undefined {
  const { settings } = input;
  const rounds = Math.max(1, Math.min(3, Math.round(input.roundsLeft)));
  const cogs = input.cogs
    .filter((cog) => cog.hp > 0)
    .map((cog) => ({ ...cog, lure: 0, trap: undefined, remote: undefined }));
  if (!cogs.length) return undefined;
  const levels = new Map(cogs.map(({ id, level }) => [id, level]));
  const toons = toonsFromSettings(settings).map((toon) => ({
    ...toon,
    // Enough of every remote, and room to measure Toon-Up.
    remotes: Object.fromEntries(remoteKeys.map((key) => [key, 9])) as Partial<
      Record<RemoteKey, number>
    >,
    laff: { current: 1, max: 100_000 },
  }));
  const start: BattleState = {
    cogs,
    toons,
    boiler: { ...input.boiler, phase: 'Defensive', turns: rounds },
    ...(settings.rules ? { rules: settings.rules } : {}),
  };
  const everyone = toons.map((_, toon) => toon);
  const fixed = everyone.map((toon) => input.fixed?.[toon]);
  const fixedPicks = fixed.flatMap((pick, toon) =>
    pick && pick !== 'hold' && levels.has(pick.target)
      ? [{ ...pick, toon }]
      : [],
  );
  const stock = input.remotes ?? { healing: 2, damage: 2 };
  const free = everyone.filter((toon) => fixed[toon] === undefined);
  const open = cogs.filter(
    (cog) => !fixedPicks.some(({ target }) => target === cog.id),
  );
  const pickSets = remotePickSets(
    open,
    Math.max(
      0,
      stock.healing - fixedPicks.filter((p) => p.kind === 'healing').length,
    ),
    Math.max(
      0,
      stock.damage - fixedPicks.filter((p) => p.kind === 'damage').length,
    ),
    free.length,
  );
  const pass = (toon: number): Action => ({ toon, kind: 'pass' });
  const remoteAction = (pick: RemotePick & { toon: number }): Action => ({
    toon: pick.toon,
    kind: 'remote',
    remote: `${pick.kind}:${pick.tier}` as RemoteKey,
    target: pick.target,
  });
  const enabledTracks = Object.fromEntries(
    battleGags.map(({ track }) => [
      track,
      finisherTracks.includes(track) && settings.enabledTracks[track] !== false,
    ]),
  ) as Record<GagTrack, boolean>;
  const finisherCache = new Map<string, FillToKillOption | undefined>();

  // The calculator's best Throw, Squirt or Drop line that deals at least `hp` to this Cog.
  const finisher = (cog: CogState, hp: number, available: number[]) => {
    const key = `${cog.level}/${hp}/${available.join(',')}`;
    if (!finisherCache.has(key)) {
      const [best] = solveFillToKill({
        targetLevel: cog.level,
        targetHpOverride: hp,
        currentGags: [],
        availableGags: battleGags,
        maxToons: available.length,
        excludeLevels: settings.excludeLevels,
        enabledTracks,
        sortMode: settings.sortMode,
        sortWeights: settings.sortWeights,
        gagConserveWeights: settings.gagConserveWeights,
        hideOverkillAdditions: true,
        conserveLevel7Gags: settings.conserveLevel7Gags,
        toonRestrictions: available.map(
          (toon) => settings.toonRestrictions[toon] ?? 'none',
        ),
        organicTracks:
          settings.organicTracks &&
          available.map((toon) => settings.organicTracks?.[toon] ?? ''),
        maxResults: 1,
        maxGenerated: 2000,
        valueCosts: settings.valueCosts,
        rules: settings.rules,
        toggles: { lureTrackMultiplier: settings.lureTrackMultiplier },
      });
      finisherCache.set(key, best);
    }
    const line = finisherCache.get(key);
    return line && assignToons(start, line.addedGags, available, cog);
  };

  // The cheapest sure-handed single gag that damages a Cog without knocking it out.
  const tag = (cog: CogState, available: number[]): Action | undefined => {
    let best: { action: Action; cost: number } | undefined;
    for (const [gag, id] of battleGags.map((g, i) => [g, i] as const)) {
      if (
        !enabledTracks[gag.track] ||
        gag.affectsNum !== 'Single' ||
        (gag.maxDmg ?? 0) >= cog.hp
      )
        continue;
      for (const toon of available) {
        if (toons[toon].stock[id] <= 0) continue;
        const cost =
          gagPrice(gag, settings.gagConserveWeights) * safeWeights.gag +
          (1 - hitChance(gag.accuracy, cog.level, settings.rules)) *
            defenseWeights.promotion;
        if (!best || cost < best.cost)
          best = {
            action: { toon, kind: 'gag', gag: id, target: cog.id },
            cost,
          };
      }
    }
    return best?.action;
  };

  const placements = (picks: RemotePick[]) => {
    const placed = [
      ...fixedPicks,
      ...picks.map((pick, index) => ({ ...pick, toon: free[index] })),
    ];
    return placed;
  };

  // Remotes only: how each round plays out before any gags.
  const remoteSchedule = (placed: (RemotePick & { toon: number })[]) =>
    Array.from({ length: rounds }, (_, round) =>
      everyone.map((toon) => {
        const pick = placed.find((p) => p.toon === toon);
        return round === 0 && pick ? remoteAction(pick) : pass(toon);
      }),
    );

  const evaluate = (
    placed: (RemotePick & { toon: number })[],
    schedule: Action[][],
  ): DefensePlan => {
    const { rounds: played, state } = simulate(start, schedule);
    let earlyFalls = 0;
    let earlyCost = 0;
    let wiped = false;
    let laffAtRisk = 0;
    let promotions = 0;
    let healing = 0;
    played.forEach((round, index) => {
      const last = index === played.length - 1;
      if (!last) {
        earlyFalls += round.fallen.length;
        // Picking fast the next round keeps the replacement out for that round.
        const exposed = played.length - 2 - index;
        earlyCost +=
          round.fallen.length *
          (exposed > 0
            ? defenseWeights.earlyFall +
              defenseWeights.earlyFallPerRound * exposed
            : defenseWeights.quickPick);
        if (!round.cogs.some((cog) => cog.hp > 0)) wiped = true;
      }
      for (const id of round.attackers)
        laffAtRisk += threatWeight(levels.get(id) ?? 0);
      promotions += round.untouched.length;
      healing += round.healing;
    });
    const survivors = state.cogs.filter((cog) => cog.hp > 0);
    const carried = survivors.reduce(
      (total, cog) =>
        total +
        threatWeight(cog.level) *
          (0.5 + 0.5 * Math.min(1, cog.hp / calculateCogHealth(cog.level))) *
          (cog.remote ? luredCarry(settings.rules) : 1),
      0,
    );
    const gags = schedule
      .flat()
      .flatMap((action) =>
        action.kind === 'gag' ? [battleGags[action.gag]] : [],
      );
    const gagCost = gags.reduce(
      (total, gag) => total + gagPrice(gag, settings.gagConserveWeights),
      0,
    );
    const reserved = gags.reduce(
      (total, gag) =>
        total +
        (gag.level === 7
          ? safeWeights.reserve7
          : gag.level === 6 && gag.track !== 'Drop'
            ? safeWeights.reserve6
            : 0),
      0,
    );
    const stars = placed.reduce((total, { tier }) => total + tier, 0);
    const finalHits = played[played.length - 1]?.hitChance ?? 1;
    const score =
      earlyCost +
      (wiped ? defenseWeights.wipe : 0) +
      defenseWeights.carry * carried +
      laffAtRisk +
      promotions * defenseWeights.promotion +
      stars * defenseWeights.star +
      gagCost * safeWeights.gag +
      reserved +
      (1 - finalHits) * defenseWeights.missedFinish -
      healing * defenseWeights.healing;
    return {
      remotes: placed,
      rounds: played.map(({ healing: _, ...round }) => round),
      survivors: survivors.map(({ id }) => id),
      stars,
      earlyFalls,
      laffAtRisk,
      promotions,
      healing: healing / Math.max(1, toons.length),
      gagCost,
      score,
    };
  };

  // Adds gags to a remote plan: tags so the Boiler can't Promote a Cog, and,
  // when finishing, last-round finishers so every Cog falls as Fired Up starts.
  const withGags = (
    placed: (RemotePick & { toon: number })[],
    finish: boolean,
  ) => {
    const schedule = remoteSchedule(placed);
    let state = start;
    for (let round = 0; round < rounds; round++) {
      const actions = schedule[round];
      let available = everyone.filter((toon) => actions[toon].kind === 'pass');
      const projected = resolveRound(state, actions, false).after;
      const hpAfter = new Map(projected.cogs.map((cog) => [cog.id, cog.hp]));
      const alive = state.cogs.filter((cog) => cog.hp > 0);
      const hit = new Set<number>();
      const use = (moves: Action[]) => {
        for (const move of moves) {
          actions[move.toon] = move;
          if (move.kind === 'gag' && typeof move.target === 'number')
            hit.add(move.target);
        }
        available = available.filter(
          (toon) => !moves.some((move) => move.toon === toon),
        );
      };
      if (finish && round === rounds - 1) {
        const targets = alive
          .filter((cog) => (hpAfter.get(cog.id) ?? 0) > 0)
          .sort((a, b) => threatWeight(b.level) - threatWeight(a.level));
        for (const cog of targets) {
          if (!available.length) break;
          const moves = finisher(cog, hpAfter.get(cog.id) ?? 0, available);
          if (moves) use(moves);
        }
      }
      for (const cog of alive) {
        if (!available.length) break;
        if (hit.has(cog.id) || hpAfter.get(cog.id) !== cog.hp) continue;
        const move = tag(cog, available);
        if (move) use([move]);
      }
      state = resolveRound(state, actions).after;
    }
    return evaluate(placed, schedule);
  };

  // Clearing every Cog as Fired Up starts is ideal, but leftovers are fine too.
  const plan = (placed: (RemotePick & { toon: number })[]) => {
    const cleared = withGags(placed, true);
    const left = withGags(placed, false);
    return cleared.score <= left.score ? cleared : left;
  };

  const candidates = pickSets.map((picks) => {
    const placed = placements(picks);
    return { picks, placed, plan: evaluate(placed, remoteSchedule(placed)) };
  });
  if (!candidates.length) return { best: plan(placements([])) };
  const shortlist = [...candidates]
    .sort((a, b) => a.plan.score - b.plan.score)
    .slice(0, SHORTLIST);
  const myChoice = free.length === 1;
  const planned = (myChoice ? candidates : shortlist).map((candidate) => ({
    ...candidate,
    plan: plan(candidate.placed),
  }));
  planned.sort((a, b) => a.plan.score - b.plan.score);
  return {
    best: planned[0].plan,
    options: myChoice
      ? planned.map(({ picks, plan }) => ({ pick: picks[0] ?? 'hold', plan }))
      : undefined,
  };
}

export const remoteLabel = ({
  kind,
  tier,
}: Pick<RemotePick, 'kind' | 'tier'>) =>
  `${'★'.repeat(tier)} ${kind === 'healing' ? 'Dance' : 'Joke'} remote`;

export const remoteRounds = (tier: RemoteTier) => remoteStats[tier].turns;
