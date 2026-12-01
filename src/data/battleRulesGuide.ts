type Source = {
  label: string;
  href: string;
  description: string;
};

const releaseUrl = 'https://www.toontownrewritten.com/news/release-notes';
const wikiUrl = 'https://toontownrewritten.wiki';

export const releaseArchive: Source = {
  label: 'Full official release archive',
  href: `${releaseUrl}/all`,
  description: 'All Toontown Rewritten release notes.',
};

export const officialBattleSources = {
  softCap: {
    label: 'v4.3.3 · Accuracy soft cap',
    href: `${releaseUrl}/503`,
    description:
      'Accuracy bonuses can push hit chance above 95% and make some hits guaranteed.',
  },
  softCapConfirmation: {
    label: 'April 2, 2026 · Soft cap confirmation',
    href: `${releaseUrl}/505`,
    description:
      'The team confirms the cap has been live since v4.3.3 and keeps the thresholds private.',
  },
  lureFixes: {
    label: 'v4.2.1 · Lure and Drop fixes',
    href: `${releaseUrl}/446`,
    description:
      'Fixes duplicate Lure status, Drop on the same turn as Lure, and the Drop miss indicator.',
  },
  trapStun: {
    label: 'v4.0.5 · Trap stun and group Lure',
    href: `${releaseUrl}/367`,
    description:
      'Raises Trap activation stun to 50 points and adds 5 points per additional trapped Cog for group Lure.',
  },
  gagRebalance: {
    label: 'v4.0.0 · Under New Management',
    href: `${releaseUrl}/357`,
    description:
      'Rebalances stun, Lure, Trap, organic bonuses, Cog attacks, and v2.0 Cogs.',
  },
  balanceDetails: {
    label: 'v4.0.0 · Full rebalancing notes (PDF)',
    href: 'https://cdn.toontownrewritten.com/community/notices/Toontown_Rewritten_Rebalancing_v4.0.0_Patch_Notes.pdf',
    description:
      'The detailed breakdown of the new stun rules, Lure combinations, and gag changes.',
  },
  knockback: {
    label: 'v3.8.1 · Knockback fix',
    href: `${releaseUrl}/327`,
    description: 'Fixes intermittent missing knockback damage on lured Cogs.',
  },
  remoteTargeting: {
    label: 'v3.8.0d · Remote targeting',
    href: `${releaseUrl}/325`,
    description:
      'Prevents a second Remote Control from targeting a Cog already under one during the Boiler fight.',
  },
  lastLaff: {
    label: 'v3.3.0 · The Last Laff',
    href: `${releaseUrl}/303`,
    description:
      'Rebalances Boiler attacks, fixes group attacks missing the Boiler, and removes random early Lure expiry.',
  },
  plating: {
    label: 'v3.2.0 · Reinforced Plating (historical)',
    href: `${releaseUrl}/300`,
    description:
      'Introduces the v2.0 damage reduction later removed in v4.0.0.',
  },
  remoteExpiry: {
    label: 'v3.1.0 · Remote damage and expiry',
    href: `${releaseUrl}/298`,
    description:
      'Moves remote self-damage to expiry and makes Damage Remotes wake lured Cogs.',
  },
  mixedLevels: {
    label: 'v3.0.13 · Mixed-level gag accuracy',
    href: `${releaseUrl}/294`,
    description:
      'Fixes the accuracy calculation when low- and high-level gags share a track.',
  },
  accuracyFixes: {
    label: 'v3.0.12 · Gag accuracy fixes',
    href: `${releaseUrl}/293`,
    description:
      'Corrects some gag accuracy calculations and fixes Lure experience when sharing a target.',
  },
  fieldOffices: {
    label: 'v3.0.0 · Sellbot Field Offices',
    href: `${releaseUrl}/284`,
    description:
      'Introduces Field Offices, the Boiler, and remotes. Covers Cog HP, Railroad replacement, group damage, v2.0 layers, and accuracy SOS effects.',
  },
  fieldOfficeBalance: {
    label: 'v3.0.0 · Full rebalancing notes (PDF)',
    href: 'https://cdn.toontownrewritten.com/community/notices/Rebalancing_Update_December_2021.pdf',
    description:
      'Explains the Cog HP change, same-track group damage, and Accuracy Up and Down SOS effects.',
  },
  sharedRolls: {
    label: 'v2.2.0 · Shared track rolls',
    href: `${releaseUrl}/218`,
    description:
      'Makes same-track gags on the same Cog hit or miss together and fixes some organic and knockback damage calculations.',
  },
} satisfies Record<string, Source>;

