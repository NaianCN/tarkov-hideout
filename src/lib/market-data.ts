import { isMarketData, type MarketData } from './market';

const PRICE_CACHE = 'tarkov-market-prices-v1';
const PRICE_CACHE_URL = 'latest-prices.json';

let cached: MarketData | null = null;
let pending: Promise<MarketData> | undefined;

export const getMarketPrices = () => cached;

async function readSavedPrices(): Promise<MarketData | null> {
  try {
    const stored = await (await caches.open(PRICE_CACHE)).match(PRICE_CACHE_URL);
    const json: unknown = await stored?.json();
    return isMarketData(json) ? json : null;
  } catch {
    return null;
  }
}

async function readBundledPrices(): Promise<MarketData> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/market.json`);
  if (!res.ok) throw new Error(`服务器返回 ${res.status}`);
  const json: unknown = await res.json();
  if (!isMarketData(json)) throw new Error('文件内容不是市场数据');
  return json;
}

export async function loadMarketPrices(): Promise<MarketData> {
  if (cached) return cached;
  pending ??= Promise.allSettled([readBundledPrices(), readSavedPrices()])
    .then(([bundled, stored]) => {
      const saved = stored.status === 'fulfilled' ? stored.value : null;
      if (bundled.status === 'rejected') {
        if (saved) return (cached = saved);
        throw bundled.reason;
      }
      cached = saved && saved.fetchedAt > bundled.value.fetchedAt ? saved : bundled.value;
      return cached;
    })
    .finally(() => { pending = undefined; });
  return pending;
}

export async function saveMarketPrices(prices: MarketData) {
  cached = prices;
  try {
    await (await caches.open(PRICE_CACHE)).put(PRICE_CACHE_URL, new Response(JSON.stringify(prices)));
  } catch {
    // 缓存不可用时，本次打开仍保留最新价格。
  }
}
