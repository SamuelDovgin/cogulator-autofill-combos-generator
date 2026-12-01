import type { GagConserveWeights } from './fillToKillOptionsWorker';

// Default preset requested by user (2025-12-25)
export const DEFAULT_SORT_MODE = 'weighted' as const;
export const DEFAULT_SORT_WEIGHTS = { accuracy: 0.5, conserve: 0.05, tracks: 0.3 };
export const DEFAULT_MAX_GENERATED = 50000;
export const DEFAULT_TARGET_LEVEL = 10;

// Keys are "Track:Level:Gag Name".
// Weights 0-1: 0 = use freely, 1 = strongly conserve (avoid using)
// Philosophy: Throw/Squirt slightly conserve (Cream Pie > Hose for boilers)
//             Lure/Trap/Drop/Sound = use freely
export const DEFAULT_GAG_CONSERVE_WEIGHTS: GagConserveWeights = {
  // Toonup - moderate conservation (healing is valuable)
  'Toonup:1:Feather': 0.05,
  'Toonup:2:Megaphone': 0.08,
  'Toonup:3:Lipstick': 0.12,
  'Toonup:4:Bamboo Cane': 0.18,
  'Toonup:5:Pixie Dust': 0.25,
  'Toonup:6:Juggling Balls': 0.35,
  'Toonup:7:High Dive': 1,

  // Trap - use freely (want to spend these)
  'Trap:1:Banana Peel': 0,
  'Trap:2:Rake': 0,
  'Trap:3:Marbles': 0.01,
  'Trap:4:Quicksand': 0.02,
  'Trap:5:Trapdoor': 0.03,
  'Trap:6:TNT': 0.05,
  'Trap:7:Railroad': 1,

  // Lure - use freely (want to spend these)
  'Lure:1:$1 Bill': 0,
  'Lure:2:Small Magnet': 0,
  'Lure:3:$5 Bill': 0.01,
  'Lure:4:Big Magnet': 0.02,
  'Lure:5:$10 Bill': 0.05,
  'Lure:6:Hypno Goggles': 0.06,
  'Lure:7:Presentation': 1,

  // Sound - Aoogah raised to prefer Seltzer/Fruit combos over Sound
  'Sound:1:Bike Horn': 0,
  'Sound:2:Whistle': 0,
  'Sound:3:Bugle': 0.01,
  'Sound:4:Aoogah': 0.06,
  'Sound:5:Elephant Trunk': 0.05,
  'Sound:6:Foghorn': 0.10,
  'Sound:7:Opera Singer': 1,

  // Throw - Fruit Pies lowered to prefer over Aoogah
  'Throw:1:Cupcake': 0.02,
  'Throw:2:Fruit Pie Slice': 0.03,
  'Throw:3:Cream Pie Slice': 0.06,
  'Throw:4:Whole Fruit Pie': 0.05,
  'Throw:5:Whole Cream Pie': 0.18,  // Higher than Hose for boiler battles
  'Throw:6:Birthday Cake': 0.30,
  'Throw:7:Wedding Cake': 1,

  // Squirt - moderate conservation (prefer Seltzer over Hose for lower cogs)
  'Squirt:1:Squirting Flower': 0.005,
  'Squirt:2:Glass of Water': 0.02,
  'Squirt:3:Squirt Gun': 0.04,
  'Squirt:4:Seltzer Bottle': 0.04,  // lowered to favor Safe+Seltzers combo
  'Squirt:5:Fire Hose': 0.12,       // raised slightly to prefer Seltzer for lower cogs
  'Squirt:6:Storm Cloud': 0.2,
  'Squirt:7:Geyser': 1,

  // Drop - use more freely (Safe+Squirt combos are efficient)
  'Drop:1:Flower Pot': 0.02,
  'Drop:2:Sandbag': 0.03,
  'Drop:3:Anvil': 0.04,
  'Drop:4:Big Weight': 0.05,        // should not exceed Safe
  'Drop:5:Safe': 0.06,              // lowered to favor Safe+Seltzers combo for lvl 9
  'Drop:6:Grand Piano': 0.18,
  'Drop:7:Toontanic': 1
};

// Gag weights for the New ranking, kept apart so the Classic weights above never change.
// A gag costs 10 x level x weight KO points. Each cost is 21 / (how many a maxed Toon carries),
// plus, for Lv. 5-6 Sound, Throw and Squirt, 1 point per 12 HP of Fired Up Boiler damage they
// would deal (max damage x 1.2 group bonus x 1.5). That keeps Safe at 3 points and Whole Cream
// Pie at 9, as in the Classic weights. Carry limits: Sound 20/15/15/10/5/2/1, the rest
// 30/25/20/15/7/3/1. Lv. 7 gags stay at 1, and Toon-Up copies the Classic weights.
export const DEFAULT_VALUE_GAG_WEIGHTS: GagConserveWeights = {
  'Toonup:1:Feather': 0.05,
  'Toonup:2:Megaphone': 0.08,
  'Toonup:3:Lipstick': 0.12,
  'Toonup:4:Bamboo Cane': 0.18,
  'Toonup:5:Pixie Dust': 0.25,
  'Toonup:6:Juggling Balls': 0.35,
  'Toonup:7:High Dive': 1,

  'Trap:1:Banana Peel': 0.07, // 0.7 points
  'Trap:2:Rake': 0.042, // 0.84
  'Trap:3:Marbles': 0.035, // 1.05
  'Trap:4:Quicksand': 0.035, // 1.4
  'Trap:5:Trapdoor': 0.06, // 3
  'Trap:6:TNT': 0.1167, // 7
  'Trap:7:Railroad': 1, // 70

  'Lure:1:$1 Bill': 0.07,
  'Lure:2:Small Magnet': 0.042,
  'Lure:3:$5 Bill': 0.035,
  'Lure:4:Big Magnet': 0.035,
  'Lure:5:$10 Bill': 0.06,
  'Lure:6:Hypno Goggles': 0.1167,
  'Lure:7:Presentation': 1,

  'Sound:1:Bike Horn': 0.105, // 1.05 points
  'Sound:2:Whistle': 0.07, // 1.4
  'Sound:3:Bugle': 0.0467, // 1.4
  'Sound:4:Aoogah': 0.0525, // 2.1
  'Sound:5:Elephant Trunk': 0.147, // 7.35
  'Sound:6:Foghorn': 0.3, // 18
  'Sound:7:Opera Singer': 1,

  'Throw:1:Cupcake': 0.07,
  'Throw:2:Fruit Pie Slice': 0.042,
  'Throw:3:Cream Pie Slice': 0.035,
  'Throw:4:Whole Fruit Pie': 0.035,
  'Throw:5:Whole Cream Pie': 0.18, // 9
  'Throw:6:Birthday Cake': 0.3667, // 22
  'Throw:7:Wedding Cake': 1,

  'Squirt:1:Squirting Flower': 0.07,
  'Squirt:2:Glass of Water': 0.042,
  'Squirt:3:Squirt Gun': 0.035,
  'Squirt:4:Seltzer Bottle': 0.035,
  'Squirt:5:Fire Hose': 0.15, // 7.5
  'Squirt:6:Storm Cloud': 0.3167, // 19
  'Squirt:7:Geyser': 1,

  'Drop:1:Flower Pot': 0.07,
  'Drop:2:Sandbag': 0.042,
  'Drop:3:Anvil': 0.035,
  'Drop:4:Big Weight': 0.035,
  'Drop:5:Safe': 0.06,
  'Drop:6:Grand Piano': 0.1167,
  'Drop:7:Toontanic': 1,
};
