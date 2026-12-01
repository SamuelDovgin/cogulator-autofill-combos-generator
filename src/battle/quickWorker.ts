import type { BattleState, Strategy } from './model';
import type { PlannerSettings } from './plannerSettings';
import { type QuickPlans, solveQuickBattle } from './solveQuickBattle';

export interface QuickRequest {
  id: number;
  board: Omit<BattleState, 'toons'>;
  strategy: Strategy;
  allowLevel7: boolean;
  /** The Combo Calculator's settings, shared between both views. */
  settings?: PlannerSettings;
}

export interface QuickResponse {
  id: number;
  plans: QuickPlans;
}

self.onmessage = ({ data }: MessageEvent<QuickRequest>) => {
  const { id, board, strategy, allowLevel7, settings } = data;
  self.postMessage({
    id,
    plans: solveQuickBattle(board, strategy, allowLevel7, settings),
  } satisfies QuickResponse);
};
