import { describe, expect, it } from 'vitest';
import snapshot from '../../public/data/market.json';
import {
  bestListingPrice,
  bestSell,
  canListOnFlea,
  categoryLevelRanges,
  categoryTops,
  categoryScope,
  curvePriceRange,
  DEFAULT_PLAYER_LEVEL,
  downloadPercent,
  feeDiscount,
  fleaAccess,
  hasReliableSize,
  inScope,
  isMarketData,
  isStale,
  ladderPrice,
  ladderRows,
  levelRangeText,
  listingFee,
  listingGross,
  listingNet,
  matchesQuery,
  MAX_MANAGEMENT_LEVEL,
  MAX_PLAYER_LEVEL,
  niceStep,
  OTHER_CATEGORY,
  parseFavorites,
  parseManagementLevel,
  parseSettings,
  priceTicks,
  sortBy,
  withMaxDiscount,
  type ListingOptions,
  type MarketData,
  type MarketItem,
} from './market';

const makeItem = (overrides: Partial<MarketItem> = {}): MarketItem => ({
  id: 'a',
  name: '物品',
  shortName: 'ITEM',
  basePrice: 800,
  width: 1,
  height: 1,
  categoryId: null,
  isGun: false,
  noFlea: false,
  flea: { low: 1000, avg: 1200, change: 1, offers: 20, scannedAt: '2026-10-30T00:00:00.000Z', minLevel: 0 },
  sell: [
    { traderId: 'prapor', price: 300 },
    { traderId: 'skier', price: 500 },
  ],
  ...overrides,
});

const options = { playerLevel: 40, fleaMinLevel: 15 };
const withFlea = (low: number, more: Partial<NonNullable<MarketItem['flea']>> = {}) => ({
  low,
  avg: low,
  change: null,
  offers: 20,
  scannedAt: '2026-10-30T00:00:00.000Z',
  minLevel: 0,
  ...more,
});

describe('跳蚤市场门槛', () => {
  it('取跳蚤解锁等级和物品等级中较高的', () => {
    const item = makeItem({ flea: withFlea(1000, { minLevel: 25 }) });
    expect(fleaAccess(item, 24, 15)).toEqual({ kind: 'locked', price: 1000, requiredLevel: 25 });
    expect(fleaAccess(item, 25, 15)).toEqual({ kind: 'available', price: 1000 });
    expect(fleaAccess(makeItem(), 14, 15)).toEqual({ kind: 'locked', price: 1000, requiredLevel: 15 });
  });

  it('区分不能上架和暂无挂单', () => {
    expect(fleaAccess(makeItem({ flea: null, noFlea: true }), 40, 15).kind).toBe('banned');
    expect(fleaAccess(makeItem({ flea: null }), 40, 15).kind).toBe('no-offers');
  });
});

