import type { ExcludeLevels } from '../settings/calculatorSettings';
import type { GagInfo, GagTrack } from '../types';
import { calculateCogHealth } from '../utils/calculatorUtils';
import {
  type FillToKillOption,
  type FillToKillRequest,
  solveFillToKill,
} from '../utils/fillToKill';
import {
  type Action,
  type BattleState,
  battleGags,
  type CogState,
  type ToonState,
} from './model';
import type { PlannerSettings } from './plannerSettings';

const gagIds = new Map(
  battleGags.map((gag, id) => [`${gag.track}:${gag.level}`, id]),
);
const idOf = (gag: Pick<GagInfo, 'track' | 'level'>) =>
  gagIds.get(`${gag.track}:${gag.level}`);
const organicFits = (gag: GagInfo, toon: ToonState) =>
  Boolean(gag.isOrganic) === (toon.organic === gag.track);

// Kill lines kept per Cog. The calculator ranks them, so the first few carry its preferences.
const LINES_PER_COG = 3;

/** Gives each gag its own Toon with stock for it, or undefined when that is impossible. */
export function assignToons(
  state: BattleState,
  gags: GagInfo[],
  toons: number[],
  target: CogState,
): Action[] | undefined {
  const masks = gags.map((gag) => {
    const id = idOf(gag);
    if (id === undefined) return 0;
    return toons.reduce(
      (mask, toon) =>
        state.toons[toon].stock[id] > 0 && organicFits(gag, state.toons[toon])
          ? mask | (1 << toon)
          : mask,
      0,
    );
  });
  const owners: number[] = [];
  const place = (index: number, used: number): boolean => {
    if (index === gags.length) return true;
    let choices = masks[index] & ~used;
    while (choices) {
      const bit = choices & -choices;
      owners[index] = Math.log2(bit);
      if (place(index + 1, used | bit)) return true;
      choices ^= bit;
    }
    return false;
  };
  if (!place(0, 0)) return undefined;
  return gags.map((gag, index) => ({
    toon: owners[index],
    kind: 'gag',
    gag: idOf(gag) as number,
    target: gag.affectsNum === 'All' ? undefined : target.id,
  }));
}

/**
 * Builds one-turn lineups from the Combo Calculator's own kill lines, using
 * the same settings: the calculator's best lines for each Cog, a second Cog
 * for any spare Toons, and a group Lure that holds every other Cog while the
 * team knocks out one.
 */
export function calculatorLineups(
  state: BattleState,
  settings: PlannerSettings,
  exclude: ExcludeLevels,
): Action[][] {
  const living = state.cogs
    .filter((cog) => cog.hp > 0)
    .sort((a, b) => b.level - a.level || a.id - b.id);
  if (!living.length) return [];
  const blocked = (track: GagTrack) =>
    state.blockedTracks?.includes(track) ||
    state.boiler?.ordinance?.track === track;
  const enabledTracks = Object.fromEntries(
    battleGags.map(({ track }) => [
      track,
      settings.enabledTracks[track] !== false && !blocked(track),
    ]),
  ) as Record<GagTrack, boolean>;
  const everyone = state.toons.map((_, toon) => toon);
  const cache = new Map<string, FillToKillOption[]>();

  const killLines = (
    cog: CogState,
    currentGags: GagInfo[],
    toons: number[],
    lured: boolean,
  ) => {
    const key = `${cog.id}/${currentGags.map(({ name, isOrganic }) => `${name}${isOrganic ? '*' : ''}`).join(',')}/${toons.join(',')}/${lured}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const request: FillToKillRequest = {
      targetLevel: cog.level,
      targetHpOverride: cog.hp < calculateCogHealth(cog.level) ? cog.hp : null,
      isTargetAlreadyLured: lured,
      currentGags,
      availableGags: battleGags,
      maxToons: toons.length,
      excludeLevels: exclude,
      enabledTracks,
      sortMode: settings.sortMode,
      sortWeights: settings.sortWeights,
      gagConserveWeights: settings.gagConserveWeights,
      hideOverkillAdditions: settings.hideOverkillAdditions,
      conserveLevel7Gags: settings.conserveLevel7Gags,
      toonRestrictions: toons.map(
        (toon) => settings.toonRestrictions[toon] ?? 'none',
      ),
      organicTracks:
        settings.organicTracks &&
        toons.map((toon) => settings.organicTracks?.[toon] ?? ''),
      maxResults: LINES_PER_COG,
      maxGenerated: 3000,
      valueCosts: settings.valueCosts,
      rules: settings.rules ?? state.rules,
      toggles: { lureTrackMultiplier: settings.lureTrackMultiplier },
    };
    const lines = solveFillToKill(request).slice(0, LINES_PER_COG);
    cache.set(key, lines);
    return lines;
  };

  const lineups: Action[][] = [];
  const add = (actions: Action[]) =>
    lineups.push(
      state.toons.map(
        (_, toon) =>
          actions.find((action) => action.toon === toon) ?? {
            toon,
            kind: 'pass',
          },
      ),
    );

  // Group Lures any Toon can use, strongest first, in each organic form a Toon holds.
  const groupLures = battleGags
    .flatMap((gag, id) =>
      gag.track === 'Lure' && gag.affectsNum === 'All' && enabledTracks.Lure
        ? [false, true].flatMap((isOrganic) =>
            state.toons.some(
              (toon) =>
                toon.stock[id] > 0 && (toon.organic === 'Lure') === isOrganic,
            )
              ? [isOrganic ? { ...gag, isOrganic } : gag]
              : [],
          )
        : [],
    )
    .sort((a, b) => b.level - a.level)
    .slice(0, 3);

  for (const cog of living) {
    for (const line of killLines(cog, [], everyone, cog.lure > 0)) {
      const actions = assignToons(state, line.addedGags, everyone, cog);
      if (!actions) continue;
      add(actions);
      const spare = everyone.filter(
        (toon) => !actions.some((action) => action.toon === toon),
      );
      if (!spare.length) continue;
      for (const other of living) {
        if (other === cog) continue;
        const [next] = killLines(other, [], spare, other.lure > 0);
        const extra = next && assignToons(state, next.addedGags, spare, other);
        if (extra) add([...actions, ...extra]);
      }
    }

    // A single Cog already gets Lure lines above. With more, Lure holds the rest.
    if (living.length < 2 || cog.lure > 0) continue;
    for (const lure of groupLures) {
      for (const line of killLines(cog, [lure], everyone, false)) {
        const actions = assignToons(
          state,
          [lure, ...line.addedGags],
          everyone,
          cog,
        );
        if (!actions) continue;
        add(actions);
        // The group Lure holds every other Cog too, so spare Toons can knock one
        // out with lure-bonus Throw or Squirt, like two Whole Fruit Pies on a Lv. 7.
        const spare = everyone.filter(
          (toon) => !actions.some((action) => action.toon === toon),
        );
        if (!spare.length) continue;
        for (const other of living) {
          if (other === cog) continue;
          const [next] = killLines(other, [], spare, true);
          const extra =
            next && assignToons(state, next.addedGags, spare, other);
          if (extra) add([...actions, ...extra]);
        }
      }
    }
  }
  return lineups;
}
