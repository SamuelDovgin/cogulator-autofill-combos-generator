import type { GagInfo, GagTrack } from '../types';
import {
  type BattleRules,
  calculateCogHealth,
  calculateLureComboBonus,
  DEFAULT_BATTLE_RULES,
  finalHitChance,
  getGagAccuracy,
  getGagDmg,
  getTargetDefense,
} from '../utils/calculatorUtils';
import {
  activeRemote,
  battleGags,
  remoteStats,
  trackOrder,
  type Action,
  type BattleState,
  type BoilerState,
  type CogState,
} from './model';

type GagAction = Extract<Action, { kind: 'gag' }>;

const boilerTracks: GagTrack[] = ['Sound', 'Throw', 'Squirt'];
const roundTracks = trackOrder.filter(
  (track) => track !== 'Toonup' && track !== 'Trap',
);
const singleTargetTracks: GagTrack[] = ['Throw', 'Squirt'];

export function canHitBoiler(gag: GagInfo) {
  return boilerTracks.includes(gag.track);
}

function advanceBoiler(boiler: BoilerState): BoilerState {
  const ordinance =
    boiler.ordinance && boiler.ordinance.turns > 1
      ? { ...boiler.ordinance, turns: boiler.ordinance.turns - 1 }
      : undefined;
  if (boiler.tier === 4 && boiler.hp <= 2475) {
    return { ...boiler, ordinance, phase: 'Meltdown', turns: 1 };
  }
  if (boiler.phase === 'Meltdown' || boiler.turns > 1) {
    return { ...boiler, ordinance, turns: Math.max(1, boiler.turns - 1) };
  }
  return {
    ...boiler,
    ordinance,
    phase: boiler.phase === 'Fired Up' ? 'Defensive' : 'Fired Up',
    turns: 3,
  };
}

function strike(cog: CogState, damage: number) {
  cog.hp = Math.max(0, cog.hp - damage);
  cog.lure = 0;
  if (!cog.hp) cog.trap = undefined;
}

function chance(base: number, level: number, bonus: number, rules: BattleRules) {
  return (
    finalHitChance(base + 60 + getTargetDefense(level, rules) + bonus, rules) /
    100
  );
}

/**
 * Updated rules for a roll that reaches every Cog, such as Sound or a Lv. 7 group
 * gag (https://toontownrewritten.wiki/Accuracy). Defense comes from the highest-level
 * un-lured Cog. Stun counts every earlier hit this round from another track, on any
 * Cog: 25 per gag and 50 once any Trap has sprung, up to 75. Sound and Lv. 7 Throw or
 * Squirt also gain 100 x the share of Cogs that are lured or under a remote, when
 * some are and some aren't.
 */
function groupHitChance(
  track: GagTrack,
  gags: GagInfo[],
  targets: CogState[],
  cogs: CogState[],
  earlierHits: number,
  trapSprung: boolean,
  rules: BattleRules,
) {
  const awake = targets.filter((cog) => !cog.lure);
  if (!awake.length) return 1;
  const base = Math.max(...gags.map(getGagAccuracy));
  const defense = Math.min(
    ...awake.map((cog) => getTargetDefense(cog.level, rules)),
  );
  const stun = Math.min(75, earlierHits * 25 + (trapSprung ? 50 : 0));
  const alive = cogs.filter((cog) => cog.hp > 0);
  const held = alive.filter((cog) => cog.lure > 0 || !!cog.remote).length;
  const luredRatio =
    track !== 'Drop' && held > 0 && held < alive.length
      ? (100 * held) / alive.length
      : 0;
  return finalHitChance(base + 60 + defense + stun + luredRatio, rules) / 100;
}

