import {
  type Action,
  type BattleRound,
  battleGags,
  type CogState,
  remoteName,
} from './model';
import type { QuickPlan } from './solveQuickBattle';

type PlanRound = Pick<BattleRound, 'actions' | 'before' | 'after'>;

export function percent(value: number) {
  if (value > 0.999 && value < 1) return '>99.9%';
  if (value > 0 && value < 0.001) return '<0.1%';
  return `${Number((value * 100).toFixed(1))}%`;
}

// Sorts a lineup by where each gag lands: every Cog, one Cog, the Boiler, Toons, or nowhere.
function groupActions(round: PlanRound) {
  const all: Action[] = [];
  const boiler: Action[] = [];
  const heals: Action[] = [];
  const holds: Action[] = [];
  const byCog = new Map<number, Action[]>();
  for (const action of round.actions) {
    if (action.kind === 'pass') holds.push(action);
    else if (
      action.kind === 'gag' &&
      battleGags[action.gag].track === 'Toonup'
    )
      heals.push(action);
    else if (action.target === undefined) all.push(action);
    else if (action.target === 'boiler') boiler.push(action);
    else byCog.set(action.target, [...(byCog.get(action.target) ?? []), action]);
  }
  return { all, boiler, heals, holds, byCog };
}

function ActionChip({
  action,
  round,
  compact,
}: {
  action: Action;
  round: PlanRound;
  compact?: boolean;
}) {
  if (action.kind === 'pass') return null;
  const gag = action.kind === 'gag' ? battleGags[action.gag] : undefined;
  const name =
    action.kind === 'remote' ? remoteName(action.remote) : (gag?.name ?? '');
  const organic = !!gag && round.before.toons[action.toon]?.organic === gag.track;
  const label = `Toon ${action.toon + 1}: ${organic ? 'organic ' : ''}${name}`;
  return (
    <span className="plan-chip" title={label}>
      {gag ? (
        <img src={gag.image} alt="" />
      ) : (
        <span className="plan-chip-symbol" aria-hidden="true">
          ◈
        </span>
      )}
      {compact ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span className="plan-chip-name">{name}</span>
      )}
      <span className="plan-chip-toon" aria-hidden={compact || undefined}>
        T{action.toon + 1}
        {organic && ' · org'}
      </span>
    </span>
  );
}

function holdsText(holds: Action[]) {
  if (!holds.length) return '';
  const toons = holds.map((action) => action.toon + 1);
  return toons.length === 1
    ? `Toon ${toons[0]} holds`
    : `Toons ${toons.join(', ')} hold`;
}

// What happens to a Cog this turn, from the plan's odds and its all-hit result.
function cogOutcome(plan: QuickPlan, cog: CogState) {
  const alive = plan.round.before.cogs.filter(({ hp }) => hp > 0);
  const index = alive.indexOf(cog);
  const ko = plan.koChances[index] ?? 0;
  if (ko >= 0.005) return { text: `KO ${percent(ko)}`, tone: 'ko' };
  const after = plan.round.after.cogs.find(({ id }) => id === cog.id);
  if (after?.remote) return { text: 'Remote', tone: 'held' };
  if (after && after.lure > 0) return { text: 'Lured', tone: 'held' };
  const damage = Math.round(plan.expectedDamage[index] ?? 0);
  if (damage > 0) return { text: `−${damage} HP`, tone: 'hit' };
  return { text: 'Free to attack', tone: 'open' };
}

/** One lineup laid out by target: group gags on top, then a column for each Cog. */
export function PlanBoard({ plan }: { plan: QuickPlan }) {
  const { round } = plan;
  const { all, boiler, heals, holds, byCog } = groupActions(round);
  const cogs = round.before.cogs.filter(({ hp }) => hp > 0);
  const boss = round.before.boiler?.hp ? round.before.boiler : undefined;
  const groupHitsBoss =
    !!boss &&
    all.some(
      (action) =>
        action.kind === 'gag' &&
        ['Sound', 'Throw', 'Squirt'].includes(battleGags[action.gag].track),
    );
  const bossColumn = !!boss && (boiler.length > 0 || !cogs.length);
  const columns = cogs.length + (bossColumn ? 1 : 0);
  return (
    <div className="plan-board">
      {all.length > 0 && (
        <div className="plan-lane">
          <span className="plan-lane-label">
            {groupHitsBoss
              ? cogs.length
                ? 'All Cogs + Boiler'
                : 'The Boiler'
              : 'All Cogs'}
          </span>
          <div className="plan-chips">
            {all.map((action) => (
              <ActionChip key={action.toon} action={action} round={round} />
            ))}
          </div>
        </div>
      )}
      {columns > 0 && (
        <div
          className="plan-cogs"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {cogs.map((cog) => {
            const outcome = cogOutcome(plan, cog);
            const aimed = byCog.get(cog.id) ?? [];
            return (
              <div className="plan-cog" key={cog.id}>
                <div className="plan-cog-head">
                  <span>Cog {cog.id}</span>
                  <strong>Lv. {cog.level}</strong>
                </div>
                <div className="plan-chips">
                  {aimed.length ? (
                    aimed.map((action) => (
                      <ActionChip
                        key={action.toon}
                        action={action}
                        round={round}
                      />
                    ))
                  ) : (
                    <span className="plan-empty">No gags</span>
                  )}
                </div>
                <div className="plan-outcome" data-tone={outcome.tone}>
                  {outcome.text}
                </div>
              </div>
            );
          })}
          {bossColumn && boss && (
            <div className="plan-cog">
              <div className="plan-cog-head">
                <span>The Boiler</span>
                <strong>{boss.phase}</strong>
              </div>
              <div className="plan-chips">
                {boiler.length ? (
                  boiler.map((action) => (
                    <ActionChip
                      key={action.toon}
                      action={action}
                      round={round}
                    />
                  ))
                ) : (
                  <span className="plan-empty">No gags</span>
                )}
              </div>
              <div className="plan-outcome" data-tone="hit">
                −{Math.round(plan.expectedBossDamage)} HP
              </div>
            </div>
          )}
        </div>
      )}
      {heals.length > 0 && (
        <div className="plan-lane">
          <span className="plan-lane-label">Toon-Up</span>
          <div className="plan-chips">
            {heals.map((action) => (
              <ActionChip key={action.toon} action={action} round={round} />
            ))}
          </div>
        </div>
      )}
      {holds.length > 0 && <p className="plan-holds">{holdsText(holds)}</p>}
    </div>
  );
}

/** The same lineup on one line, for comparing options at a glance. */
export function PlanLine({ round }: { round: PlanRound }) {
  const { all, boiler, heals, holds, byCog } = groupActions(round);
  const groups: [string, Action[]][] = [
    ['All', all],
    ...round.before.cogs.flatMap((cog): [string, Action[]][] => {
      const aimed = byCog.get(cog.id);
      return aimed ? [[`Cog ${cog.id}`, aimed]] : [];
    }),
    ['Boiler', boiler],
    ['Toon-Up', heals],
  ];
  return (
    <span className="plan-line">
      {groups.map(
        ([label, actions]) =>
          actions.length > 0 && (
            <span className="plan-line-group" key={label}>
              <span className="plan-line-label">{label}</span>
              {actions.map((action) => (
                <ActionChip
                  key={action.toon}
                  action={action}
                  round={round}
                  compact
                />
              ))}
            </span>
          ),
      )}
      {holds.length > 0 && (
        <span className="plan-line-holds">{holdsText(holds)}</span>
      )}
    </span>
  );
}
