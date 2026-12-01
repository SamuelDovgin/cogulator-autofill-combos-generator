import { useMemo, useState } from 'react';
import { RoundActions } from './BattleResults';
import type { BoilerState, CogState, RemoteKind, RemoteTier } from './model';
import type { PlannerSettings } from './plannerSettings';
import {
  type DefensePlan,
  type RemotePick,
  remoteLabel,
  solveDefense,
} from './solveDefense';

type Choice = 'auto' | 'hold' | `${RemoteKind}:${RemoteTier}`;

const choices: { value: Choice; label: string }[] = [
  { value: 'auto', label: 'Planner picks' },
  { value: 'hold', label: 'No remote' },
  ...(['healing', 'damage'] as const).flatMap((kind) =>
    ([1, 2, 3] as const).map((tier) => ({
      value: `${kind}:${tier}` as Choice,
      label: remoteLabel({ kind, tier }),
    })),
  ),
];

function cogName(cogs: CogState[], id: number) {
  const cog = cogs.find((entry) => entry.id === id);
  return cog ? `Cog ${id} · Lv. ${cog.level}` : `Cog ${id}`;
}

function RoundOutcome({
  plan,
  index,
  last,
}: {
  plan: DefensePlan;
  index: number;
  last: boolean;
}) {
  const round = plan.rounds[index];
  return (
    <div className="battle-projections">
      {round.cogs
        .filter((cog) => round.before.cogs.some(({ id }) => id === cog.id))
        .map((cog) => {
          const fell = round.fallen.includes(cog.id);
          const gone = !cog.hp && !fell;
          if (gone) return null;
          const notes = [
            cog.remote &&
              `${cog.remote.kind === 'healing' ? 'Dance' : 'Joke'} remote, ${cog.remote.turns} round${cog.remote.turns === 1 ? '' : 's'} left`,
            round.attackers.includes(cog.id) && 'attacks',
            round.untouched.includes(cog.id) && 'can be Promoted',
            fell && !last && 'falls early',
          ].filter(Boolean);
          return (
            <span
              key={cog.id}
              className={cog.hp ? '' : 'battle-projection-clear'}
            >
              <strong>Cog {cog.id}</strong> {cog.hp ? `${cog.hp} HP` : 'KO'}
              {notes.length > 0 && ` · ${notes.join(' · ')}`}
            </span>
          );
        })}
    </div>
  );
}

/**
 * Turn-by-turn plan for the Boiler's Defensive Strategy: which remote goes on
 * which Cog, which gags tag or finish Cogs, and which Cog is left for Fired Up.
 */
