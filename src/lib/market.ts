export interface FleaPrice {
  low: number;
  avg: number;
  change: number | null;
  offers: number;
  scannedAt: string;
  minLevel: number;
}

export interface SellOffer {
  traderId: string;
  price: number;
}

export interface MarketItem {
  id: string;
  name: string;
  shortName: string;
  basePrice: number;
  width: number;
  height: number;
  categoryId: string | null;
  isGun: boolean;
  noFlea: boolean;
  icon?: string;
  flea: FleaPrice | null;
  sell: SellOffer[];
}

export interface MarketCategory {
  id: string;
  name: string;
  parentId: string | null;
}

export interface FeeRates {
  offer: number;
  requirement: number;
}

export interface MarketData {
  fetchedAt: string;
  gameMode: string;
  fleaMinLevel: number;
  feeRates: FeeRates;
  traders: { id: string; name: string }[];
  categories: MarketCategory[];
  items: MarketItem[];
}

export const MIN_PLAYER_LEVEL = 1;
export const MAX_PLAYER_LEVEL = 79;
export const DEFAULT_PLAYER_LEVEL = 40;
export const THIN_OFFERS = 3;
const STALE_DAYS = 7;
const DAY_MS = 86_400_000;

export const OTHER_CATEGORY = 'other';

export type FleaAccess =
  | { kind: 'available'; price: number }
  | { kind: 'locked'; price: number; requiredLevel: number }
  | { kind: 'banned' }
  | { kind: 'no-offers' };

export function fleaAccess(item: MarketItem, playerLevel: number, fleaMinLevel: number): FleaAccess {
  if (item.flea) {
    const requiredLevel = Math.max(fleaMinLevel, item.flea.minLevel);
    return playerLevel >= requiredLevel
      ? { kind: 'available', price: item.flea.low }
      : { kind: 'locked', price: item.flea.low, requiredLevel };
  }
  return item.noFlea ? { kind: 'banned' } : { kind: 'no-offers' };
}

export function bestSell(item: MarketItem): SellOffer | null {
  return item.sell.reduce<SellOffer | null>((best, offer) => (!best || offer.price > best.price ? offer : best), null);
}

export const cellCount = (item: MarketItem) => item.width * item.height;
export const pricePerCell = (price: number, item: MarketItem) => price / cellCount(item);

export const isThin = (flea: FleaPrice) => flea.offers < THIN_OFFERS;
export const isStale = (flea: FleaPrice, fetchedAt: string) =>
  Date.parse(fetchedAt) - Date.parse(flea.scannedAt) > STALE_DAYS * DAY_MS;

/** 未组装的枪在数据里是 1×1，实际要占更多格，单格价没有意义 */
export const hasReliableSize = (item: MarketItem) => !(item.isGun && cellCount(item) === 1);

export type PriceSource = { kind: 'flea' } | { kind: 'trader'; traderId: string };

export interface LadderOptions {
  playerLevel: number;
  fleaMinLevel: number;
  /** 挂单太少的跳蚤价不算，物品改用商人收购价 */
  ignoreThinOffers?: boolean;
  freshnessReference?: string;
  metric?: 'perCell' | 'flea' | 'sell' | 'net';
  listing?: ListingOptions;
}

/** 跳蚤最低价低于商人最高收购价时用商人价，否则用跳蚤最低价；等级不够的跳蚤价不算 */
export function ladderPrice(
  item: MarketItem,
  { playerLevel, fleaMinLevel, ignoreThinOffers = false, freshnessReference, metric, listing }: LadderOptions,
): { price: number; source: PriceSource } | null {
  const access = fleaAccess(item, playerLevel, fleaMinLevel);
  const stale = freshnessReference && item.flea && isStale(item.flea, freshnessReference);
  const flea = !stale && access.kind === 'available' && !(ignoreThinOffers && isThin(item.flea!)) ? access.price : null;
  const trader = bestSell(item);
  if (metric === 'sell')
    return trader ? { price: trader.price, source: { kind: 'trader', traderId: trader.traderId } } : null;
  if (metric === 'flea') return flea === null ? null : { price: flea, source: { kind: 'flea' } };
  if (metric === 'net') {
    if (!listing || !canListOnFlea(item) || flea === null) return null;
    return { price: listingNet(item.basePrice, flea, listing), source: { kind: 'flea' } };
  }
  if (flea === null && !trader) return null;
  if (flea !== null && (!trader || flea >= trader.price)) return { price: flea, source: { kind: 'flea' } };
  return { price: trader!.price, source: { kind: 'trader', traderId: trader!.traderId } };
}

