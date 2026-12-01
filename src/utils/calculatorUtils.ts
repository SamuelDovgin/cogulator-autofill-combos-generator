import { range } from 'lodash-es';

import { gagTrackMetadata, type GagTrackMetadata } from '../data/gagTrackMetadata';
import type { CogStatus, GagInfo, GagTrack } from '../types';

/**
 * Which battle rules the math follows.
 * - classic: the calculator's original rules: a hard 95% cap, -60 defense for
 *   Lv. 13-19, multi-Lure bonuses by level gap, and the first Trap counts.
 * - updated: the current game per the TTR wiki: a soft cap past 95%, -65 from
 *   Lv. 16, multi-Lure bonuses by tier, and two Traps on one Cog cancel.
 */
export type BattleRules = 'classic' | 'updated';
export const DEFAULT_BATTLE_RULES: BattleRules = 'classic';

export function calculateMaxCogLevel(
  gags: GagInfo[],
  cogStatus: CogStatus = {},
  rules: BattleRules = DEFAULT_BATTLE_RULES,
) {
  const maxCogLevel = range(1, 21).find(
    (level) =>
      calculateTotalDamage(gags, { ...cogStatus, level }, rules).totalDamage <
      calculateCogHealth(level),
  );

  return (maxCogLevel ?? 21) - 1;
}

// https://toontownrewritten.fandom.com/wiki/Health_of_Cogs
export function calculateCogHealth(lvl: number): number {
  if (lvl < 1) {
    throw new Error('Cog health cannot be calculated for level less than 1');
  }

  // Cogs lvl 1-11 have health of f(x) = (x + 1) * (x + 2)
  if (lvl < 12) {
    return (lvl + 1) * (lvl + 2);
  }

  // Cogs lvl 12+ have health of f(x) = (x + 1) * (x + 2) + 14
  return (lvl + 1) * (lvl + 2) + 14;
}

export function getGagDmg(gagInfo: GagInfo): number {
  const { maxDmg = 0, isOrganic, organicBonus = 0.1 } = gagInfo;

  const organicBonusValue = isOrganic
    ? Math.max(1, Math.ceil(maxDmg * organicBonus))
    : 0;

  return Math.max(1, maxDmg + organicBonusValue);
}

export function getGagAccuracy({
  accuracy,
  dmgType,
  isOrganic,
}: Pick<GagInfo, 'accuracy' | 'dmgType' | 'isOrganic'>): number {
  if (dmgType === 'Lure' && isOrganic) {
    return accuracy + 10;
  }
  return accuracy;
}

export function describeOrganicGag(gag: GagInfo): string {
  const organic = { ...gag, isOrganic: true };
  if (gag.dmgType === 'Lure') {
    return `Organic ${gag.name} · ${getGagAccuracy(organic)}% base accuracy (+10 percentage points)`;
  }
  const value = getGagDmg(organic);
  const bonus = value - getGagDmg({ ...gag, isOrganic: false });
  return `Organic ${gag.name} · ${value} ${gag.dmgType === 'Heal' ? 'healing' : 'damage'} (+${bonus})`;
}

// Tracks that contribute a +25% stun bonus per successful gag hit (capped at +75%)
const STUN_TRACKS: GagTrack[] = ['Sound', 'Throw', 'Squirt', 'Drop'];

const TARGET_DEFENSE: Record<number, number> = {
  1: -2,
  2: -5,
  3: -10,
  4: -12,
  5: -15,
  6: -25,
  7: -30,
  8: -35,
  9: -40,
  10: -45,
  11: -50,
  12: -55,
};

const DEFAULT_TARGET_DEFENSE = -65;

const DAMAGE_TRACKS: GagTrack[] = ['Sound', 'Throw', 'Squirt', 'Drop'];
const TRACK_ORDER = gagTrackMetadata.map((track) => track.name);

// Classic rules use -60 for Lv. 13-19. The game (https://toontownrewritten.wiki/Accuracy)
// has -60 for Lv. 13-15 and -65 from Lv. 16, which the updated rules use.
export function getTargetDefense(
  level: number,
  rules: BattleRules = DEFAULT_BATTLE_RULES,
): number {
  if (level <= 0) return 0;
  if (TARGET_DEFENSE[level] !== undefined) return TARGET_DEFENSE[level];
  if (level >= 13 && level <= (rules === 'classic' ? 19 : 15)) return -60;
  return DEFAULT_TARGET_DEFENSE;
}