export const communityBattleSources = {
  accuracy: {
    label: 'Accuracy',
    href: `${wikiUrl}/Accuracy`,
    description:
      'Base accuracy, track experience, defense, stun, and the community soft-cap table.',
  },
  toonUp: {
    label: 'Toon-Up',
    href: `${wikiUrl}/Toon-Up`,
    description: 'Healing values, full-heal accuracy, and partial healing.',
  },
  lure: {
    label: 'Lure',
    href: `${wikiUrl}/Lure`,
    description: 'Lure tiers, duration, and knockback interactions.',
  },
  trap: {
    label: 'Trap',
    href: `${wikiUrl}/Trap`,
    description: 'Placement conflicts, activation, and Trap bonuses.',
  },
  health: {
    label: 'Cog health',
    href: `${wikiUrl}/Cog_health`,
    description: 'Normal and exceptional Cog HP.',
  },
  boiler: {
    label: 'The Boiler',
    href: `${wikiUrl}/The_Boiler`,
    description: 'Phases, HP, ordinances, Meltdown, and attacks.',
  },
  remote: {
    label: 'Remote Control',
    href: `${wikiUrl}/Remote_control`,
    description: 'Remote durations, healing, damage, and expiry.',
  },
} satisfies Record<string, Source>;

export const battleSources = {
  ...officialBattleSources,
  ...communityBattleSources,
};

type Rule = {
  title: string;
  text: string[];
  sources?: (keyof typeof battleSources)[];
};

type Topic = {
  title: string;
  rules: Rule[];
};

