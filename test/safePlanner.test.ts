import { afterEach, describe, expect, it } from 'vitest';
import {
  type Action,
  battleGags,
  type BoilerState,
  makeCog,
} from '../src/battle/model';
import {
  plannerSettingsFrom,
  toonsFromSettings,
} from '../src/battle/plannerSettings';
import {
  type QuickPlan,
  solveQuickBattle,
  threatWeight,
} from '../src/battle/solveQuickBattle';
import {
  type CalculatorSettings,
  defaultCalculatorSettings,
  getCalculatorSettings,
  resetCalculatorSettings,
  updateCalculatorSettings,
} from '../src/settings/calculatorSettings';

const gagIndex = (name: string) =>
  battleGags.findIndex((gag) => gag.name === name);
const settingsWith = (patch: Partial<CalculatorSettings> = {}) =>
  plannerSettingsFrom({ ...defaultCalculatorSettings(), ...patch });
const lineup = (...levels: number[]) =>
  levels.map((level, index) => makeCog(index + 1, level));
const gagsIn = (plan?: QuickPlan) =>
  (plan?.round.actions ?? []).flatMap((action) =>
    action.kind === 'gag' ? [{ action, gag: battleGags[action.gag] }] : [],
  );
const groupLures = (plan: QuickPlan) =>
  gagsIn(plan).filter(
    ({ gag }) => gag.track === 'Lure' && gag.affectsNum === 'All',
  );
// The calculator hides Lv. 6 Lure, Sound, Throw and Squirt and every Lv. 7 gag by default.
const usesHiddenGag = (plan: QuickPlan) =>
  gagsIn(plan).some(
    ({ gag }) =>
      gag.level === 7 ||
      (gag.level === 6 && !['Trap', 'Drop'].includes(gag.track)),
  );

afterEach(() => resetCalculatorSettings());

describe('shared calculator settings', () => {
  it('keeps one copy that both views read and write', () => {
    updateCalculatorSettings({ maxToons: 3 });
    expect(getCalculatorSettings().maxToons).toBe(3);
    resetCalculatorSettings();
    expect(getCalculatorSettings().maxToons).toBe(4);
  });

  it('builds planner Toons from the calculator settings', () => {
    const toons = toonsFromSettings(
      settingsWith({
        maxToons: 3,
        toonRestrictions: ['none', 'soundless', 'none', 'none'],
        organicEnabled: true,
        organicTracks: ['Throw', '', '', ''],
      }),
    );
    expect(toons).toHaveLength(3);
    expect(toons[0].organic).toBe('Throw');
    expect(toons[1].stock[gagIndex('Elephant Trunk')]).toBe(0);
    expect(toons[2].stock[gagIndex('Elephant Trunk')]).toBe(2);
    // Default exclusions: levels 1-3, level 7, and Lv. 6 except Trap and Drop.
    expect(toons[0].stock[gagIndex('Bugle')]).toBe(0);
    expect(toons[0].stock[gagIndex('Foghorn')]).toBe(0);
    expect(toons[0].stock[gagIndex('Opera Singer')]).toBe(0);
    expect(toons[0].stock[gagIndex('TNT')]).toBe(2);
    expect(toons[0].stock[gagIndex('Grand Piano')]).toBe(2);
  });

  it('ignores organic tracks while organic gags are off', () => {
    const toons = toonsFromSettings(
      settingsWith({ organicEnabled: false, organicTracks: ['Throw'] }),
    );
    expect(toons[0].organic).toBe('');
  });
});

