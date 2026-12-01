import { expect, it, vi } from 'vitest';
import { GAGS } from '../src/data/gagsInfo';
import {
  DEFAULT_GAG_CONSERVE_WEIGHTS,
  DEFAULT_SORT_WEIGHTS,
} from '../src/utils/defaultSettings';
import type {
  FillToKillOption,
  FillToKillRequest,
} from '../src/utils/fillToKillOptionsWorker';
import { solveFillToKill } from '../src/utils/fillToKill';

it('leaves three slots for finishers when Lure triggers a prior-turn Trap', () => {
  const request = {
    targetLevel: 16,
    currentGags: [GAGS.TenDollarBill],
    availableGags: [GAGS.WholeCreamPie],
    maxToons: 4,
    existingTrap: GAGS.TNT,
    rules: 'updated',
    sortMode: 'value',
  } satisfies FillToKillRequest;

  const [option] = solveFillToKill(request);
  expect(option.addedGags).toEqual(Array(3).fill(GAGS.WholeCreamPie));
  expect(option.totalDamage).toBe(324);
  expect(option.accuracy).toBeCloseTo(0.816);
  expect(option.valueScore?.expectedDamage).toBeCloseTo(
    0.85 * (0.96 * 320 + 0.04 * 180) + 0.15 * 0.7 * 144,
  );
  expect(solveFillToKill({ ...request, existingTrap: undefined })).toEqual([]);
});