export const battleRuleTopics: Topic[] = [
  {
    title: 'Accuracy',
    rules: [
      {
        title: 'Hit chance formula',
        text: [
          'Raw hit chance = base gag accuracy + track experience − Cog defense + applicable bonuses. Apply the floor or cap after adding the bonuses. All values in the formula are percentage points.',
          'A maxed Seltzer Bottle against a level 8 Cog has a raw roll of 95 + 60 − 35 = 120. The result is 95% in Classic and 96% in New.',
        ],
        sources: ['accuracy', 'softCap'],
      },
      {
        title: 'Base gag accuracy and track experience',
        text: [
          'Base accuracy is 95 for Sound and Squirt, 75 for Throw, and 50 for Drop. Toon-Up starts at 70 except High Dive at 95. Lure starts at 60, 55, 70, 65, 80, 75, and 90 in gag order, from the $1 Bill through Presentation. Trap placement has perfect accuracy when the target is eligible.',
          'Cogulator assumes maxed track experience and gag damage. The hit calculation adds 60 points for a maxed attack or Lure track and 30 for Toon-Up. The game can use a lower bonus on a track that is still being trained.',
        ],
        sources: ['accuracy', 'gagRebalance'],
      },
      {
        title: 'Cog defense by level',
        text: [
          'Cogulator subtracts 2, 5, 10, 12, 15, 25, 30, 35, 40, 45, 50, and 55 points for levels 1 through 12. Classic uses 60 for levels 13–19 and 65 from level 20. New uses 60 for levels 13–15 and 65 from level 16.',
          'Other Cog ranks can subtract 15 at level 4 and 20 at level 5. Supervisors also have individual defense values. Cogulator uses level as its input and takes the rank-1 values at levels 4 and 5.',
        ],
        sources: ['accuracy'],
      },
      {
        title: '5% floor, 95% cap, and guaranteed hits',
        text: [
          'Ordinary rolls below 5 reach 5%. Classic caps ordinary rolls at 95%. New uses community thresholds: 95–109 gives 95%, 110–129 gives 96%, 130–154 gives 97%, 155–184 gives 98%, 185–219 gives 99%, and 220 or more gives 100%.',
          'The developers confirmed the soft cap and kept its exact thresholds private. Eligibility and Lure can force a hit or miss independently of the roll. Drop against a still-lured Cog has a 0% hit chance.',
        ],
        sources: ['softCap', 'softCapConfirmation', 'accuracy'],
      },
      {
        title: 'Same-track rolls and multi-Cog attacks',
        text: [
          'Same-track gags on one Cog share a roll. Different single-target Cogs can have different outcomes. Cogulator models an area track as one event across eligible Cogs and uses the lowest calculated odds among those targets.',
          'In a mixed lineup, Sound and level 7 Throw and Squirt get bonus points equal to 100 × the fraction of Cogs that are lured or remote-controlled. The Battle Planner adds that bonus under New rules: Foghorn against two level 16 Cogs with one lured rolls 95 + 60 − 65 + 50 = 140, or 97%. Classic omits it.',
        ],
        sources: ['sharedRolls', 'mixedLevels', 'accuracy'],
      },
      {
        title: 'Stun and previous hits',
        text: [
          'Cogulator adds 25 points per successful Sound, Throw, or Squirt gag and 50 per sprung Trap to later rolls on that target, up to 75. Stun resets each round. Drop goes last.',
          'A prior hit from a different track also grants stun across targets when either attack targets the group. Under New rules, the Battle Planner gives a group gag stun from every earlier hit that round on any Cog, so a Birthday Cake on one Cog adds 25 to Geyser’s roll for the whole lineup. Classic tracks stun per Cog. The planner’s search still ranks partial lineups with each Cog’s own odds, so both rule sets explore the same lineups.',
          'A miss contributes zero stun. Successful Lure, Trap placement, Toon-Up, Doodle tricks, and reward use also add zero stun.',
        ],
        sources: ['gagRebalance', 'balanceDetails', 'trapStun', 'accuracy'],
      },
      {
        title: 'Toon-Up, SOS cards, and accuracy effects',
        text: [
          'The planner rolls each Toon-Up using base accuracy + 30 and the selected cap. Healing is limited by missing Laff, and group healing is divided among the other Toons. Toon-Up contributes zero damage and zero stun.',
          'A missed Toon-Up still heals 20% of its normal amount, rounded up. The planner counts that 20% under New rules and zero under Classic.',
          'Toons Hit grants +75 points to gag accuracy and can contribute to the New soft cap in live play. Cogs Miss applies −75 points to Cog attacks. Cogulator has no input for either effect.',
        ],
        sources: [
          'toonUp',
          'fieldOfficeBalance',
          'gagRebalance',
          'softCap',
          'accuracy',
        ],
      },
    ],
  },
  {
    title: 'Lure & Trap',
    rules: [
      {
        title: 'Battle order and when a Cog wakes',
        text: [
          'Gag order is Toon-Up → Trap placement → Lure → Sound → Throw → Squirt → Drop. In Cogulator, the first successful Sound, Throw, or Squirt track wakes the Cog. A missed track leaves the existing state in place. Later tracks use the new state.',
          'On a lone lured Cog, Sound, Throw, and Squirt auto-hit. Throw and Squirt get knockback damage. Sound wakes the Cog with zero knockback. Drop always misses while Lure is active, so it needs an earlier hit to wake the Cog.',
        ],
        sources: ['accuracy', 'lure', 'lureFixes', 'knockback'],
      },
      {
        title: 'Multiple Lures, organic Lure, and duration',
        text: [
          'Cogulator takes the highest effective base accuracy from the eligible Lures on that target. Organic Lure adds 10 points to its own base before that comparison. Cogulator’s planner uses the longest duration among eligible Lures.',
          'Extra bills pair with bills, and extra group Lures pair with group Lures. Each extra gag can add 20, 15, or 10 points. Classic uses the gap in gag levels. New uses tier gaps: tier 1 is $1 Bill and Small Magnet, tier 2 is $5 Bill and Big Magnet, and tier 3 is $10 Bill, Hypno Goggles, and Presentation.',
          'Cogulator gives a fresh Lure its full duration. An existing Lure counts down after the round and a redundant Lure leaves the existing status in place. In the live game, Lure also ceased randomly expiring early in v3.3.0.',
        ],
        sources: [
          'gagRebalance',
          'balanceDetails',
          'lure',
          'lastLaff',
          'lureFixes',
        ],
      },
      {
        title: 'Trap placement, stack bonus, and activation',
        text: [
          'An eligible Trap sets automatically and can carry into another round in the planner. It needs a successful Lure to deal damage. A missed Lure leaves a placed Trap waiting. An already-lured Cog cannot take a Trap.',
          'In the Combo Calculator, set Trap from prior turn under Target State. It uses zero Toon slots, so four Toons can play Lure and three other gags.',
          'One trapped target gives Lure +10 points. In the planner, group Lure adds another +5 per additional trapped Cog included in the group. When a Trap springs, it deals damage and adds +50 stun for later tracks. The target stays awake and extra Lures that turn cannot lure it again.',
        ],
        sources: ['gagRebalance', 'trapStun', 'trap', 'lureFixes'],
      },
      {
        title: 'Two Traps on one Cog and Railroad',
        text: [
          'Classic keeps the first Trap. New cancels conflicting placements, so the Cog can be lured normally. The calculator treats all selected Traps as aimed at one Cog.',
          'In live play, a lone Railroad on a later turn can replace previously placed Traps. The Combo Calculator models this under New rules. The multi-Cog planner still applies its regular Trap conflict rules.',
        ],
        sources: ['trap', 'fieldOffices'],
      },
    ],
  },
  {
    title: 'Damage & KO odds',
    rules: [
      {
        title: 'Base damage, organic bonus, and rounding',
        text: [
          'Base damage uses each selected gag’s max value. Organic Trap, Sound, and Throw add 10% damage. Organic Squirt and Drop add 15% damage, and Organic Toon-Up adds 20% healing. Cogulator rounds each organic bonus up before adding it to the gag’s base, with a minimum of 1.',
          'Organic Lure changes base accuracy by +10 points. It contributes zero damage on its own.',
        ],
        sources: ['gagRebalance', 'balanceDetails'],
      },
      {
        title: 'Group damage and Lure knockback',
        text: [
          'When at least two damaging gags of one track hit the same target, the group bonus is 20% of their combined base damage, rounded up. Single-target and area gags only combine on Cogs reached by both.',
          'Throw or Squirt hitting a lured target also adds 50% of that track’s combined base damage, rounded up. Calculate this separately from the group bonus. Sound gets zero knockback. A Trap triggered by Lure leaves the target awake for later tracks.',
        ],
        sources: ['fieldOfficeBalance', 'knockback', 'lure'],
      },
      {
        title: 'Cog HP, Remaining HP, and Current DMG',
        text: [
          'Standard Cog HP is (level + 1) × (level + 2) through level 11. Add 14 at level 12 and above. For example, level 12 has 196 HP and level 16 has 320 HP.',
          'Remaining HP takes priority when entered. Otherwise, Current DMG is subtracted from full HP. These inputs change the amount needed for a KO. Defense still comes from the selected level.',
        ],
        sources: ['fieldOfficeBalance', 'health'],
      },
      {
        title: 'Accuracy to kill, all-hit damage, and expected damage',
        text: [
          'Accuracy to kill sums the probabilities of every hit and miss sequence that does enough damage. A line can still KO when one track misses, so multiplying all displayed hit rates can give the wrong answer.',
          'Total Damage and Max Cog Level are all-hit projections. Expected damage weights each branch by its chance and caps damage at remaining HP. Quick planner clear odds model whole-board outcomes, and the advanced forecast displays the chance of the planned hit sequence.',
        ],
      },
    ],
  },
  {
    title: 'Field Offices',
    rules: [
      {
        title: 'Boiler targeting and phases',
        text: [
          'Cogulator allows Sound, Throw, and Squirt to damage the Boiler. Direct Boiler attacks are modeled as hits. Area gags can hit the Boiler through their shared roll and may cause retaliation even when you aimed to clear the Cogs.',
          'The planner applies a ×1.5 damage multiplier during Fired Up and Meltdown. A surviving Boiler can retaliate when damaged during Defensive Strategy. A lethal hit ends the encounter even with Cogs remaining.',
          'The planner uses 4,000 / 4,500 / 5,000 / 5,500 starting HP at 1–4★. At 4★ the Meltdown threshold is 2,475 remaining HP. The Boiler Laff Guide in the header lists incoming damage and burn values.',
        ],
        sources: ['fieldOffices', 'lastLaff', 'boiler'],
      },
      {
        title: 'Market Research and Defense Up',
        text: [
          'The Boiler’s Market Research gives Cogs Defense Up: they take 10%, 15%, 20% or 25% less damage at 1–4★, for 3 rounds, or 4 at 4★. It also raises Cog accuracy.',
          'Set Defense Up under Target State in the Combo Calculator. Total Damage, Max Cog Level, KO chances and kill lines then use the reduced damage, under either rule set. The game doesn’t publish its rounding, so Cogulator cuts the whole total and rounds down, which never overstates a knockout. The Battle Planner doesn’t model Defense Up yet.',
        ],
        sources: ['boiler'],
      },
      {
        title: 'Ordinances, Promote, and Cog replacements',
        text: [
          'An active ordinance prevents the selected gag track during its remaining rounds. The planner also respects team track locks, available gags, and each Toon’s stock.',
          'The Defensive planner treats undamaged Cogs as potential Promote targets and accounts for replacements after early KOs. It estimates threats from surviving awake Cogs and helps plan the transition to Fired Up.',
        ],
        sources: ['lastLaff', 'boiler'],
      },
      {
        title: 'Damage and Healing Remotes',
        text: [
          'Remote-controlled Cogs skip their ordinary attack. Damage Remotes hit other living Cogs and can wake them. Healing Remotes heal the Toons. A controlled Cog takes expiry damage when its remote finishes. An already-controlled Cog is ineligible for another remote.',
          'Cogulator uses 2 / 3 / 4 turns at 1–3★, damage of 45 / 60 / 75 to other Cogs, healing of 15 / 20 / 25 per Toon, and expiry damage of 45 / 90 / 150 to the controlled Cog.',
        ],
        sources: ['fieldOffices', 'remoteExpiry', 'remoteTargeting', 'remote'],
      },
      {
        title: 'v2.0 Cogs and Skelecogs',
        text: [
          'The planner treats v2.0 Cogs as two separate HP layers. If the outer suit falls, the Skelecog opens at full HP and can attack the same round. Excess damage from the first layer does not carry over. The former Reinforced Plating damage reduction was removed in v4.0.0.',
        ],
        sources: ['fieldOffices', 'plating', 'gagRebalance'],
      },
    ],
  },
  {
    title: 'Calculator settings',
    rules: [
      {
        title: 'Classic and New battle rules',
        text: [
          'Use Rules → Classic or New above the kill-combo list. This changes the cap, higher-level Cog defense, Lure pairing bonuses, and Trap conflicts. In the Battle Planner, New also applies group-gag stun across Cogs, the lured-share bonus, and partial healing from a missed Toon-Up. Classic is the calculator default. New uses the community-documented live-game rules for those interactions.',
          'Ranking → Classic or New controls combo ordering. The Rules setting controls the battle calculations independently.',
        ],
        sources: ['softCap', 'accuracy', 'lure', 'trap'],
      },
      {
        title: 'Fill-to-kill, ranking, and planner limits',
        text: [
          'Fill-to-kill uses the remaining HP, selected gags, available Toon slots, track restrictions, and organic ownership. Toons on this Cog limits the lines to fewer Toons without changing the Toon setup. Classic ranking offers accuracy, conservation, and weighted sorts. New ranking scores 100 × KO chance − gag costs − Toon costs + a damage credit. The credit pays a quarter of a KO, by default, for the share of HP a line removes on turns it misses the knockout. Expected damage breaks any remaining ties.',
          'The Battle Planner searches a bounded set of legal lines and estimates outcomes. Use observed HP and actual statuses when replanning after a round.',
        ],
      },
    ],
  },
];
