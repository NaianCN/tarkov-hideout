import type { MarketData } from './market';

export function downloadMarket(onBytes?: (bytes: number) => void): Promise<{
  data: MarketData;
  stats: { withFlea: number; withSell: number; missingZh: number };
}>;
