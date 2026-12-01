/**
 * Promotion points (Merits, Cogbucks, Jury Notices, Stock Options) from street
 * Cogs and Cog Buildings.
 *
 * Building difficulty, floor multipliers and street Cog levels come from the
 * Toontown Rewritten Wiki (Cog Building and Street pages). The per-Cog payout,
 * per-floor level pools and the invasion rules follow the Toontown source that
 * Toontown Rewritten is built on, so every number here is an estimate:
 *   - a Cog pays half its level, rounded;
 *   - building floors pay 1×, 1.5×, 2×, 2.5× and 3×;
 *   - an invasion doubles the payout, replaces building Cogs with the invader
 *     and clamps their levels to the invader's own range.
 */

export type Department = 'sellbot' | 'cashbot' | 'lawbot' | 'bossbot';

interface BuildingDifficulty {
  floors: readonly [number, number];
  cogLevels: readonly [number, number];
  bossLevel: number;
  /** Sum of Cog levels on a floor before that floor's multiplier. */
  levelPool: readonly [number, number];
  levelPoolMultipliers: readonly number[];
}

/** Indexed by difficulty, which equals the level of the Cog that took over. */
const BUILDING_DIFFICULTIES: Record<number, BuildingDifficulty> = {
  1: {
    floors: [1, 1],
    cogLevels: [1, 3],
    bossLevel: 4,
    levelPool: [8, 10],
    levelPoolMultipliers: [1],
  },
  2: {
    floors: [1, 2],
    cogLevels: [2, 4],
    bossLevel: 5,
    levelPool: [8, 10],
    levelPoolMultipliers: [1, 1.2],
  },
  3: {
    floors: [1, 3],
    cogLevels: [3, 5],
    bossLevel: 6,
    levelPool: [8, 10],
    levelPoolMultipliers: [1, 1.3, 1.6],
  },
  4: {
    floors: [2, 3],
    cogLevels: [4, 6],
    bossLevel: 7,
    levelPool: [8, 10],
    levelPoolMultipliers: [1, 1.4, 1.8],
  },
  5: {
    floors: [2, 4],
    cogLevels: [5, 7],
    bossLevel: 8,
    levelPool: [8, 10],
    levelPoolMultipliers: [1, 1.6, 1.8, 2],
  },
  6: {
    floors: [3, 4],
    cogLevels: [6, 8],
    bossLevel: 9,
    levelPool: [10, 12],
    levelPoolMultipliers: [1, 1.6, 2, 2.4],
  },
  7: {
    floors: [3, 5],
    cogLevels: [7, 9],
    bossLevel: 10,
    levelPool: [10, 14],
    levelPoolMultipliers: [1, 1.6, 1.8, 2.2, 2.4],
  },
  8: {
    floors: [4, 5],
    cogLevels: [8, 10],
    bossLevel: 11,
    levelPool: [12, 16],
    levelPoolMultipliers: [1, 1.8, 2.4, 3, 3.2],
  },
  9: {
    floors: [5, 5],
    cogLevels: [9, 11],
    bossLevel: 12,
    levelPool: [14, 20],
    levelPoolMultipliers: [1.4, 1.8, 2.6, 3.4, 4],
  },
};

export const MAX_BUILDING_FLOORS = 5;

interface Street {
  name: string;
  /** Inclusive street Cog level range. */
  levels: readonly [number, number];
  /** Percent of the street's Cogs in each department. */
  departments: Readonly<Record<Department, number>>;
}

export interface NeighborhoodGroup {
  /** Short label for the table. */
  label: string;
  /** Full neighborhood names, for tooltips and screen readers. */
  name: string;
  streets: readonly (Street & { neighborhood: string })[];
}

function streets(
  neighborhood: string,
  list: readonly Street[],
): (Street & { neighborhood: string })[] {
  return list.map((street) => ({ ...street, neighborhood }));
}

/**
 * Donald's Dock, Daisy Gardens and Minnie's Melodyland share the same Cog
 * levels (one 2–4 street and two 3–6 streets), so their payouts match.
 */