export function resolveRound(
  state: BattleState,
  actions: Action[],
  commit = true,
  roll?: (odds: number) => boolean,
  /**
   * Rolls a group gag at the worst single-Cog odds, ignoring cross-Cog stun and the
   * lured share. The planner's search ranks partial lineups this way, so it explores
   * the same lineups under either rule set; finished plans use the full rules.
   */
  cogOddsOnly = false,
) {
  const rules = state.rules ?? DEFAULT_BATTLE_RULES;
  const cogs = state.cogs.map((cog) => ({ ...cog }));
  const toons = state.toons.map((toon) => ({
    ...toon,
    stock: commit ? [...toon.stock] : toon.stock,
    remotes: commit ? { ...toon.remotes } : toon.remotes,
    laff: toon.laff && { ...toon.laff },
  }));
  const boiler = state.boiler && { ...state.boiler };
  const gags = actions.flatMap((action) => {
    if (action.kind !== 'gag') return [];
    const base = battleGags[action.gag];
    const gag =
      state.toons[action.toon].organic === base.track
        ? { ...base, isOrganic: true }
        : base;
    if (commit) toons[action.toon].stock[action.gag]--;
    return [{ action, gag }];
  });
  let accuracy = 1;
  let damage = 0;
  let healing = 0;
  let useful = 0;
  const stuns = cogs.map(() => 0);
  const freshlyLured = new Set<number>();
  // Gags that hit a Cog so far this round, and whether a Trap sprang, for group rolls.
  let earlierHits = 0;
  let trapSprung = false;

  const heal = (toon: number, value: number) => {
    const laff = toons[toon].laff;
    if (!laff) return 0;
    const amount = Math.min(value, laff.max - laff.current);
    laff.current += amount;
    healing += amount;
    return amount;
  };
  const applyDamage = (cog: CogState, value: number) => {
    damage += Math.min(cog.hp, value);
    strike(cog, value);
  };

  for (const action of actions) {
    if (action.kind !== 'remote') continue;
    if (commit)
      toons[action.toon].remotes[action.remote] =
        (toons[action.toon].remotes[action.remote] ?? 0) - 1;
    const cog = cogs.find((target) => target.id === action.target);
    if (cog?.hp && !cog.remote) {
      cog.remote = activeRemote(action.remote);
      cog.lure = 0;
      useful++;
    }
  }

  // Updated rules: two Traps on one Cog cancel each other, including a Trap already set.
  const trapSetBy = new Map<number, Action>();
  const trapConflicts = new Set<number>();
  for (const { action, gag } of gags) {
    if (gag.track === 'Toonup') {
      const odds = finalHitChance(gag.accuracy + 30, rules) / 100;
      const hit = !roll || roll(odds);
      // Updated rules: a missed Toon-Up still heals 20% of its value, rounded up
      // (https://toontownrewritten.wiki/Toon-Up). Classic heals nothing on a miss.
      if (!hit && rules === 'classic') continue;
      const allies = toons.flatMap((_, toon) =>
        toon !== action.toon ? [toon] : [],
      );
      const value = hit ? getGagDmg(gag) : Math.ceil(getGagDmg(gag) * 0.2);
      const amount =
        gag.affectsNum === 'All'
          ? allies.reduce(
              (total, toon) =>
                total + heal(toon, Math.floor(value / allies.length)),
              0,
            )
          : heal(action.target as number, value);
      if (amount > 0) {
        if (hit) accuracy *= odds;
        useful++;
      }
    }
    if (gag.track !== 'Trap') continue;
    if (rules === 'classic') {
      // Classic rules: the first Trap on a Cog stays, and later ones do nothing.
      let placed = false;
      for (const cog of cogs) {
        if (
          cog.hp &&
          !cog.lure &&
          cog.trap === undefined &&
          (gag.affectsNum === 'All' || action.target === cog.id)
        ) {
          cog.trap = action.gag * 2 + Number(!!gag.isOrganic);
          placed = true;
        }
      }
      if (placed) useful++;
      continue;
    }
    const reached = cogs.filter(
      (cog) =>
        cog.hp > 0 &&
        !cog.lure &&
        (gag.affectsNum === 'All' || action.target === cog.id),
    );
    const trapped = (cog: CogState) =>
      cog.trap !== undefined || trapConflicts.has(cog.id);
    // A group Trap that meets any Trap cancels every Trap it reaches.
    const clash = gag.affectsNum === 'All' && reached.some(trapped);
    for (const cog of reached) {
      if (clash || trapped(cog)) {
        cog.trap = undefined;
        trapConflicts.add(cog.id);
        trapSetBy.delete(cog.id);
        continue;
      }
      cog.trap = action.gag * 2 + Number(!!gag.isOrganic);
      trapSetBy.set(cog.id, action);
    }
  }
  useful += new Set(trapSetBy.values()).size;

  for (const track of roundTracks) {
    const hits = gags.filter(({ gag }) => gag.track === track);
    if (!hits.length) continue;
    const group = hits.filter(({ gag }) => gag.affectsNum === 'All');
    const active = cogs.filter(
      (cog) => cog.hp > 0 && (track !== 'Lure' || !cog.lure),
    );
    const trapped = active.filter((cog) => cog.trap !== undefined).length;
    const targets = cogs.flatMap((cog, index) => {
      if (
        !cog.hp ||
        (track === 'Lure' && cog.lure) ||
        (track === 'Drop' && cog.lure)
      )
        return [];
      const targeted = hits.filter(
        ({ action, gag }) =>
          gag.affectsNum === 'All' || action.target === cog.id,
      );
      if (!targeted.length) return [];
      const chosen = targeted.map(({ gag }) => gag);
      const base = Math.max(...chosen.map(getGagAccuracy));
      const bonus = Math.min(75, stuns[index]);
      const traps = group.length ? trapped : Number(cog.trap !== undefined);
      const odds =
        track === 'Lure'
          ? chance(
              base,
              cog.level,
              (traps ? 5 + traps * 5 : 0) +
                calculateLureComboBonus(chosen, rules),
              rules,
            )
          : cog.lure
            ? 1
            : chance(base, cog.level, bonus, rules);
      return [{ cog, index, targeted, chosen, odds }];
    });

    const used = new Set<GagAction>();
    // Gags of this track that hit a Cog; each one counts once toward later stun.
    const cogHits = new Set<GagAction>();
    const groupOdds = !group.length
      ? 1
      : rules === 'updated' && track !== 'Lure' && !cogOddsOnly
        ? groupHitChance(
            track,
            hits.map(({ gag }) => gag),
            targets.map(({ cog }) => cog),
            cogs,
            earlierHits,
            trapSprung,
            rules,
          )
        : Math.min(1, ...targets.map(({ odds }) => odds));
    const groupHit = roll?.(groupOdds) ?? true;
    accuracy *= groupOdds;

    for (const { cog, index, targeted, chosen, odds } of targets) {
      if (!group.length) accuracy *= odds;
      const hit = group.length ? groupHit : (roll?.(odds) ?? true);
      if (!hit) continue;
      if (track === 'Lure') {
        if (cog.trap !== undefined) {
          const trap = battleGags[Math.floor(cog.trap / 2)];
          applyDamage(
            cog,
            getGagDmg({ ...trap, isOrganic: cog.trap % 2 === 1 }),
          );
          cog.trap = undefined;
          stuns[index] += 50;
          trapSprung = true;
        } else {
          cog.lure = Math.max(...chosen.map((gag) => gag.maxDmg ?? 1));
          freshlyLured.add(cog.id);
        }
      } else {
        const sum = chosen.reduce((total, gag) => total + getGagDmg(gag), 0);
        const groupBonus = chosen.length > 1 ? Math.ceil(sum / 5) : 0;
        const lureBonus =
          cog.lure && singleTargetTracks.includes(track)
            ? Math.ceil(sum / 2)
            : 0;
        applyDamage(cog, sum + groupBonus + lureBonus);
        stuns[index] += chosen.length * 25;
        for (const { action } of targeted) cogHits.add(action);
      }
      for (const { action } of targeted) used.add(action);
    }
    earlierHits += cogHits.size;

    if (boiler?.hp && boilerTracks.includes(track)) {
      const bossHits = hits.filter(
        ({ action, gag }) =>
          action.target === 'boiler' || (groupHit && gag.affectsNum === 'All'),
      );
      if (bossHits.length) {
        const sum = bossHits.reduce(
          (total, { gag }) => total + getGagDmg(gag),
          0,
        );
        const combo = sum + (bossHits.length > 1 ? Math.ceil(sum / 5) : 0);
        const hit =
          boiler.phase === 'Fired Up' || boiler.phase === 'Meltdown'
            ? Math.ceil(combo * 1.5)
            : combo;
        damage += Math.min(boiler.hp, hit);
        boiler.hp = Math.max(0, boiler.hp - hit);
        for (const { action } of bossHits) used.add(action);
      }
    }
    useful += used.size;
    if (boiler && !boiler.hp) break;
  }

  const controlledThisRound = new Set<number>();
  for (const cog of cogs) {
    if ((boiler && !boiler.hp) || !cog.hp || !cog.remote) continue;
    controlledThisRound.add(cog.id);
    const { kind, tier, turns } = cog.remote;
    const stats = remoteStats[tier];
    if (kind === 'damage') {
      for (const other of cogs) {
        if (other.hp && other.id !== cog.id) applyDamage(other, stats.damage);
      }
    } else {
      toons.forEach((_, index) => heal(index, stats.heal));
    }
    if (turns <= 1) {
      applyDamage(cog, stats.expiry);
      cog.remote = undefined;
    } else {
      cog.remote = { ...cog.remote, turns: turns - 1 };
    }
  }

  let threats = 0;
  // Cogs that still act this turn: alive, awake and not under a remote.
  const attackers: number[] = [];
  for (const cog of cogs) {
    if (!cog.hp && cog.layers === 2) {
      cog.hp = calculateCogHealth(cog.level);
      cog.layers = 1;
      cog.lure = 0;
    }
    if (
      (!boiler || boiler.hp) &&
      cog.hp &&
      !cog.lure &&
      !cog.remote &&
      !controlledThisRound.has(cog.id)
    ) {
      threats += 0.5 + cog.level / 12;
      attackers.push(cog.id);
    }
    if (!freshlyLured.has(cog.id)) cog.lure = Math.max(0, cog.lure - 1);
    if (!cog.hp) cog.remote = undefined;
  }
  const retaliation =
    state.boiler?.phase === 'Defensive' &&
    !!boiler?.hp &&
    boiler.hp < state.boiler.hp;

  return {
    after: { ...state, cogs, toons, boiler: boiler && advanceBoiler(boiler) },
    accuracy,
    damage,
    healing,
    threats,
    attackers,
    useful,
    retaliation,
  };
}
