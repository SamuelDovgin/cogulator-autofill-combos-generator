import { range } from 'lodash-es';
import { useMemo } from 'react';

import type { GagInfo } from '../types';
import { type BattleRules, calculateTotalDamage } from '../utils/calculatorUtils';
import { Cog } from './Cog';

export function CogDamageTable({
  selectedGags,
  hoveredGag,
  onLevelClick,
  onLevelHover,
  activeLevel,
  isTargetAlreadyLured = false,
  existingTrap,
  damageReductionPct = 0,
  battleRules,
}: {
  selectedGags: GagInfo[];
  hoveredGag: GagInfo | undefined;
  onLevelClick?: (level: number) => void;
  onLevelHover?: (level: number | undefined) => void;
  activeLevel?: number | null;
  isTargetAlreadyLured?: boolean;
  existingTrap?: GagInfo;
  /** Defense Up (Market Research): percent less damage every Cog takes. */
  damageReductionPct?: number;
  battleRules?: BattleRules;
}) {
  const hypotheticalGags = useMemo(
    () => hoveredGag && [...selectedGags, hoveredGag],
    [hoveredGag, selectedGags],
  );
  const status = (level: number) =>
    damageReductionPct
      ? { level, lured: isTargetAlreadyLured, trapGag: existingTrap, damageReductionPct }
      : { level, lured: isTargetAlreadyLured, trapGag: existingTrap };

  return (
    <div className="flex flex-wrap justify-center gap-2 bg-blue-900 p-4 rounded-md min-w-[300px]">
      {range(0, 20).map((i) => (
        <Cog
          damage={
            calculateTotalDamage(selectedGags, status(i + 1), battleRules).totalDamage
          }
          hypotheticalDamage={
            hypotheticalGags &&
            calculateTotalDamage(hypotheticalGags, status(i + 1), battleRules).totalDamage
          }
          key={i}
          level={i + 1}
          isActive={activeLevel === i + 1}
          onClick={onLevelClick ? () => onLevelClick(i + 1) : undefined}
          onMouseEnter={
            onLevelHover ? () => onLevelHover(i + 1) : undefined
          }
          onMouseLeave={
            onLevelHover ? () => onLevelHover(undefined) : undefined
          }
        />
      ))}
    </div>
  );
}
