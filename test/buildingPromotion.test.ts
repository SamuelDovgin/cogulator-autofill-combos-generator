import { describe, expect, it } from 'vitest';

import {
  buildingPayouts,
  floorMultiplier,
  type InvaderTier,
  NEIGHBORHOOD_GROUPS,
  pointsForCog,
  streetPointsPerCog,
  streetsForDepartment,
  tallBuildingStreet,
} from '../src/utils/buildingPromotion';

const group = (label: string) => {
  const found = NEIGHBORHOOD_GROUPS.find((entry) => entry.label === label);
  if (!found) throw new Error(`Missing neighborhood group ${label}`);
  return found;
};

const heights = (label: string, invaderTier?: InvaderTier) =>
  buildingPayouts(group(label), { invaderTier })
    .filter(({ typical }) => typical)
    .map(({ floors }) => floors);

describe('pointsForCog', () => {
  it('pays half the Cog level, rounded half up', () => {
    expect([1, 4, 5, 9, 12].map((level) => pointsForCog(level))).toEqual([
      1, 2, 3, 5, 6,
    ]);
  });

  it('rounds again after the floor multiplier', () => {
    expect(pointsForCog(9, floorMultiplier(1))).toBe(8);
    expect(pointsForCog(12, floorMultiplier(4))).toBe(18);
  });
});

describe('floorMultiplier', () => {
  it('matches the wiki multipliers for floors 1–5', () => {
    expect([0, 1, 2, 3, 4].map(floorMultiplier)).toEqual([1, 1.5, 2, 2.5, 3]);
  });
});

describe('streetPointsPerCog', () => {
  it('uses each neighborhood street level range', () => {
    expect(streetPointsPerCog(group('TTC'))).toEqual([1, 2]);
    expect(streetPointsPerCog(group('DD·DG·MML'))).toEqual([1, 3]);
    expect(streetPointsPerCog(group('DDL'))).toEqual([3, 5]);
  });

  it('doubles invaders and clamps them to their own level range', () => {
    expect(streetPointsPerCog(group('TTC'), { invaderTier: 8 })).toEqual([
      8, 8,
    ]);
    expect(streetPointsPerCog(group('DDL'), { invaderTier: 8 })).toEqual([
      8, 10,
    ]);
    expect(streetPointsPerCog(group('DDL'), { invaderTier: 1 })).toEqual([
      6, 6,
    ]);
  });
});

describe('buildingPayouts', () => {
  it('only lists building heights each area can raise', () => {
    expect(heights('TTC')).toEqual([1, 2, 3]);
    expect(heights('DD·DG·MML')).toEqual([1, 2, 3, 4]);
    expect(heights('Brrrgh')).toEqual([2, 3, 4, 5]);
    expect(heights('DDL')).toEqual([3, 4, 5]);
    expect(heights('DDL', 8)).toEqual([3, 4, 5]);
  });

  it('keeps the typical full-building ranges stable', () => {
    const typical = (label: string, floors: number, invaderTier?: InvaderTier) =>
      buildingPayouts(group(label), { invaderTier })[floors - 1].typical;

    expect(typical('TTC', 1)).toEqual([7, 9]);
    expect(typical('DD·DG·MML', 4)).toEqual([61, 86]);
    expect(typical('DDL', 5)).toEqual([123, 280]);
    expect(typical('DDL', 5, 8)).toEqual([245, 555]);
    expect(typical('TTC', 1, 8)).toEqual([24, 48]);
  });

  it('pays at least the normal amount during any invasion', () => {
    for (const area of NEIGHBORHOOD_GROUPS) {
      const normal = buildingPayouts(area);
      for (const tier of [1, 2, 3, 4, 5, 6, 7, 8] as const) {
        buildingPayouts(area, { invaderTier: tier }).forEach(
          ({ typical }, index) => {
            const base = normal[index].typical;
            if (!typical || !base) return;
            expect(typical[0]).toBeGreaterThanOrEqual(base[0]);
            expect(typical[1]).toBeGreaterThanOrEqual(base[1]);
          },
        );
      }
    }
  });

  it('pays more for taller buildings', () => {
    for (const area of NEIGHBORHOOD_GROUPS) {
      const ranges = buildingPayouts(area).flatMap(({ typical }) =>
        typical ? [typical] : [],
      );
      ranges.slice(1).forEach((range, index) => {
        expect(range[0]).toBeGreaterThan(ranges[index][0]);
        expect(range[1]).toBeGreaterThan(ranges[index][1]);
      });
    }
  });
});

describe('department streets', () => {
  it('lists the streets with the largest share first', () => {
    expect(streetsForDepartment('sellbot').map(({ name }) => name)).toEqual([
      'Oak Street',
      'Elm Street',
      'Alto Avenue',
    ]);
  });

  it('finds where each department raises 5-story buildings', () => {
    expect(tallBuildingStreet('sellbot').name).toBe('Sleet Street');
    expect(tallBuildingStreet('cashbot').name).toBe('Pajama Place');
    expect(tallBuildingStreet('lawbot').name).toBe('Polar Place');
    expect(tallBuildingStreet('bossbot').name).toBe('Walrus Way');
  });
});
