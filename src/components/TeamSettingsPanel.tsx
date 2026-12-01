import type { ReactNode } from 'react';
import organicLeaf from '../../assets/organic_leaf.webp';
import { GagTracks } from '../data/gagTracksInfo';
import {
  DEFAULT_EXCLUDE,
  useCalculatorSetting,
} from '../settings/calculatorSettings';
import type { GagTrack } from '../types';
import {
  type OrganicTrack,
  type ToonRestriction,
  toonAllows,
} from '../utils/toonTracks';

export const panelClassName =
  'w-full rounded-2xl border border-slate-800/80 bg-slate-900/55 p-3 shadow-[0_18px_40px_rgba(2,8,23,0.35)] backdrop-blur-sm';

// Toon-Up is hidden from the calculator's gag lists.
const level6Tracks = GagTracks.filter(({ name }) => name !== 'Toonup');

/**
 * Team setup shared by the Combo Calculator and the Battle Planner. Both views
 * read and write the same settings, so a change in one applies to the other.
 * The calculator adds its target controls and display toggles through the slots.
 */
export function TeamSettingsPanel({
  targetControls,
  children,
}: {
  targetControls?: ReactNode;
  children?: ReactNode;
}) {
  const [maxToons, setMaxToons] = useCalculatorSetting('maxToons');
  const [toonRestrictions, setToonRestrictions] =
    useCalculatorSetting('toonRestrictions');
  const [organicEnabled, setOrganicEnabled] =
    useCalculatorSetting('organicEnabled');
  const [organicTracks, setOrganicTracks] =
    useCalculatorSetting('organicTracks');
  const [excludeLevels, setExcludeLevels] =
    useCalculatorSetting('excludeLevels');
  const activeToonRestrictions = Array.from(
    { length: maxToons },
    (_, i) => toonRestrictions[i] ?? 'none',
  );

  return (
    <div className={`${panelClassName} min-w-[300px]`}>
      <div className="grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-[minmax(0,58%)_minmax(0,42%)] min-[900px]:gap-x-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-[900px]:col-start-1">
          <div className="text-sm font-bold text-slate-200">Toons:</div>
          <div className="flex overflow-hidden rounded-md border border-blue-800">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMaxToons(n as 1 | 2 | 3 | 4)}
                className={[
                  'px-3 py-1 text-sm font-bold',
                  maxToons === n
                    ? 'bg-blue-500 text-white'
                    : 'bg-blue-950 text-blue-100 hover:bg-blue-900',
                ].join(' ')}
              >
                {n}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-200">
            <input
              type="checkbox"
              checked={organicEnabled}
              onChange={(e) => setOrganicEnabled(e.target.checked)}
            />
            <img src={organicLeaf} alt="" className="h-5 w-5 object-contain" />
            Organic gags
          </label>
        </div>

        {targetControls && (
          <div className="flex w-full flex-col gap-3 min-[900px]:col-start-2 min-[900px]:row-start-1">
            {targetControls}
          </div>
        )}

        <div className="flex flex-col gap-2 min-[900px]:col-start-1">
          <div className="text-sm font-bold text-slate-200">
            Missing track per Toon (optional):
          </div>
          <div className="grid grid-cols-1 justify-items-start gap-2 min-[900px]:grid-cols-4 min-[900px]:gap-x-3">
            {Array.from({ length: maxToons }).map((_, idx) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: one fixed slot per Toon
                key={idx}
                className="grid grid-cols-[2.5rem_minmax(0,8.75rem)] items-center gap-1.5 text-xs text-slate-200"
              >
                <label
                  htmlFor={`toon-${idx}-missing-track`}
                  className="text-[11px] text-slate-300"
                >
                  Toon {idx + 1}
                </label>
                <select
                  id={`toon-${idx}-missing-track`}
                  aria-label={`Toon ${idx + 1} missing track`}
                  className="w-full rounded-md border border-blue-800 bg-blue-950 px-2 py-1 text-xs text-slate-100"
                  value={toonRestrictions[idx] ?? 'none'}
                  onChange={(e) => {
                    const restriction = e.target.value as ToonRestriction;
                    const next = [...activeToonRestrictions];
                    next[idx] = restriction;
                    setToonRestrictions(next);
                    setOrganicTracks((tracks) =>
                      tracks.map((track, i) =>
                        i === idx && track && !toonAllows(track, restriction)
                          ? ''
                          : track,
                      ),
                    );
                  }}
                >
                  <option value="none">All tracks</option>
                  <option value="toonup-less">Toon-Up-less</option>
                  <option value="trapless">Trapless</option>
                  <option value="lureless">Lureless</option>
                  <option value="soundless">Soundless</option>
                  <option value="dropless">Dropless</option>
                </select>
                {organicEnabled && (
                  <select
                    aria-label={`Toon ${idx + 1} organic track`}
                    className="col-start-2 w-full rounded-md border border-emerald-700 bg-emerald-950 px-2 py-1 text-xs text-emerald-50"
                    value={organicTracks[idx] ?? ''}
                    onChange={(e) => {
                      const track = e.target.value as OrganicTrack;
                      setOrganicTracks((tracks) =>
                        Array.from({ length: 4 }, (_, i) =>
                          i === idx ? track : (tracks[i] ?? ''),
                        ),
                      );
                    }}
                  >
                    <option value="">No organic track</option>
                    {GagTracks.filter(({ name }) =>
                      toonAllows(name, activeToonRestrictions[idx]),
                    ).map(({ name }) => (
                      <option key={name} value={name}>
                        Organic {name === 'Toonup' ? 'Toon-Up' : name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-300/80">
            Assumes every Toon always has{' '}
            <span className="font-bold">Throw</span> +{' '}
            <span className="font-bold">Squirt</span>. Available tracks are
            maxed.
          </div>
        </div>

        <div
          className={`flex w-full flex-col gap-2 text-sm min-[900px]:col-start-2 ${targetControls ? 'min-[900px]:row-start-2' : 'min-[900px]:row-start-1'}`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={excludeLevels.low1to3}
                onChange={(e) =>
                  setExcludeLevels((p) => ({ ...p, low1to3: e.target.checked }))
                }
              />
              Exclude lvl 1-3
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={excludeLevels.level7}
                onChange={(e) =>
                  setExcludeLevels((p) => ({ ...p, level7: e.target.checked }))
                }
              />
              Exclude lvl 7
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-slate-200">
              <span>Exclude lvl 6:</span>
              <button
                type="button"
                className="rounded border border-slate-700 bg-slate-800/40 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800/70"
                title="Exclude level 6 gags for every track"
                onClick={() =>
                  setExcludeLevels((p) => ({
                    ...p,
                    level6ByTrack: Object.fromEntries(
                      Object.keys(p.level6ByTrack).map((k) => [k, true]),
                    ),
                  }))
                }
              >
                All
              </button>
              <button
                type="button"
                className="rounded border border-slate-700 bg-slate-800/40 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800/70"
                title="Allow level 6 gags for every track"
                onClick={() =>
                  setExcludeLevels((p) => ({
                    ...p,
                    level6ByTrack: Object.fromEntries(
                      Object.keys(p.level6ByTrack).map((k) => [k, false]),
                    ),
                  }))
                }
              >
                None
              </button>
              <button
                type="button"
                className="rounded border border-slate-700 bg-slate-800/40 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800/70"
                title="Restore the default level 6 exclusions"
                onClick={() =>
                  setExcludeLevels((p) => ({
                    ...p,
                    level6ByTrack: { ...DEFAULT_EXCLUDE.level6ByTrack },
                  }))
                }
              >
                Default
              </button>
            </div>
            {level6Tracks.map((t) => {
              const track = t.name as GagTrack;
              return (
                <label key={track} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={!!excludeLevels.level6ByTrack[track]}
                    onChange={(e) =>
                      setExcludeLevels((p) => ({
                        ...p,
                        level6ByTrack: {
                          ...p.level6ByTrack,
                          [track]: e.target.checked,
                        },
                      }))
                    }
                  />
                  {track}
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {children}
    </div>
  );
}