export interface LadderRow {
  item: MarketItem;
  rank: number;
  price: number;
  source: PriceSource;
  perCell: number;
  score: number;
}

/** 按所选指标排名，搜索时保留范围内的原名次 */
export function ladderRows(items: MarketItem[], options: LadderOptions): LadderRow[] {
  const rows: Omit<LadderRow, 'rank'>[] = [];
  for (const item of items) {
    const byCell = !options.metric || options.metric === 'perCell';
    if (byCell && !hasReliableSize(item)) continue;
    const result = ladderPrice(item, options);
    if (!result) continue;
    const perCell = pricePerCell(result.price, item);
    rows.push({ item, ...result, perCell, score: byCell ? perCell : result.price });
  }
  rows.sort((a, b) => b.score - a.score || compareNames(a.item, b.item));
  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

const collator = new Intl.Collator('zh-CN');
export const compareNames = (a: MarketItem, b: MarketItem) => collator.compare(a.name, b.name);

export function matchesQuery(item: MarketItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || item.name.toLowerCase().includes(q) || item.shortName.toLowerCase().includes(q);
}

export type SortDirection = 'asc' | 'desc';

/** 没有值的行不管升序降序都排在最后；值相同按名称 */
export function sortBy<T>(
  rows: T[],
  value: (row: T) => number | null,
  direction: SortDirection,
  byName: (a: T, b: T) => number,
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return rows
    .map((row) => ({ row, key: value(row) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) {
        if (a.key === b.key) return byName(a.row, b.row);
        return a.key === null ? 1 : -1;
      }
      return (a.key - b.key) * sign || byName(a.row, b.row);
    })
    .map(({ row }) => row);
}

export function sortByName<T>(rows: T[], direction: SortDirection, byName: (a: T, b: T) => number): T[] {
  return [...rows].sort((a, b) => byName(a, b) * (direction === 'asc' ? 1 : -1));
}

/** 分类和它的全部下级；“其他”只对应没有分类的物品 */
export function categoryScope(categories: MarketCategory[], id: string): Set<string> {
  const scope = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parentId && scope.has(category.parentId) && !scope.has(category.id)) {
        scope.add(category.id);
        grew = true;
      }
    }
  }
  return scope;
}

export const inScope = (item: MarketItem, scope: Set<string> | null) =>
  !scope || scope.has(item.categoryId ?? OTHER_CATEGORY);

export interface CategoryTop {
  category: MarketCategory;
  rows: LadderRow[];
}

export interface CategoryTopGroup {
  root: MarketCategory;
  categories: CategoryTop[];
}

// 按目标层级归组。较浅的叶子、直接挂在父类的物品也各自保留。
export function categoryTops(
  categories: MarketCategory[],
  rows: LadderRow[],
  limit = 3,
  depth = 2,
): CategoryTopGroup[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, CategoryTopGroup>();
  const buckets = new Map<string, CategoryTop>();
  for (const row of rows) {
    let current = byId.get(row.item.categoryId ?? OTHER_CATEGORY);
    if (!current) continue;
    const path = [current];
    while (current.parentId) {
      const parent = byId.get(current.parentId);
      if (!parent) break;
      path.unshift(parent);
      current = parent;
    }
    const root = path[0];
    const category = path[Math.min(depth, path.length) - 1];
    let group = groups.get(root.id);
    if (!group) {
      group = { root, categories: [] };
      groups.set(root.id, group);
    }
    let bucket = buckets.get(category.id);
    if (!bucket) {
      bucket = { category, rows: [] };
      buckets.set(category.id, bucket);
      group.categories.push(bucket);
    }
    if (bucket.rows.length < limit) bucket.rows.push(row);
  }
  return categories.flatMap((c) => groups.get(c.id) ?? []);
}