/**
 * Turns a raw attack roll (atkAcc) into the chance a gag hits, in percent.
 * Rolls under 5 rise to 5. Classic rules stop at 95. Under the updated rules,
 * 95% is a soft cap (TTR v4.3.3): bonuses past it still add a little, up to a
 * sure hit at 220. Those thresholds come from the TTR wiki's Accuracy page;
 * Toontown Rewritten hasn't published them.
 */
export function finalHitChance(
  atkAcc: number,
  rules: BattleRules = DEFAULT_BATTLE_RULES,
): number {
  if (rules === 'classic') return Math.min(95, Math.max(5, atkAcc));
  if (atkAcc >= 220) return 100;
  if (atkAcc >= 185) return 99;
  if (atkAcc >= 155) return 98;
  if (atkAcc >= 130) return 97;
  if (atkAcc >= 110) return 96;
  if (atkAcc >= 95) return 95;
  return Math.max(5, atkAcc);
}

function buildTrackExpMap(gags: GagInfo[]) {
  // Assumption (per user request): if a Toon has a track, they have max gags for it.
  // This means the trackExp bonus is treated as maxed for any track present.
  const tracksUsed = new Set<GagTrack>();
  for (const gag of gags) tracksUsed.add(gag.track);

  const expByTrack = new Map<GagTrack, number>();
  for (const track of tracksUsed) {
    let exp = 60;
    // Toon-Up accuracy uses half the normal trackExp bonus
    if (track === 'Toonup') exp = 30;
    expByTrack.set(track, exp);
  }
  return expByTrack;
}

export function getActiveTrap(
  traps: GagInfo[] = [],
  rules: BattleRules = DEFAULT_BATTLE_RULES,
  existingTrap?: GagInfo,
): GagInfo | undefined {
  if (rules === 'classic') return existingTrap ?? traps[0];
  if (traps.length === 0) return existingTrap;
  if (traps.length > 1) return undefined;
  // A lone Railroad can replace a Trap from a previous round.
  if (!existingTrap || traps[0].affectsNum === 'All') return traps[0];
  return undefined;
}

function clampStunBonus(stunBonus: number) {
  return Math.min(75, stunBonus);
}

function applyAccuracyCaps(
  atkAcc: number,
  track: GagTrack,
  opts?: { dropOnLured?: boolean; rules?: BattleRules },
) {
  if (opts?.dropOnLured && track === 'Drop') return 0;
  // 5% floor and the 95% cap (Drop shares the floor unless on a lured target)
  return finalHitChance(atkAcc, opts?.rules);
}

export type ComboTarget = {
  initialLured?: boolean;
  existingTrap?: GagInfo;
  targetHpOverride?: number | null;
  rules?: BattleRules;
  /** Defense Up (Market Research): percent less damage the Cog takes. */
  damageReductionPct?: number;
};

/** Defense Up values the Boiler's Market Research gives Cogs, by star rating. */
export const DEFENSE_UP_LEVELS = [10, 15, 20, 25] as const;

function reductionPct(value: unknown) {
  const pct = Math.floor(Number(value));
  return Number.isFinite(pct) ? Math.max(0, Math.min(90, pct)) : 0;
}

function comboTargetHp(targetLevel: number, options?: ComboTarget) {
  return (options?.targetHpOverride ?? null) !== null && Number.isFinite(Number(options?.targetHpOverride))
    ? Math.max(0, Math.floor(Number(options?.targetHpOverride)))
    : calculateCogHealth(targetLevel);
}

export function calculateComboAccuracy(
  gags: GagInfo[],
  targetLevel: number | null = 1,
  options?: ComboTarget,
): number {
  if (gags.length === 0) return 0;
  const hp = comboTargetHp(targetLevel ?? 1, options);
  let totalProb = 0;
  forEachComboOutcome(gags, targetLevel ?? 1, options, (prob, totalDamage) => {
    if (totalDamage >= hp) {
      totalProb += prob;
    }
  });
  return Number.isFinite(totalProb) ? totalProb : 0;
}

/**
 * One-turn KO chance plus expected damage, capped at the Cog's HP, over the
 * same hit and miss branches as calculateComboAccuracy.
 */