describe('单格价', () => {
  it('跳蚤价低于商人收购价才用商人价，否则用跳蚤价，并记录来源', () => {
    expect(bestSell(makeItem())).toEqual({ traderId: 'skier', price: 500 });
    expect(ladderPrice(makeItem(), options)).toEqual({ price: 1000, source: { kind: 'flea' } });
    expect(ladderPrice(makeItem({ flea: withFlea(400) }), options)).toEqual({
      price: 500,
      source: { kind: 'trader', traderId: 'skier' },
    });
    expect(ladderPrice(makeItem({ flea: withFlea(500) }), options)?.source).toEqual({ kind: 'flea' });
  });

  it('只有一种价格时就用那一种', () => {
    expect(ladderPrice(makeItem({ sell: [] }), options)).toEqual({ price: 1000, source: { kind: 'flea' } });
    expect(ladderPrice(makeItem({ flea: null, noFlea: true }), options)?.price).toBe(500);
    expect(ladderPrice(makeItem({ flea: null, sell: [] }), options)).toBeNull();
  });

  it('等级不够时跳蚤价不算，所以排名会随等级变化', () => {
    const cheap = makeItem({ id: 'cheap', name: '便宜', flea: withFlea(100, { minLevel: 30 }), sell: [] });
    const other = makeItem({ id: 'other', name: '其他', flea: withFlea(200), sell: [] });
    expect(ladderRows([cheap, other], options).map((r) => r.item.id)).toEqual(['other', 'cheap']);
    expect(ladderRows([cheap, other], { ...options, playerLevel: 20 }).map((r) => r.item.id)).toEqual(['other']);
    expect(ladderRows([cheap, other], { ...options, playerLevel: 14 })).toEqual([]);
  });

  it('按格数平摊，从高到低排名', () => {
    const big = makeItem({ id: 'big', width: 2, height: 3, flea: withFlea(6000), sell: [] });
    const small = makeItem({ id: 'small', flea: withFlea(2000), sell: [] });
    const rows = ladderRows([big, small], options);
    expect(rows.map((r) => [r.item.id, r.rank, r.perCell])).toEqual([
      ['small', 1, 2000],
      ['big', 2, 1000],
    ]);
  });

  it('未组装的枪不进天梯，组装好的枪和普通 1×1 物品保留', () => {
    const bare = makeItem({ id: 'bare', isGun: true });
    const built = makeItem({ id: 'built', isGun: false, width: 5, height: 2 });
    expect(hasReliableSize(bare)).toBe(false);
    expect(hasReliableSize(makeItem({ isGun: true, width: 4, height: 2 }))).toBe(true);
    expect(ladderRows([bare, built, makeItem({ id: 'one' })], options).map((r) => r.item.id).sort()).toEqual([
      'built',
      'one',
    ]);
  });

  it('可以忽略挂单太少的跳蚤价，改用商人价', () => {
    const item = makeItem({ flea: withFlea(1000, { offers: 2 }) });
    expect(ladderPrice(item, options)?.price).toBe(1000);
    expect(ladderPrice(item, { ...options, ignoreThinOffers: true })?.price).toBe(500);
    expect(ladderPrice(makeItem({ flea: withFlea(1000, { offers: 3 }) }), { ...options, ignoreThinOffers: true })?.price).toBe(1000);
  });

  it('按二级分类取单格价前 3，没有下级的大类自己算一类', () => {
    const categories = [
      { id: 'barter', name: '交换用物品', parentId: null },
      { id: 'tech', name: '电子产品', parentId: 'barter' },
      { id: 'tools', name: '工具', parentId: 'barter' },
      { id: 'keys', name: '钥匙', parentId: null },
      { id: 'quest', name: '任务物品', parentId: null },
      { id: 'deep', name: '更深一层', parentId: 'tech' },
    ];
    const items = [
      makeItem({ id: 't1', categoryId: 'tech', flea: withFlea(5000), sell: [] }),
      makeItem({ id: 't2', categoryId: 'deep', flea: withFlea(4000), sell: [] }),
      makeItem({ id: 't3', categoryId: 'tech', flea: withFlea(3000), sell: [] }),
      makeItem({ id: 't4', categoryId: 'tech', flea: withFlea(2000), sell: [] }),
      makeItem({ id: 'q1', categoryId: 'quest', flea: withFlea(1000), sell: [] }),
      makeItem({ id: 'none', categoryId: null, flea: withFlea(9000), sell: [] }),
    ];
    const ranked = ladderRows(items, options);
    const groups = categoryTops(categories, ranked);
    expect(categoryTops(categories, ranked, 1, 1)[0].categories[0].rows.map(r => r.item.id)).toEqual(['t1']);
    expect(categoryTops(categories, ranked, 2, 3)[0].categories.map(c => c.rows.map(r => r.item.id))).toEqual([
      ['t1', 't3'], ['t2'],
    ]);
    expect(
      groups.map((g) => [g.root.id, g.categories.map((c) => [c.category.id, c.rows.map((r) => r.item.id)])]),
    ).toEqual([
      ['barter', [['tech', ['t1', 't2', 't3']]]],
      ['quest', [['quest', ['q1']]]],
    ]);
    expect(groups[0].categories[0].rows.map((r) => r.rank)).toEqual([2, 3, 4]);
  });
});