export interface LevelRange {
  min: number;
  max: number;
}

/** 每个分类（含下级）里有跳蚤价的物品需要的玩家等级范围；没有分类的物品算在“其他”里 */
export function categoryLevelRanges(data: MarketData): Map<string, LevelRange> {
  const parents = new Map(data.categories.map((c) => [c.id, c.parentId]));
  const ranges = new Map<string, LevelRange>();
  for (const item of data.items) {
    if (!item.flea) continue;
    const level = Math.max(data.fleaMinLevel, item.flea.minLevel);
    let current: string | null | undefined = item.categoryId ?? OTHER_CATEGORY;
    while (current) {
      const range = ranges.get(current);
      ranges.set(current, {
        min: Math.min(range?.min ?? level, level),
        max: Math.max(range?.max ?? level, level),
      });
      current = parents.get(current);
    }
  }
  return ranges;
}

export const levelRangeText = (range: LevelRange) =>
  range.min === range.max ? `${range.min} 级` : `${range.min}–${range.max} 级`;

export const MAX_MANAGEMENT_LEVEL = 51;
const INTEL_DISCOUNT_LEVEL = 3;
const INTEL_DISCOUNT = 0.3;

export interface ListingOptions {
  rates: FeeRates;
  count: number;
  /** 整组出售：价格是这一组的总价，买家必须一次买完 */
  requireAll: boolean;
  intelCenterLevel: number;
  managementLevel: number;
}

export const canListOnFlea = (item: MarketItem) => !item.noFlea && item.basePrice > 0;

/** 情报中心 3 级起减免手续费，藏身处管理技能每级再放大 1% */
export const feeDiscount = (intelCenterLevel: number, managementLevel: number) =>
  intelCenterLevel >= INTEL_DISCOUNT_LEVEL ? INTEL_DISCOUNT * (1 + managementLevel * 0.01) : 0;

/** 情报中心和技能都满级时的条件 */
export const withMaxDiscount = (options: ListingOptions): ListingOptions => ({
  ...options,
  intelCenterLevel: INTEL_DISCOUNT_LEVEL,
  managementLevel: MAX_MANAGEMENT_LEVEL,
});

export const listingGross = (price: number, { count, requireAll }: ListingOptions) =>
  requireAll ? price : price * count;

function exactFee(basePrice: number, price: number, options: ListingOptions): number {
  const { rates, count, requireAll, intelCenterLevel, managementLevel } = options;
  const quantity = requireAll ? 1 : count;
  const vo = requireAll ? basePrice * count : basePrice;
  let po = Math.log10(vo / price);
  let pr = Math.log10(price / vo);
  if (price < vo) po = po ** 1.08;
  else pr = pr ** 1.08;
  const fee = (vo * rates.offer * 4 ** po + price * rates.requirement * 4 ** pr) * quantity;
  return fee * (1 - feeDiscount(intelCenterLevel, managementLevel));
}

/** 公式来自 tarkov.dev 的 fleaMarketFee，price 在整组出售时是总价 */
export const listingFee = (basePrice: number, price: number, options: ListingOptions) =>
  Math.round(exactFee(basePrice, price, options));

export const listingNet = (basePrice: number, price: number, options: ListingOptions) =>
  listingGross(price, options) - listingFee(basePrice, price, options);