export function calculateComboOutcome(
  gags: GagInfo[],
  targetLevel: number | null = 1,
  options?: ComboTarget,
): { koChance: number; expectedDamage: number } {
  if (gags.length === 0) return { koChance: 0, expectedDamage: 0 };
  const hp = comboTargetHp(targetLevel ?? 1, options);
  let koChance = 0;
  let expectedDamage = 0;
  forEachComboOutcome(gags, targetLevel ?? 1, options, (prob, totalDamage) => {
    if (totalDamage >= hp) koChance += prob;
    expectedDamage += prob * Math.min(hp, totalDamage);
  });
  return { koChance, expectedDamage };
}

// Visits every hit and miss branch of a one-target combo with its chance and all-hit damage.
function forEachComboOutcome(
  gags: GagInfo[],
  level: number,
  options: ComboTarget | undefined,
  onLeaf: (prob: number, totalDamage: number) => void,
) {
  const trackUsage = new Map<GagTrack, GagInfo[]>();
  for (const gag of gags) {
    trackUsage.set(gag.track, [...(trackUsage.get(gag.track) ?? []), gag]);
  }

  const trackExpByTrack = buildTrackExpMap(gags);
  const initialLured = !!options?.initialLured;
  const rules = options?.rules ?? DEFAULT_BATTLE_RULES;
  const leafStatus: CogStatus = options?.damageReductionPct
    ? { lured: initialLured, damageReductionPct: options.damageReductionPct }
    : { lured: initialLured };

  const trap = initialLured ? undefined : getActiveTrap(trackUsage.get('Trap'), rules, options?.existingTrap);
  const lureGags = trackUsage.get('Lure') ?? [];
  const orderedTracks = TRACK_ORDER.filter(
    (track) =>
      trackUsage.has(track) &&
      track !== 'Trap' &&
      track !== 'Toonup',
  );

  const recurse = (
    idx: number,
    state: {
      stunBonus: number;
      luredActive: boolean;
    },
    prob: number,
    hitGags: GagInfo[],
  ) => {
    if (prob === 0) return;
    if (idx >= orderedTracks.length) {
      onLeaf(prob, calculateTotalDamage(hitGags, leafStatus, rules).totalDamage);
      return;
    }

    const track = orderedTracks[idx];
    const trackGags = trackUsage.get(track) ?? [];

    let hitProb = 0;
    let onHitState = { ...state };
    let onHitGags = hitGags;

    if (track === 'Lure') {
      // If the target is already lured at the start of the round, Lure gags do not affect KO probability.
      if (state.luredActive) {
        hitProb = 1;
        onHitState = { ...state };
        onHitGags = [...hitGags, ...lureGags];
      } else {
        hitProb = calculateLureHitChance(
          lureGags,
          Number(!!trap),
          level,
          trackExpByTrack.get('Lure') ?? 0,
          state.stunBonus,
          rules,
        );
      }
      if (hitProb > 0) {
        if (state.luredActive) {
          // Already lured => ignore trap interaction and keep lure active until first damage track.
          onHitState.luredActive = true;
          onHitGags = [...hitGags, ...lureGags];
        } else if (trap) {
          // Trap activation grants +50% stun bonus (v4.0.5)
          onHitState.stunBonus = clampStunBonus(onHitState.stunBonus + 50);
          onHitState.luredActive = false;
          onHitGags = [...hitGags, ...lureGags, trap];
        } else {
          onHitState.luredActive = true;
          onHitGags = [...hitGags, ...lureGags];
        }
      }
    } else {
      // Lured cogs: Throw/Squirt/Sound auto-hit, Drop always misses
      if (state.luredActive && (track === 'Throw' || track === 'Squirt' || track === 'Sound')) {
        hitProb = 1;
        onHitState.luredActive = false;
      } else if (state.luredActive && track === 'Drop') {
        hitProb = 0;
      } else {
        const baseAcc = trackGags.reduce(
          (acc, gag) => Math.max(acc, getGagAccuracy(gag)),
          0,
        );
        // Same-track gags share the same accuracy roll; all hit or all miss together
        hitProb = calculateTrackHitChance(
          baseAcc,
          level,
          trackExpByTrack.get(track) ?? 0,
          state.stunBonus,
          track,
          state.luredActive,
          rules,
        );
      }

      if (hitProb > 0) {
        onHitGags = [...hitGags, ...trackGags];
        if (STUN_TRACKS.includes(track)) {
          const hitsFromTrack = trackGags.length;
          onHitState.stunBonus = clampStunBonus(onHitState.stunBonus + hitsFromTrack * 25);
        }

        // Successful damage hits end lure for that round
        if (state.luredActive && DAMAGE_TRACKS.includes(track)) {
          onHitState.luredActive = false;
        }
      }
    }

    // Hit branch
    recurse(idx + 1, onHitState, prob * hitProb, onHitGags);
    // Miss branch
    recurse(
      idx + 1,
      { ...state },
      prob * (1 - hitProb),
      hitGags,
    );
  };

  recurse(
    0,
    { stunBonus: 0, luredActive: initialLured },
    1,
    [],
  );
}

