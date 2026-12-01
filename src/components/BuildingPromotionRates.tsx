import { useId, useState } from 'react';
import BuildingIcon from '../../assets/icons/building.svg?react';
import {
  buildingPayouts,
  type Department,
  type InvaderTier,
  MAX_BUILDING_FLOORS,
  NEIGHBORHOOD_GROUPS,
  type PointRange,
  streetPointsPerCog,
  streetsForDepartment,
  tallBuildingStreet,
} from '../utils/buildingPromotion';
import { GuidePopover } from './GuidePopover';

const departments: Record<
  Department,
  { name: string; cogs: readonly string[] }
> = {
  sellbot: {
    name: 'Sellbot',
    cogs: [
      'Cold Caller',
      'Telemarketer',
      'Name Dropper',
      'Glad Hander',
      'Mover & Shaker',
      'Two-Face',
      'The Mingler',
      'Mr. Hollywood',
    ],
  },
  cashbot: {
    name: 'Cashbot',
    cogs: [
      'Short Change',
      'Penny Pincher',
      'Tightwad',
      'Bean Counter',
      'Number Cruncher',
      'Money Bags',
      'Loan Shark',
      'Robber Baron',
    ],
  },
  lawbot: {
    name: 'Lawbot',
    cogs: [
      'Bottom Feeder',
      'Bloodsucker',
      'Double Talker',
      'Ambulance Chaser',
      'Back Stabber',
      'Spin Doctor',
      'Legal Eagle',
      'Big Wig',
    ],
  },
  bossbot: {
    name: 'Bossbot',
    cogs: [
      'Flunky',
      'Pencil Pusher',
      'Yesman',
      'Micromanager',
      'Downsizer',
      'Head Hunter',
      'Corporate Raider',
      'The Big Cheese',
    ],
  },
};

const formatPoints = new Intl.NumberFormat('en-US').format;
const floorCounts = Array.from(
  { length: MAX_BUILDING_FLOORS },
  (_, index) => index + 1,
);

const streetSuffixes: [RegExp, string][] = [
  [/ Street$/, ' St'],
  [/ Boulevard$/, ' Blvd'],
  [/ Avenue$/, ' Ave'],
  [/ Lane$/, ' Ln'],
  [/ Place$/, ' Pl'],
  [/ Terrace$/, ' Ter'],
];

function shortStreet(name: string) {
  return streetSuffixes.reduce(
    (short, [suffix, replacement]) => short.replace(suffix, replacement),
    name,
  );
}

function PointsCell({ range }: { range: PointRange | null }) {
  if (!range)
    return (
      <td className="py-0.5 pl-1.5 text-right text-slate-500">
        <span aria-hidden="true">–</span>
        <span className="sr-only">none</span>
      </td>
    );
  const [low, high] = range;
  return (
    <td className="py-0.5 pl-1.5 text-right font-semibold whitespace-nowrap text-amber-200">
      {low === high
        ? formatPoints(low)
        : `${formatPoints(low)}–${formatPoints(high)}`}
    </td>
  );
}

/** Street and Cog Building payouts for one department, with invasions. */
export function BuildingPromotionRates({
  department,
  reward,
}: {
  department: Department;
  reward: string;
}) {
  const { name, cogs } = departments[department];
  const invasionId = useId();
  const [invader, setInvader] = useState(0);
  const invaderTier = invader === 0 ? undefined : (invader as InvaderTier);
  const areas = NEIGHBORHOOD_GROUPS.map((group) => ({
    group,
    street: streetPointsPerCog(group, { invaderTier }),
    buildings: buildingPayouts(group, { invaderTier }),
  }));

  const common = streetsForDepartment(department);
  const tall = tallBuildingStreet(department);
  const streetLabel = (street: (typeof common)[number]) =>
    `${shortStreet(street.name)} (${street.neighborhood}) ${street.departments[department]}%`;

  return (
    <GuidePopover
      icon
      placement="center"
      widthClassName="w-[min(20rem,calc(100vw-2rem))]"
      accessibleLabel={`${name} building ${reward}`}
      label={<BuildingIcon aria-hidden="true" className="size-4" />}
    >
      <h4 className="text-sm font-bold text-amber-100">
        {name} building {reward}{' '}
        <span className="text-xs font-normal text-slate-300">per Toon</span>
      </h4>

      <div className="mt-2 flex items-center gap-2">
        <label htmlFor={invasionId} className="text-slate-300">
          Invasion
        </label>
        <select
          id={invasionId}
          value={invader}
          onChange={(event) => setInvader(Number(event.target.value))}
          className="min-w-0 flex-1 rounded-md border border-slate-600 bg-slate-800 px-1.5 py-1 text-xs text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <option value={0}>None</option>
          {cogs.map((cog, index) => (
            <option key={cog} value={index + 1}>
              {cog} · Lv {index + 1}–{index + 5}
            </option>
          ))}
        </select>
      </div>

      <table className="mt-2 w-full tabular-nums">
        <caption className="sr-only">
          {reward} per street Cog and per cleared building, by neighborhood
        </caption>
        <thead className="text-slate-300">
          <tr>
            <td />
            {areas.map(({ group }) => (
              <th
                key={group.label}
                scope="col"
                className="pb-1 pl-1.5 text-right font-medium whitespace-nowrap"
              >
                <abbr title={group.name} className="no-underline">
                  {group.label}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-slate-700">
            <th
              scope="row"
              className="py-0.5 text-left font-normal whitespace-nowrap"
            >
              Street Cog
            </th>
            {areas.map(({ group, street }) => (
              <PointsCell key={group.label} range={street} />
            ))}
          </tr>
          {floorCounts.map((floors) => (
            <tr
              key={floors}
              className={
                floors === 1
                  ? 'border-t-2 border-slate-600'
                  : 'border-t border-slate-700'
              }
            >
              <th
                scope="row"
                className="py-0.5 text-left font-normal whitespace-nowrap"
              >
                {floors}-story
              </th>
              {areas.map(({ group, buildings }) => (
                <PointsCell
                  key={group.label}
                  range={buildings[floors - 1].typical}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2">
        {invaderTier === undefined ? (
          <>
            <strong className="text-white">Most {name}s:</strong>{' '}
            {common.map(streetLabel).join(' · ')}.
            {!common.includes(tall) && (
              <>
                {' '}
                <strong className="text-white">5-story:</strong>{' '}
                {streetLabel(tall)}.
              </>
            )}
          </>
        ) : (
          <>
            <strong className="text-white">
              Invaders take every building,
            </strong>{' '}
            so any one pays {reward}. Clear the top floor before the invasion
            ends to keep the ×2.
          </>
        )}
      </p>
      <p className="mt-1 text-slate-300">
        Half the Cog's level each, ×1 to ×3 by floor. Ranges cover 8 in 10
        buildings.{' '}
        <a
          href="https://toontownrewritten.wiki/Cog_Building#Difficulties"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-200 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          Building rules
        </a>
      </p>
    </GuidePopover>
  );
}