/** 税后收入最高的价格。手续费涨得比价格快，收入先升后降，所以先粗扫再收窄 */
export function bestListingPrice(basePrice: number, options: ListingOptions): number {
  const vo = options.requireAll ? basePrice * options.count : basePrice;
  const exactNet = (price: number) => listingGross(price, options) - exactFee(basePrice, price, options);
  const STEP = 0.01;
  let bestExponent = -2;
  for (let exponent = -2; exponent <= 4; exponent += STEP) {
    if (exactNet(vo * 10 ** exponent) > exactNet(vo * 10 ** bestExponent)) bestExponent = exponent;
  }
  let low = vo * 10 ** (bestExponent - STEP);
  let high = vo * 10 ** (bestExponent + STEP);
  while (high - low > 1) {
    const third = (high - low) / 3;
    if (exactNet(low + third) < exactNet(high - third)) low += third;
    else high -= third;
  }
  const candidates = [Math.floor(low), Math.ceil(low), Math.ceil(high)].filter((price) => price >= 1);
  return candidates.reduce(
    (best, price) => (listingNet(basePrice, price, options) > listingNet(basePrice, best, options) ? price : best),
    Math.max(1, candidates[0] ?? 1),
  );
}

/** 曲线的价格范围：左边到基础价和跳蚤价的 1/5，右边到最大利润价的 2 倍，此时收入已接近 0 */
export function curvePriceRange(
  basePrice: number,
  fleaPrice: number | null,
  best: number,
  { count, requireAll }: ListingOptions,
): { low: number; high: number } {
  const value = requireAll ? basePrice * count : basePrice;
  return { low: Math.max(1, Math.min(value, fleaPrice ?? value, best) / 5), high: best * 2 };
}

/** 对数轴的刻度：1、2、5 乘 10 的幂 */
export function priceTicks(low: number, high: number): number[] {
  const ticks: number[] = [];
  for (let power = 10 ** Math.floor(Math.log10(low)); power <= high; power *= 10) {
    for (const digit of [1, 2, 5]) {
      if (digit * power >= low && digit * power <= high) ticks.push(digit * power);
    }
  }
  return ticks;
}

/** 大约分成 parts 份时，线性轴的整齐步长 */
export function niceStep(range: number, parts: number): number {
  const rough = range / parts;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 2.5, 5, 10].find((digit) => digit * power >= rough) ?? 10) * power;
}

export function clampManagementLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(MAX_MANAGEMENT_LEVEL, Math.max(0, Math.trunc(value)));
}

export function parseManagementLevel(stored: string | null): number {
  try {
    return clampManagementLevel(JSON.parse(stored ?? 'null')?.managementLevel);
  } catch {
    return 0;
  }
}

const EXPECTED_DOWNLOAD_BYTES = 19_000_000;

/** 响应没有总大小，只能按平时的体积估算，所以每 5% 更新一次，到不了 100% */
export const downloadPercent = (bytes: number) => Math.min(95, Math.floor((bytes / EXPECTED_DOWNLOAD_BYTES) * 20) * 5);

export function clampPlayerLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PLAYER_LEVEL;
  return Math.min(MAX_PLAYER_LEVEL, Math.max(MIN_PLAYER_LEVEL, Math.trunc(value)));
}

export function parseSettings(stored: string | null): { playerLevel: number } {
  try {
    return { playerLevel: clampPlayerLevel(JSON.parse(stored ?? 'null')?.playerLevel) };
  } catch {
    return { playerLevel: DEFAULT_PLAYER_LEVEL };
  }
}

export function parseFavorites(stored: string | null): Set<string> {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function isMarketData(value: unknown): value is MarketData {
  const data = value as MarketData | null;
  // 浏览器里可能存着早期版本刷新的价格，没有手续费率和基础价
  return (
    Array.isArray(data?.items) &&
    Array.isArray(data?.traders) &&
    Array.isArray(data?.categories) &&
    data?.feeRates?.offer > 0 &&
    data?.feeRates?.requirement > 0
  );
}