// Human-readable explanation of the KO probability calculation for a single target.
// Intended for UI tooltips/debugging.
export function explainComboAccuracy(
  gags: GagInfo[],
  targetLevel: number | null = 1,
  options?: ComboTarget,
): string {
  if (gags.length === 0) return 'No gags selected.';

  const level = targetLevel ?? 1;
  const initialLured = !!options?.initialLured;
  const rules = options?.rules ?? DEFAULT_BATTLE_RULES;
  const hp =
    (options?.targetHpOverride ?? null) !== null && Number.isFinite(Number(options?.targetHpOverride))
      ? Math.max(0, Math.floor(Number(options?.targetHpOverride)))
      : calculateCogHealth(level);
  const defense = getTargetDefense(level, rules);

  const trackUsage = new Map<GagTrack, GagInfo[]>();
  for (const gag of gags) {
    trackUsage.set(gag.track, [...(trackUsage.get(gag.track) ?? []), gag]);
  }

  const placedTraps = trackUsage.get('Trap') ?? [];
  const existingTrap = initialLured ? undefined : options?.existingTrap;
  const trap = initialLured ? undefined : getActiveTrap(placedTraps, rules, existingTrap);
  const lureGags = trackUsage.get('Lure') ?? [];

  const trackExpByTrack = buildTrackExpMap(gags);
  const orderedTracks = TRACK_ORDER.filter(
    (track) => trackUsage.has(track) && track !== 'Trap' && track !== 'Toonup',
  );

  const lines: string[] = [];
  lines.push(`Target level: ${level} (HP ${hp}, defense ${defense})`);
  lines.push(`Initial status: ${initialLured ? 'Already lured' : 'Not lured'}`);
  lines.push(`Tracks resolved: ${orderedTracks.join(' -> ') || '(none)'}`);
  lines.push('Rules summary:');
  lines.push('- Same track + same target: all gags in that track either hit or miss together.');
  lines.push('- Stun: each hit from Throw/Squirt/Sound adds +25 accuracy (capped at +75). Trap activation adds +50.');
  lines.push('- Lured target: Throw/Squirt/Sound auto-hit; Drop auto-miss; first successful damage ends lure.');
  lines.push(
    rules === 'classic'
      ? '- Modeled attack rolls cap at 95%. The live game can exceed 95% using unpublished thresholds.'
      : '- Rolls past 95 use the soft cap: 110+ hits 96%, 130+ 97%, 155+ 98%, 185+ 99%, 220+ always.',
  );
  for (const gag of gags.filter(({ isOrganic }) => isOrganic)) {
    lines.push(`- ${describeOrganicGag(gag)}`);
  }
  if (existingTrap) lines.push(`- ${existingTrap.isOrganic ? 'Organic ' : ''}${existingTrap.name} was placed last turn and uses no Toon slot this turn.`);
  if (trap) lines.push('- Trap triggers only if Lure hits (Trap itself is not an accuracy roll).');
  if (existingTrap && trap && trap !== existingTrap) lines.push('- Railroad replaces the existing Trap.');
  if (!initialLured && !trap && placedTraps.length + Number(!!existingTrap) > 1) {
    lines.push('- Two Traps on one Cog cancel each other: no Trap damage, and Lure lures the Cog.');
  }
  if ((options?.targetHpOverride ?? null) !== null) lines.push('- KO check uses Remaining HP override.');
  const defenseUp = reductionPct(options?.damageReductionPct);
  if (defenseUp) {
    lines.push(`- Defense Up: the Cog takes ${defenseUp}% less damage. Each total is cut by ${defenseUp}% and rounded down.`);
  }
  const leafStatus: CogStatus = defenseUp
    ? { lured: initialLured, damageReductionPct: defenseUp }
    : { lured: initialLured };

  let totalProb = 0;
  let printedLeaves = 0;
  const MAX_LINES = 100;

  const describeTrackHitChance = (
    track: GagTrack,
    state: { stunBonus: number; luredActive: boolean },
  ): { p: number; desc: string } => {
    if (track === 'Lure') {
      if (state.luredActive) return { p: 1, desc: 'Lure: target already lured => treated as no-op (100%)' };

      const baseAcc = lureGags.reduce((acc, gag) => Math.max(acc, getGagAccuracy(gag)), 0);
      // Trap bonus: +10% base, +5% per extra trap (v4.0.5)
      const trapBonus = trap ? 10 : 0;
      const lureComboBonus = calculateLureComboBonus(lureGags, rules);
      const exp = trackExpByTrack.get('Lure') ?? 0;
      const atkAcc = applyAccuracyCaps(
        baseAcc + exp + defense + trapBonus + lureComboBonus + state.stunBonus,
        'Lure',
        { rules },
      );
      const p = atkAcc / 100;
      return {
        p,
        desc: `Lure hit% = cap(base ${baseAcc} + exp ${exp} + def ${defense} + trapBonus ${trapBonus} + lureCombo ${lureComboBonus} + stun ${state.stunBonus}) = ${atkAcc}%`,
      };
    }

    if (state.luredActive && (track === 'Throw' || track === 'Squirt' || track === 'Sound')) {
      return { p: 1, desc: `${track}: target is lured => auto-hit (100%)` };
    }
    if (state.luredActive && track === 'Drop') {
      return { p: 0, desc: 'Drop: target is lured => auto-miss (0%)' };
    }

    const trackGags = trackUsage.get(track) ?? [];
    const baseAcc = trackGags.reduce((acc, gag) => Math.max(acc, getGagAccuracy(gag)), 0);
    const exp = trackExpByTrack.get(track) ?? 0;
    const atkAcc = applyAccuracyCaps(baseAcc + exp + defense + state.stunBonus, track, { rules });
    const p = atkAcc / 100;
    return {
      p,
      desc: `${track} hit% = cap(base ${baseAcc} + exp ${exp} + def ${defense} + stun ${state.stunBonus}) = ${atkAcc}%`,
    };
  };

  const recurse = (
    idx: number,
    state: { stunBonus: number; luredActive: boolean },
    prob: number,
    hitGags: GagInfo[],
    indent: string,
  ) => {
    if (prob === 0) return;
    if (lines.length >= MAX_LINES) return;

    if (idx >= orderedTracks.length) {
      const dmg = calculateTotalDamage(hitGags, leafStatus, rules).totalDamage;
      const ko = dmg >= hp;
      if (ko) totalProb += prob;
      if (printedLeaves < 20) {
        printedLeaves += 1;
        lines.push(
          `${indent}Leaf: damage ${dmg} ${ko ? '>=' : '<'} HP ${hp} => ${ko ? 'KO ✓' : 'no KO'} (branch p=${(
            prob * 100
          ).toFixed(2)}%)`,
        );
      }
      return;
    }

    const track = orderedTracks[idx];
    const trackGags = trackUsage.get(track) ?? [];
    const { p: hitProb, desc } = describeTrackHitChance(track, state);

    const onHitState = { ...state };
    let onHitGags = hitGags;

    if (track === 'Lure') {
      if (hitProb > 0) {
        // Already lured => no-op.
        if (state.luredActive) {
          onHitState.luredActive = true;
          onHitGags = [...hitGags, ...lureGags];
        } else if (trap) {
          // Lure hits + there is a trap => apply trap (as "hit") and stop lure for the round
          // Trap activation grants +50% stun bonus (v4.0.5)
          onHitState.stunBonus = clampStunBonus(onHitState.stunBonus + 50);
          onHitState.luredActive = false;
          onHitGags = [...hitGags, ...lureGags, trap];
        } else {
          onHitState.luredActive = true;
          onHitGags = [...hitGags, ...lureGags];
        }
      }
    } else if (hitProb > 0) {
      onHitGags = [...hitGags, ...trackGags];
      if (STUN_TRACKS.includes(track)) {
        onHitState.stunBonus = clampStunBonus(onHitState.stunBonus + trackGags.length * 25);
      }
      if (state.luredActive && DAMAGE_TRACKS.includes(track)) {
        onHitState.luredActive = false;
      }
      if (state.luredActive && (track === 'Throw' || track === 'Squirt' || track === 'Sound')) {
        onHitState.luredActive = false;
      }
    }

    lines.push(`${indent}${desc}`);
    lines.push(`${indent}↳ Hit branch: p=${(hitProb * 100).toFixed(1)}%`);
    recurse(idx + 1, onHitState, prob * hitProb, onHitGags, indent + '  ');
    lines.push(`${indent}↳ Miss branch: p=${((1 - hitProb) * 100).toFixed(1)}%`);
    recurse(idx + 1, { ...state }, prob * (1 - hitProb), hitGags, indent + '  ');
  };

  recurse(0, { stunBonus: 0, luredActive: initialLured }, 1, [], '');

  const exact = calculateComboAccuracy(gags, level, options);
  lines.unshift(`One-turn KO probability: ${(exact * 100).toFixed(2)}%`);
  return lines.join('\n');
}
function calculateLureHitChance(
  lureGags: GagInfo[],
  trapCount: number,
  targetLevel: number,
  trackExp: number,
  stunBonus: number,
  rules: BattleRules,
): number {
  if (lureGags.length === 0) return 0;
  const baseAcc = lureGags.reduce(
    (acc, gag) => Math.max(acc, getGagAccuracy(gag)),
    0,
  );
  // Trap bonus: +10% base, +5% per extra trap (v4.0.5)
  const trapBonus = trapCount > 0 ? 10 + Math.max(0, trapCount - 1) * 5 : 0;
  const lureComboBonus = calculateLureComboBonus(lureGags, rules);
  const atkAcc = applyAccuracyCaps(
    baseAcc +
    trackExp +
    getTargetDefense(targetLevel, rules) +
    trapBonus +
    lureComboBonus +
    stunBonus,
    'Lure',
    { rules },
  );
  return atkAcc / 100;
}

