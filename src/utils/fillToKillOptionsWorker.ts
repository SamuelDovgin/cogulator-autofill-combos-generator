import { type FillToKillRequest, solveFillToKill } from './fillToKill';

export type {
  FillToKillOption,
  FillToKillRequest,
  GagConserveWeights,
  RankingMode,
  SortMode,
  SortWeights,
  ToonRestriction,
} from './fillToKill';

// eslint-disable-next-line no-restricted-globals
self.addEventListener('message', (e: MessageEvent<FillToKillRequest>) => {
  const options = solveFillToKill(e.data);
  // eslint-disable-next-line no-restricted-globals
  self.postMessage({ options, requestId: e.data.requestId });
});