describe('搜索、排序和筛选', () => {
  it('搜索中文名和简称，不分大小写', () => {
    expect(matchesQuery(makeItem(), ' 物 ')).toBe(true);
    expect(matchesQuery(makeItem(), 'item')).toBe(true);
    expect(matchesQuery(makeItem(), '不存在')).toBe(false);
    expect(matchesQuery(makeItem(), '')).toBe(true);
  });

  it('没有值的行总在最后', () => {
    const rows = [{ v: 1 }, { v: null }, { v: 3 }];
    const byName = () => 0;
    expect(sortBy(rows, (r) => r.v, 'desc', byName).map((r) => r.v)).toEqual([3, 1, null]);
    expect(sortBy(rows, (r) => r.v, 'asc', byName).map((r) => r.v)).toEqual([1, 3, null]);
  });

  it('分类包含全部下级，“其他”对应没有分类的物品', () => {
    const cats = [
      { id: 'root', name: '根', parentId: null },
      { id: 'mid', name: '中', parentId: 'root' },
      { id: 'leaf', name: '叶', parentId: 'mid' },
      { id: 'else', name: '别', parentId: null },
    ];
    const scope = categoryScope(cats, 'root');
    expect(scope).toEqual(new Set(['root', 'mid', 'leaf']));
    expect(inScope(makeItem({ categoryId: 'leaf' }), scope)).toBe(true);
    expect(inScope(makeItem({ categoryId: 'else' }), scope)).toBe(false);
    expect(inScope(makeItem(), categoryScope(cats, OTHER_CATEGORY))).toBe(true);
    expect(inScope(makeItem({ categoryId: 'leaf' }), null)).toBe(true);
  });

  it('分类的等级范围包含下级，并计入跳蚤解锁等级', () => {
    const data: MarketData = {
      fetchedAt: '2026-10-31T00:00:00.000Z',
      gameMode: 'pve',
      fleaMinLevel: 15,
      feeRates: { offer: 0.05, requirement: 0.05 },
      traders: [],
      categories: [
        { id: 'root', name: '根', parentId: null },
        { id: 'leaf', name: '叶', parentId: 'root' },
        { id: 'empty', name: '空', parentId: null },
      ],
      items: [
        makeItem({ categoryId: 'leaf', flea: withFlea(1, { minLevel: 30 }) }),
        makeItem({ categoryId: 'root', flea: withFlea(1, { minLevel: 0 }) }),
        makeItem({ categoryId: 'empty', flea: null }),
        makeItem({ flea: withFlea(1, { minLevel: 20 }) }),
      ],
    };
    const ranges = categoryLevelRanges(data);
    expect(ranges.get('root')).toEqual({ min: 15, max: 30 });
    expect(ranges.get('leaf')).toEqual({ min: 30, max: 30 });
    expect(ranges.has('empty')).toBe(false);
    expect(ranges.get(OTHER_CATEGORY)).toEqual({ min: 20, max: 20 });
    expect(levelRangeText(ranges.get('root')!)).toBe('15–30 级');
    expect(levelRangeText(ranges.get('leaf')!)).toBe('30 级');
  });

  it('超过 7 天的价格算旧', () => {
    const flea = withFlea(1, { scannedAt: '2026-10-20T00:00:00.000Z' });
    expect(isStale(flea, '2026-10-31T00:00:00.000Z')).toBe(true);
    expect(isStale(flea, '2026-10-25T00:00:00.000Z')).toBe(false);
  });
});