export function calculateLureComboBonus(
  lureGags: GagInfo[],
  rules: BattleRules = DEFAULT_BATTLE_RULES,
) {
  if (lureGags.length <= 1) return 0;
  const grouped: Record<GagInfo['affectsNum'], GagInfo[]> = {
    All: [],
    Single: [],
  };
  for (const gag of lureGags) {
    grouped[gag.affectsNum].push(gag);
  }

  // Classic rules step the bonus down by gag level. The game goes by tier
  // (https://toontownrewritten.wiki/Lure), which the updated rules use:
  // tier 1 is $1 Bill and Small Magnet, tier 2 $5 Bill and Big Magnet,
  // tier 3 $10 Bill, Hypno-goggles and Presentation.
  const rank = (gag: GagInfo) =>
    rules === 'classic' ? gag.level : Math.min(3, Math.ceil(gag.level / 2));
  let bonus = 0;
  for (const group of Object.values(grouped)) {
    if (group.length <= 1) continue;
    const sorted = [...group].sort((a, b) => b.level - a.level);
    const highest = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      const diff = Math.max(0, rank(highest) - rank(sorted[i]));
      bonus += Math.max(10, 20 - diff * 5);
    }
  }
  return bonus;
}

function calculateTrackHitChance(
  baseAcc: number,
  targetLevel: number,
  trackExp: number,
  stunBonus: number,
  track: GagTrack,
  luredActive: boolean,
  rules: BattleRules,
): number {
  const atkAcc = applyAccuracyCaps(
    baseAcc + trackExp + getTargetDefense(targetLevel, rules) + stunBonus,
    track,
    { dropOnLured: luredActive && track === 'Drop', rules },
  );
  return atkAcc / 100;
}