export const NEIGHBORHOOD_GROUPS: readonly NeighborhoodGroup[] = [
  {
    label: 'TTC',
    name: 'Toontown Central',
    streets: streets('TTC', [
      {
        name: 'Silly Street',
        levels: [1, 3],
        departments: { bossbot: 25, lawbot: 25, cashbot: 25, sellbot: 25 },
      },
      {
        name: 'Loopy Lane',
        levels: [1, 3],
        departments: { bossbot: 10, lawbot: 70, cashbot: 10, sellbot: 10 },
      },
      {
        name: 'Punchline Place',
        levels: [1, 3],
        departments: { bossbot: 10, lawbot: 10, cashbot: 40, sellbot: 40 },
      },
    ]),
  },
  {
    label: 'DD·DG·MML',
    name: "Donald's Dock, Daisy Gardens and Minnie's Melodyland",
    streets: [
      ...streets('DD', [
        {
          name: 'Barnacle Boulevard',
          levels: [2, 4],
          departments: { bossbot: 90, lawbot: 10, cashbot: 0, sellbot: 0 },
        },
        {
          name: 'Seaweed Street',
          levels: [3, 6],
          departments: { bossbot: 0, lawbot: 0, cashbot: 90, sellbot: 10 },
        },
        {
          name: 'Lighthouse Lane',
          levels: [3, 6],
          departments: { bossbot: 40, lawbot: 40, cashbot: 10, sellbot: 10 },
        },
      ]),
      ...streets('DG', [
        {
          name: 'Elm Street',
          levels: [2, 4],
          departments: { bossbot: 0, lawbot: 20, cashbot: 10, sellbot: 70 },
        },
        {
          name: 'Maple Street',
          levels: [3, 6],
          departments: { bossbot: 10, lawbot: 70, cashbot: 0, sellbot: 20 },
        },
        {
          name: 'Oak Street',
          levels: [3, 6],
          departments: { bossbot: 5, lawbot: 5, cashbot: 5, sellbot: 85 },
        },
      ]),
      ...streets('MML', [
        {
          name: 'Alto Avenue',
          levels: [2, 4],
          departments: { bossbot: 0, lawbot: 0, cashbot: 50, sellbot: 50 },
        },
        {
          name: 'Baritone Boulevard',
          levels: [3, 6],
          departments: { bossbot: 0, lawbot: 0, cashbot: 90, sellbot: 10 },
        },
        {
          name: 'Tenor Terrace',
          levels: [3, 6],
          departments: { bossbot: 50, lawbot: 50, cashbot: 0, sellbot: 0 },
        },
      ]),
    ],
  },
  {
    label: 'Brrrgh',
    name: 'The Brrrgh',
    streets: streets('Brrrgh', [
      {
        name: 'Walrus Way',
        levels: [5, 7],
        departments: { bossbot: 90, lawbot: 10, cashbot: 0, sellbot: 0 },
      },
      {
        name: 'Sleet Street',
        levels: [5, 7],
        departments: { bossbot: 10, lawbot: 20, cashbot: 30, sellbot: 40 },
      },
      {
        name: 'Polar Place',
        levels: [7, 9],
        departments: { bossbot: 5, lawbot: 85, cashbot: 5, sellbot: 5 },
      },
    ]),
  },
  {
    label: 'DDL',
    name: "Donald's Dreamland",
    streets: streets('DDL', [
      {
        name: 'Lullaby Lane',
        levels: [6, 9],
        departments: { bossbot: 25, lawbot: 25, cashbot: 25, sellbot: 25 },
      },
      {
        name: 'Pajama Place',
        levels: [6, 9],
        departments: { bossbot: 5, lawbot: 5, cashbot: 85, sellbot: 5 },
      },
    ]),
  },
];

/** An invading Cog's tier: a tier-t Cog appears at levels t through t + 4. */
export type InvaderTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface PayoutOptions {
  /** Tier of the invading Cog, if an invasion is running. */
  invaderTier?: InvaderTier;
}

/** Inclusive range of promotion points. */
export type PointRange = readonly [number, number];

function invaderLevel(level: number, tier?: InvaderTier) {
  return tier === undefined ? level : Math.min(Math.max(level, tier), tier + 4);
}

/** Points for one Cog, rounded the way the game rounds them. */
export function pointsForCog(level: number, multiplier = 1) {
  return Math.round(Math.round(level * 0.5) * multiplier);
}

/** Building floors pay 1×, 1.5×, 2×, 2.5× and 3×. */
export function floorMultiplier(floorIndex: number) {
  return 1 + floorIndex * 0.5;
}

function levelRange([low, high]: readonly [number, number]) {
  return Array.from({ length: high - low + 1 }, (_, index) => low + index);
}

/** Per-Cog payout range for a neighborhood's street Cogs. */
export function streetPointsPerCog(
  group: NeighborhoodGroup,
  { invaderTier }: PayoutOptions = {},
): PointRange {
  const multiplier = invaderTier === undefined ? 1 : 2;
  const points = group.streets.flatMap(({ levels }) =>
    levelRange(levels).map((level) =>
      pointsForCog(invaderLevel(level, invaderTier), multiplier),
    ),
  );
  return [Math.min(...points), Math.max(...points)];
}

/** Probability of each point total, indexed by points. */
type Distribution = number[];

function shift(distribution: Distribution, points: number): Distribution {
  return [...Array<number>(points).fill(0), ...distribution];
}

function mix(distributions: readonly Distribution[]): Distribution {
  const length = Math.max(...distributions.map((entry) => entry.length));
  const mixed = Array<number>(length).fill(0);
  for (const distribution of distributions) {
    distribution.forEach((probability, points) => {
      mixed[points] += probability / distributions.length;
    });
  }
  return mixed;
}

function convolve(a: Distribution, b: Distribution): Distribution {
  const result = Array<number>(a.length + b.length - 1).fill(0);
  a.forEach((pa, i) => {
    if (pa === 0) return;
    b.forEach((pb, j) => {
      result[i + j] += pa * pb;
    });
  });
  return result;
}