describe('上架手续费', () => {
  const listing: ListingOptions = {
    rates: { offer: 0.05, requirement: 0.05 },
    count: 1,
    requireAll: false,
    intelCenterLevel: 0,
    managementLevel: 0,
  };

  it('各排行指标分别取价，过期跳蚤价不影响商人收购', () => {
    const item = makeItem({ width: 2 });
    const freshnessReference = '2026-11-07T00:00:00.000Z';
    expect(ladderRows([item], { ...options, metric: 'flea' })[0].score).toBe(1000);
    expect(ladderRows([item], { ...options, metric: 'net', listing })[0].score).toBe(listingNet(800, 1000, listing));
    expect(ladderRows([item], { ...options, metric: 'flea', freshnessReference })).toEqual([]);
    expect(ladderRows([item], { ...options, metric: 'sell', freshnessReference })[0].score).toBe(500);
  });

  it('按公式计算，要价等于基础价时两项相等', () => {
    expect(listingFee(10000, 10000, listing)).toBe(1000);
    expect(listingFee(10000, 30000, listing)).toBe(3056);
    expect(listingFee(10000, 5000, listing)).toBeLessThan(1000);
  });

  it('情报中心 3 级才减免，技能只在减免生效时起作用', () => {
    expect(listingFee(10000, 30000, { ...listing, intelCenterLevel: 2, managementLevel: 50 })).toBe(3056);
    expect(listingFee(10000, 30000, { ...listing, intelCenterLevel: 3 })).toBe(2139);
    expect(listingFee(10000, 30000, { ...listing, intelCenterLevel: 3, managementLevel: 50 })).toBe(1681);
    expect(feeDiscount(3, 51)).toBeCloseTo(0.453);
    expect(feeDiscount(0, 51)).toBe(0);
  });

  it('多件按单价乘数量，整组出售的价格是总价', () => {
    const many = { ...listing, count: 10 };
    expect(listingFee(1000, 1000, many)).toBe(1000);
    expect(listingGross(1000, many)).toBe(10000);
    const bundle = { ...many, requireAll: true };
    expect(listingFee(1000, 10000, bundle)).toBe(1000);
    expect(listingGross(10000, bundle)).toBe(10000);
    expect(listingNet(1000, 10000, bundle)).toBe(9000);
  });

  it('最大利润价和逐个价格比较的结果一致', () => {
    const cases: [number, ListingOptions][] = [
      [1000, listing],
      [37, { ...listing, intelCenterLevel: 3, managementLevel: 51 }],
      [1000, { ...listing, count: 3 }],
      [200, { ...listing, count: 5, requireAll: true }],
    ];
    for (const [base, options] of cases) {
      const best = bestListingPrice(base, options);
      let bruteNet = -Infinity;
      for (let price = 1; price <= 300_000; price += 1) {
        bruteNet = Math.max(bruteNet, listingNet(base, price, options));
      }
      expect(listingNet(base, best, options)).toBe(bruteNet);
      expect(best).toBeGreaterThan(base);
    }
  });

  it('最高减免时手续费更低，最大利润价更高', () => {
    const top = withMaxDiscount(listing);
    expect(feeDiscount(top.intelCenterLevel, top.managementLevel)).toBeCloseTo(0.453);
    expect(listingFee(10000, 30000, top)).toBeLessThan(listingFee(10000, 30000, listing));
    expect(bestListingPrice(1000, top)).toBeGreaterThan(bestListingPrice(1000, listing));
    expect(withMaxDiscount({ ...listing, count: 4, requireAll: true }).count).toBe(4);
  });

  it('曲线范围包含基础价、跳蚤价和最大利润价，刻度整齐', () => {
    expect(curvePriceRange(1000, 500, 50000, listing)).toEqual({ low: 100, high: 100000 });
    expect(curvePriceRange(1000, null, 50000, listing).low).toBe(200);
    expect(curvePriceRange(1000, 5000, 60000, { ...listing, count: 3, requireAll: true }).low).toBe(600);
    expect(curvePriceRange(2, 1, 100, listing).low).toBe(1);
    expect(priceTicks(150, 1200)).toEqual([200, 500, 1000]);
    expect(niceStep(1000, 4)).toBe(250);
    expect(niceStep(90, 4)).toBe(25);
    expect(niceStep(3_000_000, 4)).toBe(1_000_000);
  });

  it('不能上架和没有基础价的物品不参与计算', () => {
    expect(canListOnFlea(makeItem())).toBe(true);
    expect(canListOnFlea(makeItem({ noFlea: true }))).toBe(false);
    expect(canListOnFlea(makeItem({ basePrice: 0 }))).toBe(false);
  });

  it('损坏的技能设置回退到 0，超范围时取边界', () => {
    expect(parseManagementLevel(null)).toBe(0);
    expect(parseManagementLevel('{坏的')).toBe(0);
    expect(parseManagementLevel('{"managementLevel":"20"}')).toBe(0);
    expect(parseManagementLevel('{"managementLevel":999}')).toBe(MAX_MANAGEMENT_LEVEL);
    expect(parseManagementLevel('{"managementLevel":-3}')).toBe(0);
    expect(parseManagementLevel('{"managementLevel":22.8}')).toBe(22);
  });
});