export interface DamageResult {
  baseDamage: number;
  groupBonus: number;
  lureBonus: number;
  /** Damage Defense Up took off the total. Present only while Defense Up is set. */
  defenseUp?: number;
  totalDamage: number;
}

function getTrackGagDamage(
  track: GagTrackMetadata,
  gag: GagInfo,
  cogStatus: CogStatus,
): [number, CogStatus] {
  // Drop does no damage when the cog is lured
  if (track.name === 'Drop' && cogStatus.lured) {
    return [0, cogStatus];
  }

  if (track.dmgType === 'Damage') {
    return [getGagDmg(gag), cogStatus];
  }

  if (track.dmgType === 'Lure') {
    // If the target is already lured, extra Lure is treated as a no-op here.
    // (It should not trigger Trap, and it should not change the lured state.)
    if (cogStatus.lured) return [0, cogStatus];

    // If a trap was already triggered this round, subsequent lures cannot re-lure the cog.
    // In Toontown, you cannot lure a cog that just had its trap triggered in the same round.
    if (cogStatus.trapTriggeredThisRound) return [0, cogStatus];

    // If there is a previous trap gag, apply the trap damage and do not set the cog status to lured
    if (cogStatus.trapGag) {
      const dmg = getGagDmg(cogStatus.trapGag);
      return [dmg, { ...cogStatus, trapGag: undefined, trapTriggeredThisRound: true }];
    }

    return [0, { ...cogStatus, lured: true }];
  }

  return [0, cogStatus];
}

