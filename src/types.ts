export type AffectsType = 'Cog' | 'Toon';
export type AffectsNum = 'All' | 'Single';
export type GagDmgType = 'Damage' | 'Heal' | 'Lure';

export interface GagInfo {
  name: string;
  track: GagTrack;
  level: number;
  accuracy: number;
  affectsType: AffectsType;
  affectsNum: AffectsNum;
  minDmg?: number;
  maxDmg?: number;
  image: string;
  isOrganic?: boolean;
  dmgType: GagDmgType;
  organicBonus?: number;
  minXp: number;
  maxXp: number;
}
export type GagTrack =
  | 'Drop'
  | 'Lure'
  | 'Sound'
  | 'Squirt'
  | 'Throw'
  | 'Toonup'
  | 'Trap';

export interface GagTrackInfo {
  color: string;
  name: GagTrack;
  order: number;
  gags: GagInfo[];
  dmgType: GagDmgType;
}

export interface CogStatus {
  lured?: boolean;
  level?: number;
  trapGag?: GagInfo;
  /** When true, a trap was triggered this round and subsequent lures cannot re-lure the cog. */
  trapTriggeredThisRound?: boolean;
  /** When true, two Traps were placed this round and cancelled each other. */
  trapConflict?: boolean;
  /**
   * Defense Up from the Boiler's Market Research: the Cog takes this many percent
   * less damage (10, 15, 20 or 25). Omitted or 0 means full damage.
   */
  damageReductionPct?: number;
}

export type GagInstance = GagInfo & {
  id: number | string;
  /** When true, this instance is a temporary UI preview (e.g., hover preview). */
  isPreview?: boolean;
};