function quantile(distribution: Distribution, q: number) {
  let cumulative = 0;
  for (let points = 0; points < distribution.length; points++) {
    cumulative += distribution[points];
    if (cumulative >= q - 1e-9) return points;
  }
  return distribution.length - 1;
}

/**
 * A floor draws a level pool, then adds Cogs of random level until the pool
 * runs out. The top floor also gets the boss. Cog count never changes during
 * an invasion; only the levels are clamped to the invader's range.
 */
function floorDistribution(
  difficulty: BuildingDifficulty,
  floorIndex: number,
  isTopFloor: boolean,
  points: (level: number) => number,
): Distribution {
  const [minLevel, maxLevel] = difficulty.cogLevels;
  const memo = new Map<number, Distribution>();
  const remaining = (pool: number): Distribution => {
    if (pool < minLevel) return [1];
    const cached = memo.get(pool);
    if (cached) return cached;
    const choices = levelRange([minLevel, Math.min(pool, maxLevel)]).map(
      (level) => shift(remaining(pool - level), points(level)),
    );
    const result = mix(choices);
    memo.set(pool, result);
    return result;
  };

  const poolMultiplier = difficulty.levelPoolMultipliers[floorIndex];
  const pools = levelRange([
    Math.trunc(difficulty.levelPool[0] * poolMultiplier),
    Math.trunc(difficulty.levelPool[1] * poolMultiplier),
  ]);
  const floor = mix(pools.map(remaining));
  return isTopFloor ? shift(floor, points(difficulty.bossLevel)) : floor;
}

function buildingDistribution(
  level: number,
  floors: number,
  { invaderTier }: PayoutOptions,
): Distribution {
  const difficulty = BUILDING_DIFFICULTIES[level];
  const invasionMultiplier = invaderTier === undefined ? 1 : 2;
  let total: Distribution = [1];
  for (let floorIndex = 0; floorIndex < floors; floorIndex++) {
    const multiplier = floorMultiplier(floorIndex) * invasionMultiplier;
    const floor = floorDistribution(
      difficulty,
      floorIndex,
      floorIndex === floors - 1,
      (cogLevel) =>
        pointsForCog(invaderLevel(cogLevel, invaderTier), multiplier),
    );
    total = convolve(total, floor);
  }
  return total;
}

/**
 * Takeover Cog levels on a street that can make a building this tall. Each
 * street/level pair is equally likely, as in the game's building planner.
 */
function takeoverLevels(group: NeighborhoodGroup, floors: number) {
  return group.streets.flatMap(({ levels }) =>
    levelRange(levels).filter((level) => {
      const [minFloors, maxFloors] = BUILDING_DIFFICULTIES[level].floors;
      return floors >= minFloors && floors <= maxFloors;
    }),
  );
}

export interface BuildingPayout {
  floors: number;
  /** Middle 80% of full-building payouts, or null if the area has none this tall. */
  typical: PointRange | null;
}

const TYPICAL_LOW = 0.1;
const TYPICAL_HIGH = 0.9;

const payoutCache = new Map<string, BuildingPayout[]>();

/** Typical points per Toon for clearing a whole building, by floor count. */
export function buildingPayouts(
  group: NeighborhoodGroup,
  options: PayoutOptions = {},
): BuildingPayout[] {
  const key = `${group.label}:${options.invaderTier ?? 0}`;
  const cached = payoutCache.get(key);
  if (cached) return cached;

  const distributions = new Map<number, Distribution>();
  const forLevel = (level: number, floors: number) => {
    const distributionKey = level * 10 + floors;
    let distribution = distributions.get(distributionKey);
    if (!distribution) {
      distribution = buildingDistribution(level, floors, options);
      distributions.set(distributionKey, distribution);
    }
    return distribution;
  };

  const payouts = levelRange([1, MAX_BUILDING_FLOORS]).map((floors) => {
    const levels = takeoverLevels(group, floors);
    if (levels.length === 0) return { floors, typical: null };
    const distribution = mix(levels.map((level) => forLevel(level, floors)));
    return {
      floors,
      typical: [
        quantile(distribution, TYPICAL_LOW),
        quantile(distribution, TYPICAL_HIGH),
      ] as const,
    };
  });
  payoutCache.set(key, payouts);
  return payouts;
}

const allStreets = NEIGHBORHOOD_GROUPS.flatMap((group) => group.streets);

/** Streets with the most Cogs of a department, highest share first. */
export function streetsForDepartment(department: Department, count = 3) {
  return allStreets
    .filter((street) => street.departments[department] > 0)
    .sort(
      (a, b) =>
        b.departments[department] - a.departments[department] ||
        b.levels[1] - a.levels[1],
    )
    .slice(0, count);
}

/** The street with the most Cogs of a department that can raise 5-story buildings. */
export function tallBuildingStreet(department: Department) {
  return allStreets
    .filter(({ levels }) =>
      levelRange(levels).some(
        (level) =>
          BUILDING_DIFFICULTIES[level].floors[1] === MAX_BUILDING_FLOORS,
      ),
    )
    .reduce((best, street) =>
      street.departments[department] > best.departments[department]
        ? street
        : best,
    );
}