describe('Safe & save strategy', () => {
  it('lures the line and knocks out what it can instead of spending Foghorns', () => {
    const cogs = lineup(12, 10, 9, 13);
    const plans = solveQuickBattle({ cogs }, 'safe', false, settingsWith());
    const { recommended, reliable } = plans;
    expect(groupLures(recommended).length).toBeGreaterThan(0);
    expect(usesHiddenGag(recommended)).toBe(false);
    expect(recommended.expectedKOs).toBeGreaterThanOrEqual(0.9);
    // Lure keeps nearly every Cog from attacking this turn.
    const fullThreat = cogs.reduce(
      (total, cog) => total + threatWeight(cog.level),
      0,
    );
    expect(recommended.exposure).toBeLessThan(fullThreat * 0.1);
    // Foghorns stay a labeled fallback, not the recommendation.
    expect(reliable?.escalated).toBe(true);
    expect(reliable?.clearChance).toBeGreaterThanOrEqual(0.9);
  });

  it('clears a low-level line with Sound when that is safe and cheap', () => {
    const { recommended } = solveQuickBattle(
      { cogs: lineup(8, 8, 8, 8) },
      'safe',
      false,
      settingsWith(),
    );
    expect(recommended.clearChance).toBeGreaterThanOrEqual(0.9);
    expect(gagsIn(recommended).every(({ gag }) => gag.track === 'Sound')).toBe(
      true,
    );
    expect(recommended.level6).toBe(0);
  });

  it('puts the knockout on the higher-level Cog and holds the other with Lure', () => {
    // Under both the Classic and the New battle rules.
    for (const battleRules of ['classic', 'updated'] as const) {
      const { recommended } = solveQuickBattle(
        { cogs: lineup(13, 9) },
        'safe',
        false,
        settingsWith({ battleRules }),
      );
      expect(recommended.koChances[0]).toBeGreaterThan(0.8);
      expect(recommended.koChances[0]).toBeGreaterThan(
        recommended.koChances[1],
      );
      expect(groupLures(recommended).length).toBeGreaterThan(0);
    }
  });

  it('knocks out one of four Lv. 12 Cogs while Lure holds the rest', () => {
    const { recommended } = solveQuickBattle(
      { cogs: lineup(12, 12, 12, 12) },
      'safe',
      false,
      settingsWith(),
    );
    expect(groupLures(recommended).length).toBeGreaterThan(0);
    expect(usesHiddenGag(recommended)).toBe(false);
    expect(
      recommended.koChances.filter((chance) => chance > 0.8),
    ).toHaveLength(1);
  });

  it('clears four Lv. 10 Cogs with 3 Elephant Trunks and a Foghorn once Lv. 6 Sound is allowed', () => {
    const solve = (level6ByTrack: Record<string, boolean>) =>
      solveQuickBattle(
        { cogs: lineup(10, 10, 10, 10) },
        'safe',
        false,
        settingsWith({
          excludeLevels: { low1to3: true, level7: true, level6ByTrack },
        }),
      ).recommended;
    const defaults = solve({ Lure: true, Sound: true, Throw: true, Squirt: true });
    expect(gagsIn(defaults).some(({ gag }) => gag.name === 'Foghorn')).toBe(
      false,
    );
    const soundAllowed = solve({ Lure: true, Throw: true, Squirt: true });
    expect(
      gagsIn(soundAllowed)
        .map(({ gag }) => gag.name)
        .sort(),
    ).toEqual(['Elephant Trunk', 'Elephant Trunk', 'Elephant Trunk', 'Foghorn']);
    expect(soundAllowed.clearChance).toBeGreaterThanOrEqual(0.9);
  });

  it('saves Lv. 6 Sound, Throw and Squirt for the Boiler even when the calculator allows them', () => {
    const settings = settingsWith({
      excludeLevels: { low1to3: true, level7: true, level6ByTrack: {} },
    });
    const { recommended } = solveQuickBattle(
      { cogs: lineup(12, 10, 9, 13) },
      'safe',
      false,
      settings,
    );
    expect(
      gagsIn(recommended).some(
        ({ gag }) =>
          gag.level === 6 && ['Sound', 'Throw', 'Squirt'].includes(gag.track),
      ),
    ).toBe(false);
  });

  it('opens Lv. 6 boss gags for a Fired Up Boiler and aims them at it', () => {
    const boiler: BoilerState = {
      tier: 2,
      hp: 4500,
      phase: 'Fired Up',
      turns: 2,
    };
    const { recommended } = solveQuickBattle(
      { cogs: [], boiler },
      'safe',
      false,
      settingsWith(),
    );
    expect(recommended.expectedBossDamage).toBeGreaterThan(0);
    expect(gagsIn(recommended).some(({ gag }) => gag.level === 6)).toBe(true);
    expect(recommended.reserved).toBe(0);
    expect(
      gagsIn(recommended).every(
        ({ action, gag }) =>
          action.target === 'boiler' || gag.affectsNum === 'All',
      ),
    ).toBe(true);
  });
});

describe('planner follows the calculator Toons', () => {
  it('never gives a Toon the track it is missing', () => {
    const plans = solveQuickBattle(
      { cogs: lineup(8, 8, 8, 8) },
      'safe',
      false,
      settingsWith({
        toonRestrictions: ['soundless', 'soundless', 'soundless', 'none'],
      }),
    );
    for (const plan of [plans.recommended, plans.conserve, plans.reliable]) {
      for (const { action, gag } of gagsIn(plan)) {
        if (gag.track === 'Sound') expect(action.toon).toBe(3);
      }
    }
  });

  it('plans for the calculator Toon count', () => {
    const { recommended } = solveQuickBattle(
      { cogs: lineup(10, 10) },
      'safe',
      false,
      settingsWith({ maxToons: 2 }),
    );
    expect(recommended.round.actions).toHaveLength(2);
    expect(
      recommended.round.actions.every((action: Action) => action.toon < 2),
    ).toBe(true);
  });

  it('counts an organic track only for the Toon that has it', () => {
    // Only Throw is on. A Whole Cream Pie (40) misses a 42 HP Cog's KO unless it is organic (44).
    const throwOnly = Object.fromEntries(
      Object.keys(defaultCalculatorSettings().enabledTracks).map((track) => [
        track,
        track === 'Throw',
      ]),
    ) as CalculatorSettings['enabledTracks'];
    const solve = (organic: boolean) =>
      solveQuickBattle(
        { cogs: lineup(5) },
        'safe',
        false,
        settingsWith({
          maxToons: 1,
          enabledTracks: throwOnly,
          organicEnabled: organic,
          organicTracks: ['Throw'],
        }),
      ).recommended;
    expect(solve(true).clearChance).toBeGreaterThan(0.9);
    expect(solve(false).clearChance).toBe(0);
  });
});