describe('刷新进度', () => {
  it('每 5% 一档，文件变大也不超过 95%', () => {
    expect(downloadPercent(0)).toBe(0);
    expect(downloadPercent(949_999)).toBe(0);
    expect(downloadPercent(950_000)).toBe(5);
    expect(downloadPercent(9_500_000)).toBe(50);
    expect(downloadPercent(19_000_000)).toBe(95);
    expect(downloadPercent(40_000_000)).toBe(95);
  });
});

describe('设置', () => {
  it('损坏或超范围的设置安全回退', () => {
    expect(parseSettings(null).playerLevel).toBe(DEFAULT_PLAYER_LEVEL);
    expect(parseSettings('{坏的').playerLevel).toBe(DEFAULT_PLAYER_LEVEL);
    expect(parseSettings('{"playerLevel":"20"}').playerLevel).toBe(DEFAULT_PLAYER_LEVEL);
    expect(parseSettings('{"playerLevel":999}').playerLevel).toBe(MAX_PLAYER_LEVEL);
    expect(parseSettings('{"playerLevel":0}').playerLevel).toBe(1);
    expect(parseSettings('{"playerLevel":22.8}').playerLevel).toBe(22);
  });

  it('损坏的收藏安全回退，只保留字符串 id', () => {
    expect(parseFavorites(null)).toEqual(new Set());
    expect(parseFavorites('{坏的')).toEqual(new Set());
    expect(parseFavorites('{"a":1}')).toEqual(new Set());
    expect(parseFavorites('["a",1,"a","b"]')).toEqual(new Set(['a', 'b']));
  });

  it('识别不是快照的内容', () => {
    expect(isMarketData(null)).toBe(false);
    expect(isMarketData({ items: [] })).toBe(false);
    expect(isMarketData({ items: [], traders: [], categories: [] })).toBe(false);
  });
});

describe('真实快照', () => {
  const real = snapshot as MarketData;

  it('结构完整，所有价格是正数，没有买入字段', () => {
    expect(isMarketData(real)).toBe(true);
    expect(real.gameMode).toBe('pve');
    expect(real.items.length).toBeGreaterThan(3000);
    for (const item of real.items) {
      expect(item.flea !== null || item.sell.length > 0).toBe(true);
      expect(item.width * item.height).toBeGreaterThan(0);
      expect(typeof item.basePrice).toBe('number');
      for (const offer of item.sell) expect(offer.price).toBeGreaterThan(0);
      expect(item).not.toHaveProperty('buyFromTrader');
    }
  });

  it('收购价的商人和物品的分类都能对上', () => {
    const traders = new Set(real.traders.map((t) => t.id));
    const categories = new Set(real.categories.map((c) => c.id));
    for (const item of real.items) {
      for (const offer of item.sell) expect(traders.has(offer.traderId)).toBe(true);
      if (item.categoryId) expect(categories.has(item.categoryId)).toBe(true);
    }
  });

  it('分类名称可以直接显示，父子关系能追溯到大类', () => {
    const byId = new Map(real.categories.map((category) => [category.id, category]));
    expect(byId.size).toBe(real.categories.length);
    for (const category of real.categories) {
      expect(category.name.trim()).not.toBe('');
      expect(category.name).not.toMatch(/^\[!\]|\[!\]$/);
      const seen = new Set([category.id]);
      let parentId = category.parentId;
      while (parentId) {
        expect(byId.has(parentId)).toBe(true);
        expect(seen.has(parentId)).toBe(false);
        seen.add(parentId);
        parentId = byId.get(parentId)!.parentId;
      }
    }
  });

  it('天梯不含未组装的枪，名次连续', () => {
    const rows = ladderRows(real.items, { playerLevel: 40, fleaMinLevel: real.fleaMinLevel });
    expect(rows.length).toBeGreaterThan(3000);
    expect(rows.some((r) => r.item.isGun && r.item.width * r.item.height === 1)).toBe(false);
    rows.forEach((row, index) => expect(row.rank).toBe(index + 1));
  });
});
