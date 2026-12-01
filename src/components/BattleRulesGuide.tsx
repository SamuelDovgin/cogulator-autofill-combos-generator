import { useId, useState } from 'react';
import {
  battleRuleTopics,
  battleSources,
  communityBattleSources,
  officialBattleSources,
  releaseArchive,
} from '../data/battleRulesGuide';
import { GuideDialog } from './GuideDialog';

const linkClassName =
  'break-words text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300';

function SourceList({
  sources,
}: {
  sources: { label: string; href: string; description: string }[];
}) {
  return (
    <ul className="mt-2 divide-y divide-slate-700 rounded-lg border border-slate-700">
      {sources.map(({ label, href, description }) => (
        <li key={href} className="px-3 py-2.5 sm:px-4">
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className={linkClassName}
          >
            {label}
          </a>
          <p className="mt-1 text-slate-300">{description}</p>
        </li>
      ))}
    </ul>
  );
}

function ReleaseNotes() {
  return (
    <div className="space-y-5">
      <section>
        <h3 className="text-lg font-bold text-white">Official release notes</h3>
        <p className="my-2 text-slate-300">
          Patches that changed the battle interactions covered here, with a
          direct link to each release.
        </p>
        <p>
          <a
            href={releaseArchive.href}
            target="_blank"
            rel="noreferrer"
            className={linkClassName}
          >
            {releaseArchive.label}
          </a>
        </p>
        <SourceList sources={Object.values(officialBattleSources)} />
      </section>
      <section>
        <h3 className="text-lg font-bold text-white">Community references</h3>
        <p className="my-2 text-slate-300">
          These document values and edge cases such as defense by Cog level,
          Lure tiers, and the estimated soft-cap thresholds.
        </p>
        <SourceList sources={Object.values(communityBattleSources)} />
      </section>
    </div>
  );
}

export function BattleRulesGuide() {
  const [view, setView] = useState('all');
  const [query, setQuery] = useState('');
  const searchId = useId();
  const viewingSources = view === 'sources';
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const topics = battleRuleTopics
    .filter(({ title }) => view === 'all' || title === view)
    .map(({ title, rules }) => ({
      title,
      rules: rules.filter((rule) => {
        const text = [title, rule.title, ...rule.text].join(' ').toLowerCase();
        return terms.every((term) => text.includes(term));
      }),
    }))
    .filter(({ rules }) => rules.length > 0);
  const matchCount = topics.reduce(
    (count, { rules }) => count + rules.length,
    0,
  );

  return (
    <GuideDialog title="Rules Guide" widthClassName="max-w-4xl">
      <div className="mt-4 space-y-4 text-base leading-relaxed text-slate-200">
        <div
          role="group"
          aria-label="Rules Guide sections"
          className="flex flex-wrap gap-2"
        >
          {[
            { id: 'all', label: 'All rules' },
            ...battleRuleTopics.map(({ title }) => ({
              id: title,
              label: title,
            })),
            { id: 'sources', label: 'Release notes & sources' },
          ].map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
                setQuery('');
              }}
              className={[
                'rounded-md border px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300',
                view === id
                  ? 'border-cyan-300/70 bg-cyan-400/15 text-cyan-100'
                  : 'border-slate-600 bg-slate-800/70 text-slate-200 hover:bg-slate-700',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>

        {viewingSources ? (
          <ReleaseNotes />
        ) : (
          <>
            <div>
              <label
                htmlFor={searchId}
                className="block text-sm font-semibold text-white"
              >
                Search rules
              </label>
              <input
                id={searchId}
                type="search"
                value={query}
                placeholder="Search by gag or rule"
                onChange={(event) => setQuery(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 focus-visible:outline-2 focus-visible:outline-cyan-300 sm:max-w-lg"
              />
              <p
                role="status"
                className="text-sm text-slate-300 not-empty:mt-2"
              >
                {terms.length > 0 &&
                  (matchCount === 0
                    ? 'No rules match this search.'
                    : `${matchCount} ${matchCount === 1 ? 'matching rule' : 'matching rules'}`)}
              </p>
            </div>
            <div className="space-y-5">
              {topics.map(({ title, rules }) => (
                <section key={title}>
                  <h3 className="mb-2 text-lg font-bold text-white">{title}</h3>
                  <div className="space-y-2">
                    {rules.map((rule) => (
                      <details
                        key={rule.title}
                        className="rounded-lg border border-slate-700 bg-slate-800/50"
                      >
                        <summary className="cursor-pointer rounded-lg px-3 py-2.5 font-semibold text-white marker:text-cyan-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-300 sm:px-4">
                          {rule.title}
                        </summary>
                        <div className="space-y-2 border-t border-slate-700 px-3 py-3 sm:px-4">
                          {rule.text.map((paragraph) => (
                            <p key={paragraph}>{paragraph}</p>
                          ))}
                          {rule.sources && (
                            <ul
                              aria-label="Rule sources"
                              className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm"
                            >
                              {rule.sources.map((key) => {
                                const { href, label } = battleSources[key];
                                return (
                                  <li key={key}>
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noreferrer"
                                      className={linkClassName}
                                    >
                                      {label}
                                    </a>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </GuideDialog>
  );
}