export function calculateTotalDamage(
  gags: GagInfo[],
  initialCogStatus: CogStatus = {},
  rules: BattleRules = DEFAULT_BATTLE_RULES,
): DamageResult {
  let baseDamage = 0;
  let groupBonus = 0;
  let lureBonus = 0;

  let cogStatus: CogStatus = {
    ...initialCogStatus,
    trapGag: initialCogStatus.lured ? undefined : initialCogStatus.trapGag,
  };

  // Get a list of the gag tracks that are used and sort them by track order
  const gagTracks = [...new Set(gags.map((gag) => gag.track))].sort(
    (a, b) => TRACK_ORDER.indexOf(a) - TRACK_ORDER.indexOf(b),
  );

  // For each of the currently used gag tracks, calculate the total damage
  for (const gagTrack of gagTracks) {
    // Get the gags of the current track
    const trackGags = gags.filter((gag) => gag.track === gagTrack);

    if (gagTrack === 'Trap') {
      if (!cogStatus.lured) {
        cogStatus.trapGag = rules === 'updated' && cogStatus.trapConflict
          ? undefined
          : getActiveTrap(trackGags, rules, cogStatus.trapGag);
      }
      continue;
    }

    // Get the relevant track info
    const gagTrackInfo = gagTrackMetadata.find((track) => track.name === gagTrack);
    if (!gagTrackInfo) throw new Error(`Gag track ${gagTrack} not found`);

    let trackBaseDamage = 0;

    for (const gag of trackGags) {
      const [gagDamage, newCogStatus] = getTrackGagDamage(
        gagTrackInfo,
        gag,
        cogStatus,
      );
      trackBaseDamage += gagDamage;
      cogStatus = newCogStatus;
    }

    if (
      cogStatus.lured &&
      gagTrackInfo.dmgType === 'Damage' &&
      trackBaseDamage > 0
    ) {
      cogStatus.lured = false;
      // Lure bonus applies to all damage types except sound
      if (gagTrack !== 'Sound') lureBonus = Math.ceil(trackBaseDamage / 2);
    }

    // Group bonus only applies when multiple gags are used together
    if (trackGags.filter((g) => g.track !== 'Lure').length > 1) {
      groupBonus += Math.ceil(trackBaseDamage / 5);
    }

    baseDamage += trackBaseDamage;
  }
  const fullDamage = baseDamage + groupBonus + lureBonus;
  const defenseUp = reductionPct(initialCogStatus.damageReductionPct);
  if (!defenseUp) {
    return { baseDamage, groupBonus, lureBonus, totalDamage: fullDamage };
  }
  // Market Research's Defense Up cuts the damage a Cog takes. The game doesn't publish
  // its rounding, so the reduced total rounds down, which never overstates a knockout.
  const totalDamage = Math.floor((fullDamage * (100 - defenseUp)) / 100);
  return {
    baseDamage,
    groupBonus,
    lureBonus,
    defenseUp: fullDamage - totalDamage,
    totalDamage,
  };
}