it('conserves Operas while keeping useful two-Opera finishers in the results', async () => {
  const addEventListener = vi.fn<
    (name: 'message', handler: (event: { data: FillToKillRequest }) => void) => void
  >();
  const postMessage = vi.fn<(result: { options: FillToKillOption[] }) => void>();
  vi.stubGlobal('self', { addEventListener, postMessage });

  try {
    await import('../src/utils/fillToKillOptionsWorker');
    const solve = addEventListener.mock.calls[0][1];
    const request = {
      targetLevel: 14,
      availableGags: Object.values(GAGS),
      currentGags: [],
      maxToons: 4,
      maxResults: 30,
      maxGenerated: 50000,
      sortMode: 'weighted',
      sortWeights: DEFAULT_SORT_WEIGHTS,
      gagConserveWeights: DEFAULT_GAG_CONSERVE_WEIGHTS,
      hideOverkillAdditions: true,
      toggles: { lureTrackMultiplier: 0.5 },
    } satisfies FillToKillRequest;

    for (const low1to3 of [true, false]) {
      const excludeLevels = { low1to3, level7: false };
      const findExactKill = (conserveLevel7Gags: boolean) => {
        solve({ data: { ...request, excludeLevels, conserveLevel7Gags } });
        return postMessage.mock.lastCall?.[0].options.find(
          (option) => option.addedGags.map((gag) => gag.name).join(',') ===
            'Elephant Trunk,Foghorn,Foghorn,Opera Singer',
        );
      };

      expect(findExactKill(false)).toBeUndefined();
      expect(findExactKill(true)).toMatchObject({ totalDamage: 254, accuracy: 0.95 });

      solve({
        data: { ...request, excludeLevels, targetLevel: 16, conserveLevel7Gags: true },
      });
      expect(postMessage.mock.lastCall?.[0].options).toContainEqual(
        expect.objectContaining({
          addedGags: [GAGS.Foghorn, GAGS.Foghorn, GAGS.OperaSinger, GAGS.OperaSinger],
          totalDamage: 336,
          accuracy: 0.95,
        }),
      );

      // Under the New rules Lv. 16 Cogs have -65 defense, so Sound rolls 95 + 60 - 65 = 90.
      solve({
        data: { ...request, excludeLevels, targetLevel: 16, conserveLevel7Gags: true, rules: 'updated' },
      });
      expect(postMessage.mock.lastCall?.[0].options).toContainEqual(
        expect.objectContaining({
          addedGags: [GAGS.Foghorn, GAGS.Foghorn, GAGS.OperaSinger, GAGS.OperaSinger],
          totalDamage: 336,
          accuracy: 0.9,
        }),
      );
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it('shows one-gag level 7 finishers for the Level 11 organic Opera setup', async () => {
  vi.resetModules();
  const addEventListener = vi.fn<
    (name: 'message', handler: (event: { data: FillToKillRequest }) => void) => void
  >();
  const postMessage = vi.fn<(result: { options: FillToKillOption[] }) => void>();
  vi.stubGlobal('self', { addEventListener, postMessage });

  try {
    await import('../src/utils/fillToKillOptionsWorker');
    const solve = addEventListener.mock.calls[0][1];
    const request = {
      targetLevel: 11,
      availableGags: Object.values(GAGS),
      currentGags: [{ ...GAGS.OperaSinger, isOrganic: true }],
      maxToons: 4,
      maxResults: 30,
      maxGenerated: 50000,
      sortMode: 'weighted',
      sortWeights: DEFAULT_SORT_WEIGHTS,
      gagConserveWeights: DEFAULT_GAG_CONSERVE_WEIGHTS,
      hideOverkillAdditions: true,
      excludeLevels: { low1to3: true, level7: false },
      toggles: { lureTrackMultiplier: 0.5 },
    } satisfies FillToKillRequest;

    solve({ data: request });
    const options = postMessage.mock.lastCall?.[0].options;
    expect(options).toHaveLength(30);
    expect(options).toEqual(expect.arrayContaining([
      expect.objectContaining({ addedGags: [GAGS.Foghorn], totalDamage: 179, accuracy: 0.95 }),
      expect.objectContaining({ addedGags: [GAGS.OperaSinger], totalDamage: 227, accuracy: 0.95 }),
      expect.objectContaining({ addedGags: [GAGS.WeddingCake], totalDamage: 219 }),
      expect.objectContaining({ addedGags: [GAGS.Geyser], totalDamage: 204 }),
      expect.objectContaining({ addedGags: [GAGS.Toontanic] }),
    ]));

    solve({ data: { ...request, excludeLevels: { low1to3: true, level7: true } } });
    expect(postMessage.mock.lastCall?.[0].options.every(
      ({ addedGags }) => addedGags.every(({ level }) => level !== 7),
    )).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('fits organic and regular gags into distinct available Toon slots', async () => {
  vi.resetModules();
  const addEventListener = vi.fn<
    (name: 'message', handler: (event: { data: FillToKillRequest }) => void) => void
  >();
  const postMessage = vi.fn<(result: { options: FillToKillOption[] }) => void>();
  vi.stubGlobal('self', { addEventListener, postMessage });

  try {
    await import('../src/utils/fillToKillOptionsWorker');
    const handleRequest = addEventListener.mock.calls[0][1];
    const solve = (request: FillToKillRequest) => {
      handleRequest({ data: request });
      return postMessage.mock.lastCall?.[0].options;
    };
    const organicFoghorn = { ...GAGS.Foghorn, isOrganic: true };
    const soundRequest = {
      targetLevel: 15,
      targetHpOverride: 258,
      availableGags: [GAGS.Foghorn],
      currentGags: [organicFoghorn],
      maxToons: 4,
      organicTracks: ['Sound', 'Sound', 'Sound', ''],
      hideOverkillAdditions: true,
    } satisfies FillToKillRequest;

    expect(solve(soundRequest)).toMatchObject([
      { addedGags: [GAGS.Foghorn, organicFoghorn, organicFoghorn], totalDamage: 258 },
    ]);
    expect(solve({ ...soundRequest, targetHpOverride: 259 })).toEqual([]);
    expect(solve({ ...soundRequest, organicTracks: ['Sound', 'Sound', 'Sound', 'Sound'] }))
      .toMatchObject([{ addedGags: [organicFoghorn, organicFoghorn, organicFoghorn], totalDamage: 264 }]);
    expect(solve({
      ...soundRequest,
      currentGags: [GAGS.Foghorn],
      organicTracks: ['Sound', 'Sound', 'Sound', 'Sound'],
      targetHpOverride: 100,
    })).toMatchObject([{ addedGags: [organicFoghorn] }]);

    const safeRequest = {
      targetLevel: 9,
      currentGags: [{ ...GAGS.Safe, isOrganic: true }],
      availableGags: [GAGS.Safe, GAGS.FireHose, GAGS.ElephantTrunk, GAGS.Foghorn],
      maxToons: 4,
      organicTracks: ['', '', '', ''],
      excludeLevels: { low1to3: true, level7: true, level6ByTrack: { Sound: true } },
    } satisfies FillToKillRequest;
    expect(solve(safeRequest)).toContainEqual(expect.objectContaining({
      addedGags: [GAGS.FireHose],
      totalDamage: 111,
    }));
    const mixedOrganicOptions = solve({
      ...safeRequest,
      organicTracks: ['Sound', '', '', ''],
      targetHpOverride: 103,
      maxResults: 50,
    });
    expect(mixedOrganicOptions).toContainEqual(expect.objectContaining({
      addedGags: [{ ...GAGS.ElephantTrunk, isOrganic: true }],
    }));
    expect(mixedOrganicOptions?.flatMap(({ addedGags }) => addedGags)).not.toContainEqual(
      expect.objectContaining({ track: 'Drop', isOrganic: true }),
    );
    expect(solve({ ...soundRequest, organicTracks: undefined, currentGags: [], targetHpOverride: 50 }))
      .toMatchObject([{ addedGags: [GAGS.Foghorn], totalDamage: 50 }]);

    expect(solve({
      targetLevel: 12,
      availableGags: Object.values(GAGS),
      currentGags: [],
      maxToons: 4,
      organicTracks: ['Sound', 'Sound', 'Sound', 'Sound'],
      excludeLevels: { low1to3: true, level7: false },
      hideOverkillAdditions: true,
      sortMode: 'weighted',
      maxGenerated: 50000,
    })).toContainEqual(expect.objectContaining({
      addedGags: [organicFoghorn, organicFoghorn, organicFoghorn],
      totalDamage: 198,
      accuracy: 0.95,
    }));

    const dropRequest = {
      ...soundRequest,
      targetHpOverride: 150,
      availableGags: [GAGS.GrandPiano],
      maxToons: 2,
      organicTracks: ['Sound', ''],
    } satisfies FillToKillRequest;
    expect(solve(dropRequest)).toMatchObject([{ addedGags: [GAGS.GrandPiano] }]);
    expect(solve({ ...dropRequest, toonRestrictions: ['none', 'dropless'] })).toEqual([]);
    expect(solve({ ...dropRequest, toonRestrictions: ['soundless', 'none'] }))
      .toMatchObject([{ addedGags: [GAGS.GrandPiano] }]);
    expect(solve({ ...dropRequest, toonRestrictions: ['soundless', 'soundless'] })).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('requires the fewest organic gags at equal displayed KO chance and keeps different chances', async () => {
  vi.resetModules();
  const addEventListener = vi.fn<
    (name: 'message', handler: (event: { data: FillToKillRequest }) => void) => void
  >();
  const postMessage = vi.fn<(result: { options: FillToKillOption[] }) => void>();
  vi.stubGlobal('self', { addEventListener, postMessage });

  try {
    await import('../src/utils/fillToKillOptionsWorker');
    const handleRequest = addEventListener.mock.calls[0][1];
    const solve = (request: FillToKillRequest) => {
      handleRequest({ data: request });
      return postMessage.mock.lastCall?.[0].options ?? [];
    };
    const pieRequest = {
      targetLevel: 9,
      availableGags: [GAGS.WholeFruitPie, GAGS.SeltzerBottle],
      currentGags: [],
      maxToons: 4,
      organicTracks: ['Throw', '', '', ''],
    } satisfies FillToKillRequest;
    const pieLine = (options: FillToKillOption[]) => options.filter(({ addedGags }) =>
      addedGags.length === 4 &&
      addedGags.filter(({ name }) => name === GAGS.WholeFruitPie.name).length === 3,
    );

    for (const hideOverkillAdditions of [false, true]) {
      const settings = { ...pieRequest, hideOverkillAdditions };
      const regular = pieLine(solve({ ...settings, targetHpOverride: 110 }));
      expect(regular).toHaveLength(1);
      expect(regular[0].totalDamage).toBe(119);
      expect(regular[0].addedGags.every(({ isOrganic }) => !isOrganic)).toBe(true);

      const boosted = pieLine(solve({ ...settings, targetHpOverride: 120 }));
      expect(boosted).toHaveLength(1);
      expect(boosted[0].totalDamage).toBe(122);
      expect(boosted[0].addedGags.filter(({ isOrganic }) => isOrganic)).toHaveLength(1);
    }

    const regular = pieLine(solve({ ...pieRequest, organicTracks: [] }));
    expect(regular).toHaveLength(1);
    expect(regular[0].totalDamage).toBe(119);

    const accuracyVariants = solve({
      targetLevel: 20,
      targetHpOverride: 110,
      availableGags: [GAGS.Foghorn, GAGS.BirthdayCake],
      currentGags: [],
      maxToons: 2,
      organicTracks: ['Throw', ''],
    }).filter(({ addedGags }) =>
      addedGags.some(({ name }) => name === GAGS.Foghorn.name) &&
      addedGags.some(({ name }) => name === GAGS.BirthdayCake.name),
    );
    expect(accuracyVariants.map(({ addedGags, accuracy }) => ({
      organic: addedGags.some(({ isOrganic }) => isOrganic),
      chance: (accuracy * 100).toFixed(1),
    }))).toEqual(expect.arrayContaining([
      { organic: false, chance: '85.5' },
      { organic: true, chance: '92.5' },
    ]));
    expect(accuracyVariants).toHaveLength(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
