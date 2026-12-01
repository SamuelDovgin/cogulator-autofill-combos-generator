# Big Brain Town V2 (MODIFIED BIG BRAIN TOWN)

Big Brain Town is a calculator to be used for the game Toontown Rewritten. I made it for fun a little after the release of Field Offices because they required more precise calculations and strategies.

## Tools

Built mainly with React + TailwindCSS.

## Inspiration

Big Brain Town was built because there was only one other web based gag calculator at the time!
https://www.ethanyhong.me/ttcalc/

## Get Started
- Get [Node.js](https://nodejs.org/en)
- Run `npm install` in the base of the repo.
- Run `npm run dev` and open the local URL Vite prints.

## Battle Planner

Use **Battle Planner** in the upper-right corner of Cogulator to open the experimental planner. The calculator starts by default and keeps its current selections when you switch back.

Tap up to four levels for an automatic one-turn recommendation. Choose **Boiler Active** to include the boss, then enter its phase and remaining HP. The planner uses the calculator's settings: Toon count, missing tracks, organic gags, level exclusions, track toggles and conserve weights. A change in either view applies to both. Toons are assumed maxed.

The default strategy, **Safe & save**, ranks lineups by the Laff at risk first. Lured and knocked-out Cogs don't attack, so it lures what it can't knock out and puts knockouts on high-level Cogs. Its lines include the calculator's own kill combos, such as a group Lure with a knockout on one Cog, plus spare Toons finishing a Cog the Lure holds (two Whole Fruit Pies on a lured Lv. 7). Gags are priced with the calculator's conserve weights, and Lv. 6 Sound, Throw and Squirt plus every Lv. 7 gag are saved for the Boiler. Once the Boiler can take damage, Lv. 6 Sound, Throw and Squirt open up for it. If no allowed lineup reaches an 80% clear, **Higher Reliability** may offer a fallback that uses Lv. 6 gags the calculator hides. **Balanced** keeps the original rule: reach an 80% estimated clear, then pick the cheapest lineup.

Each plan is laid out by target: gags that hit every Cog sit on top, then a column per Cog shows the gags aimed at it and its outcome (KO chance, lured, damage, or free to attack). A small tag on each gag says which Toon uses it. Under the main plan, **Other options** lists the Saves gags and Higher reliability picks plus the next five lineups by the same strategy, one per distinct outcome. Tap one to see its full layout.

**Lure + Trap on each Cog**, beside Strategy, is experimental and off by default. When on, the planner also tries one group Lure that springs a Trap on each Cog a Trap can knock out, highest level first, like Big Magnet + 2 TNT. A spare Toon either holds or adds a second group Lure for accuracy, and Cogs no Trap can knock out stay lured. It only adds lineups to compare, so each strategy still picks by its own score. Off, the planner considers exactly the lineups it did before.

When the Boiler is in **Defensive** phase, a **Defense remotes** card plans the rest of the phase without touching the Boiler. It picks which of up to 2 Dance (healing) and 2 Joke (damage) remotes goes on which Cog, and at how many stars. Small gags tag any Cog the Boiler could Promote, and finishing gags land in the last round, so Cogs fall as Fired Up starts rather than early. New Cogs only join until Fired Up, and a replacement joins only after it walks in, so a Cog that falls in the second-to-last round is fine if everyone picks fast in the next one. Leftover Cogs are fine too: Sound or a Lv. 7 gag clears them during Fired Up. If teammates have already picked their remotes, enter them, and the card recommends the last Toon's remote.

After the turn, tap a surviving Cog to get a next-turn plan. Tap additional survivors if needed, or use **All survived** or **All Cogs cleared**. Unknown survivor HP defaults to full HP until you enter an observed value. **Undo recovery** restores the original lineup. **Next Wave** clears the Cogs, and **Repeat** restores the last wave’s levels.

Expand **Advanced** for a separate projected plan over up to 12 rounds. It starts with a copy of the quick lineup and accepts per-Toon stock, organic tracks, remotes, Laff, active statuses, and Boiler effects. **Record round outcome** loads the projection so you can correct it before replanning.

The planners use a bounded search. Quick clear odds use modeled hit and miss branches, including shared rolls. The advanced forecast shows the estimated chance of its planned hit sequence. Both follow the calculator’s **Rules** toggle, described below.

## Combo Calculator options

**Toons on this Cog**, above the kill combo list, limits the lines to 1, 2 or 3 Toons when the rest of the team is busy with other Cogs. It counts gags you've already selected and leaves the Toon setup alone.

**Defense Up**, under Target State, is for the Boiler's Market Research, which makes Cogs take 10%, 15%, 20% or 25% less damage at 1–4 stars. Total Damage, Max Cog Level, the Cog level strip, KO chances and kill lines all use the reduced damage. The game doesn't publish how it rounds, so the calculator cuts the whole total and rounds down, which never overstates a knockout. It's off by default and works under either rule set.

## Kill combo ranking and rules

The kill combo panel has two toggles. Both start on **Classic**, which is the calculator exactly as it was before them.

**Ranking.** **Classic** is the original ranking: the Accuracy, Conserve gags and Weighted sorts with your weights, unchanged. **New** scores each line in KO points: 100 × KO chance, minus the gags it spends (cost scale × level × weight for every gag), minus a cost per Toon, plus a damage credit. The credit pays for the HP a line still removes on the turns it misses the knockout, since a hurt Cog is cheaper to finish next turn. By default that's a quarter of a KO, so it only settles near ties, such as a line that leaves the Cog at 5 HP against one that whiffs. Scores don’t depend on the rest of the list, ties go to the line with more expected damage, and fewer tracks only breaks ties. New has its own gag weights, so tuning it never changes the Classic weights. Its defaults come from carry limits and Fired Up Boiler damage. Change the costs, the credit and the weights in **Combo settings**.

**Rules.** **Classic** keeps the original accuracy math: a hard 95% cap, −60 defense for Lv. 13–19 Cogs, multi-Lure bonuses by level gap, and the first of two Traps on a Cog counts. **New** follows the current game per the TTR wiki: a soft cap that lets strong rolls reach 96–100% ([thresholds](https://toontownrewritten.wiki/Accuracy), which Toontown Rewritten hasn’t published), −65 defense from Lv. 16, multi-Lure bonuses by tier, and two Traps on one Cog cancel each other. Under New rules, Safe & save also counts a lured Cog’s threat a little more, so it keeps knocking out the higher-level Cog.

In the Battle Planner, New rules also cover how gags behave across several Cogs, per the wiki's [Accuracy](https://toontownrewritten.wiki/Accuracy) and [Toon-Up](https://toontownrewritten.wiki/Toon-Up) pages. A group gag such as Sound, Geyser or Toontanic takes stun from every earlier hit that round on any Cog. Sound and Lv. 7 Throw or Squirt gain 100 × the share of Cogs that are lured or under a remote, so Foghorn against two Lv. 16 Cogs with one lured rolls 97%. A missed Toon-Up still heals 20%, rounded up. The planner's search still ranks partial lineups with each Cog's own odds, so it explores the same lineups under either rule set and only the finished plans use these rules.

The Battle Planner follows both toggles.

Official references for the planner. [Cog HP and group damage](https://cdn.toontownrewritten.com/community/notices/Rebalancing_Update_December_2021.pdf) · [Stun and Lure changes](https://www.toontownrewritten.com/news/item/877/cogs-inc-is-under-new-management) · [Boiler and remotes](https://www.toontownrewritten.com/taskforce/battles) · [Accuracy soft cap](https://www.toontownrewritten.com/news/release-notes/all).

## Changelog

### v2.1 - Trap + Multi-Lure Fix

**Bug Fixed:** Multiple lures after trap trigger no longer incorrectly re-lure the cog.

**Problem:** When a combo included Trap + multiple Lure gags, the calculator was incorrectly computing damage:
- First lure would trigger the trap (correct)
- Second lure would then "re-lure" the cog, enabling lure bonus on subsequent Throw/Squirt (incorrect)

For example, with TNT + $10 Bill + Big Magnet + Fire Hose against a Level 13 cog (224 HP):
- **Old (buggy) calculation:** TNT (180) + Fire Hose (30) + Lure Bonus (15) = 225 damage = kill
- **New (correct) calculation:** TNT (180) + Fire Hose (30) = 210 damage = does NOT kill

**How Toontown Actually Works:**
In Toontown Rewritten, when a trap triggers from a lure:
1. The trap deals its damage
2. The cog is NOT lured afterward (the trap "used up" the lure effect)
3. Additional lures on that same cog that round have NO effect - you cannot re-lure a cog that just had its trap triggered

**Technical Details:**
- Added `trapTriggeredThisRound` flag to `CogStatus` type
- When a trap triggers, this flag is set to `true`
- Subsequent lure gags check this flag and return early (no damage, no lure effect)
- This correctly models the in-game behavior where trap + lure combos don't allow additional luring