export function DefensePlanner({
  cogs,
  boiler,
  settings,
}: {
  cogs: CogState[];
  boiler: BoilerState;
  settings: PlannerSettings;
}) {
  const [round, setRound] = useState(1);
  const [picks, setPicks] = useState<{ choice: Choice; target?: number }[]>([]);
  const toons = Array.from({ length: settings.toons }, (_, toon) => toon);
  const living = useMemo(() => cogs.filter((cog) => cog.hp > 0), [cogs]);
  const fixed = useMemo(
    () =>
      Array.from(
        { length: settings.toons },
        (_, toon): RemotePick | 'hold' | undefined => {
          const pick = picks[toon];
          if (!pick || pick.choice === 'auto') return undefined;
          if (pick.choice === 'hold') return 'hold';
          const target = pick.target ?? living[0]?.id;
          if (target === undefined) return undefined;
          const [kind, tier] = pick.choice.split(':');
          return {
            kind: kind as RemoteKind,
            tier: Number(tier) as RemoteTier,
            target,
          };
        },
      ),
    [picks, living, settings.toons],
  );
  const plans = useMemo(
    () =>
      solveDefense({
        cogs: living,
        boiler,
        roundsLeft: 4 - round,
        settings,
        fixed,
      }),
    [living, boiler, round, settings, fixed],
  );
  const free = toons.filter((toon) => fixed[toon] === undefined);
  const best = plans?.best;
  const yourPick =
    plans?.options && free.length === 1 ? plans.options[0] : undefined;

  const update = (toon: number, patch: Partial<(typeof picks)[number]>) =>
    setPicks((current) =>
      toons.map((index) =>
        index === toon
          ? { ...(current[index] ?? { choice: 'auto' }), ...patch }
          : (current[index] ?? { choice: 'auto' }),
      ),
    );

  return (
    <div className="quick-defense">
      <div className="quick-defense-header">
        <h3>Defense remotes</h3>
        <label>
          <span>Defense round</span>
          <select
            value={round}
            onChange={(event) => setRound(Number(event.target.value))}
          >
            {[1, 2, 3].map((value) => (
              <option key={value} value={value}>
                Round {value} of 3
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="quick-note">
        Plans the rest of Defensive Strategy without touching the Boiler, with
        up to 2 Dance (healing) and 2 Joke (damage) remotes. Best case, every
        Cog falls in the last round: new Cogs only join until Fired Up. A Cog
        that falls earlier is fine if everyone picks fast the next round, before
        its replacement walks in.
      </p>

      <details className="quick-breakdown" open={free.length < toons.length}>
        <summary>Remotes your team already picked</summary>
        <div className="quick-defense-toons">
          {toons.map((toon) => {
            const pick = picks[toon] ?? { choice: 'auto' as Choice };
            const remote = pick.choice !== 'auto' && pick.choice !== 'hold';
            return (
              <div key={toon} className="quick-defense-toon">
                <span>Toon {toon + 1}</span>
                <select
                  aria-label={`Toon ${toon + 1} remote`}
                  value={pick.choice}
                  onChange={(event) =>
                    update(toon, { choice: event.target.value as Choice })
                  }
                >
                  {choices.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {remote && (
                  <select
                    aria-label={`Toon ${toon + 1} remote target`}
                    value={pick.target ?? living[0]?.id}
                    onChange={(event) =>
                      update(toon, { target: Number(event.target.value) })
                    }
                  >
                    {living.map((cog) => (
                      <option key={cog.id} value={cog.id}>
                        {cogName(cogs, cog.id)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </details>

      {!best ? (
        <p className="quick-empty">Add the Cogs to plan the defense.</p>
      ) : (
        <>
          {yourPick && (
            <p className="quick-defense-pick">
              Toon {free[0] + 1}:{' '}
              <strong>
                {yourPick.pick === 'hold'
                  ? 'hold your remote'
                  : `${remoteLabel(yourPick.pick)} on ${cogName(cogs, yourPick.pick.target)}`}
              </strong>
            </p>
          )}
          <ol className="quick-defense-rounds">
            {best.rounds.map((planned, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: each entry is a fixed Defensive round
              <li key={`${round}-${index}`}>
                <strong>
                  Round {round + index} of 3
                  {index === best.rounds.length - 1 && ' · then Fired Up'}
                </strong>
                {planned.pickFast && (
                  <p className="quick-warning">
                    Pick fast: a Cog fell last round, and its replacement joins
                    only once it walks in.
                  </p>
                )}
                <RoundActions round={planned} useSlotId />
                <RoundOutcome
                  plan={best}
                  index={index}
                  last={index === best.rounds.length - 1}
                />
                {planned.hitChance < 1 && (
                  <p className="quick-note">
                    Gags this round land {Math.round(planned.hitChance * 100)}%
                    of the time.
                  </p>
                )}
              </li>
            ))}
          </ol>
          <div className="quick-metrics">
            <strong>
              {best.survivors.length
                ? `Fired Up starts with ${best.survivors.map((id) => cogName(cogs, id)).join(', ')}. Sound or a Lv. 7 gag clears it while you hit the Boiler.`
                : 'Every Cog falls as Fired Up starts, so no new Cogs join'}
            </strong>
            <span>
              {best.remotes.length} remotes · {best.stars}★
            </span>
            <span>
              {best.earlyFalls
                ? `${best.earlyFalls} early KO${best.earlyFalls > 1 ? 's' : ''}, pick fast after`
                : 'No early KOs'}
            </span>
            {best.healing > 0 && (
              <span>+{Math.round(best.healing)} Laff per Toon</span>
            )}
          </div>
          {plans?.options && plans.options.length > 1 && (
            <details className="quick-breakdown">
              <summary>Compare remotes for Toon {free[0] + 1}</summary>
              <ul>
                {plans.options.map(({ pick, plan }) => (
                  <li
                    key={
                      pick === 'hold'
                        ? 'hold'
                        : `${pick.kind}${pick.tier}${pick.target}`
                    }
                  >
                    {pick === 'hold'
                      ? 'Hold'
                      : `${remoteLabel(pick)} on ${cogName(cogs, pick.target)}`}{' '}
                    · {plan.earlyFalls} early KO
                    {plan.earlyFalls === 1 ? '' : 's'} · {plan.survivors.length}{' '}
                    left for Fired Up
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
