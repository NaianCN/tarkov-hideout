// 下载 PVE 价格并精简成市场数据。页面的“刷新价格”和 scripts/fetch-market.mjs 共用这一份逻辑。
const GAME_MODE = 'pve';
const BASE = `https://json.tarkov.dev/${GAME_MODE}`;
const MIN_ITEMS = 3000;
const HELMETS_CATEGORY = '5b47574386f77428ca22b330';
// 上游暂缺这些分类的中英文名。弹药包按实际内容对应到子弹口径。
const CATEGORY_FALLBACKS = {
  '6af31f39a93832c705068322': '信号弹',
  '6b213c1e8ee9b4baac0677d1': '5.56×45毫米 北约',
  '6b213af8c87b31890c0509e5': '7.62×54毫米R',
  '6b213bd70c42911d9e017ea4': '7.62×39毫米',
  '6b213da450e17363f206c2c7': '9×18毫米 马卡洛夫',
  '6b213c3d62e2e5611d09c5f3': '5.45×39毫米',
  '6b213d3939e0224285001f43': '9×19毫米',
  '6b213a5b8759af5da001af62': '12/70',
  '6b213bad50e17363f206c2c3': '9×39毫米',
  '6b213b4c122ad430670514b3': '12.7×55毫米',
  '6b213ae3f83755652b0acf87': '.338 拉普阿马格南',
  '6b213b238759af5da001af65': '7.62×51毫米 北约',
  '6b213bc32bc55d3cc2030887': '.300 Blackout',
  '6b213c7aa0eb5c87a808ee72': '5.7×28毫米',
  '6b213cb050e17363f206c2c5': '4.6×30毫米',
  '6b213cfe8ee9b4baac0677d3': '9×21毫米 久尔扎',
  '6b213cec53a9f8960a0b90b2': '.45 ACP',
  '6b213cd60c42911d9e017ea6': '.357 马格南',
  '6b213b703321a2eed9071590': '.366 TKM',
  '6b213a172bc55d3cc2030885': '20/70',
  '6b2139e0e3dfe5f7ad02cb7b': '23×75毫米',
  '6b213d583321a2eed9071592': '7.62×25毫米 托卡列夫',
  '6b213cc8d413c59a8206b522': '.50 AE',
  '6b213b3024cbec14ec0835ec': '6.8×51毫米',
  '6b213b0c89a96dcb65090603': '.308 ME',
  '6b213a6cc87b31890c0509e2': '.50 BMG',
  '6b213ad0e3dfe5f7ad02cb7d': '9.3×64毫米',
  '6b213bfbfe8088265a0678d2': '5.8×42毫米',
};

async function fetchJson(name, onBytes) {
  // CDN 可能有缓存，让它先确认有没有新版本
  const res = await fetch(`${BASE}/${name}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`下载 ${name} 失败：HTTP ${res.status}`);
  if (!onBytes || !res.body) return res.json();
  const counted = new TransformStream({
    transform(chunk, controller) {
      onBytes(chunk.length);
      controller.enqueue(chunk);
    },
  });
  return new Response(res.body.pipeThrough(counted)).json();
}

const defaultIcon = (id) => `https://assets.tarkov.dev/${id}-icon.webp`;

// 基础价只有 0 或 1 的物品，商人收购价是 0，等于不收
const sellOffers = (item) => (item.sellToTrader ?? []).filter((offer) => offer.priceRUB > 0);

// onBytes 收到解压后新到的字节数，四个文件的合计约 19MB
export async function downloadMarket(onBytes) {
  const [items, itemsZh, traders, tradersZh] = await Promise.all([
    fetchJson('items', onBytes),
    fetchJson('items_zh', onBytes),
    fetchJson('traders', onBytes),
    fetchJson('traders_zh', onBytes),
  ]);
  const zh = { ...itemsZh.data, ...tradersZh.data };
  const { fleaMarket, handbookCategories } = items.data;

  // 缺中文时回退到英文；翻译键本身不能显示给用户
  const english = items.translations?.en ?? {};
  let missingZh = 0;
  const translate = (key, fallback) => {
    if (zh[key]) return zh[key];
    missingZh += 1;
    return english[key] ?? fallback;
  };

  const output = Object.values(items.data.items)
    .filter((item) => item.lastLowPrice > 0 || sellOffers(item).length > 0)
    .map((item) => {
      const entry = {
        id: item.id,
        name: translate(item.name, item.normalizedName),
        shortName: translate(item.shortName, item.normalizedName),
        basePrice: item.basePrice,
        width: item.width,
        height: item.height,
        categoryId: item.handbookCategories?.[0] ?? null,
        isGun: item.types.includes('gun'),
        noFlea: item.types.includes('noFlea'),
        flea:
          item.lastLowPrice > 0
            ? {
                low: item.lastLowPrice,
                avg: item.avg24hPrice,
                change: item.changeLast48hPercent ?? null,
                offers: item.lastOfferCount ?? 0,
                scannedAt: item.lastScan,
                minLevel: item.minLevelForFlea,
              }
            : null,
        // priceRUB 已把美元和欧元折算成卢布
        sell: sellOffers(item).map((offer) => ({ traderId: offer.trader, price: offer.priceRUB })),
      };
      if (item.iconLink !== defaultIcon(item.id)) entry.icon = item.iconLink;
      return entry;
    });

  const usedTraders = new Set(output.flatMap((item) => item.sell.map((offer) => offer.traderId)));
  const traderList = Object.values(traders.data)
    .filter((trader) => usedTraders.has(trader.id))
    .map((trader) => ({ id: trader.id, name: translate(trader.name, trader.normalizedName) }));

  const categories = Object.values(handbookCategories).map((category) => {
    let name = translate(category.name, category.normalizedName).trim().replace(/^\[!\]|\[!\]$/g, '').trim();
    // 1.3.5.0 将头饰移出旧分类。
    if (category.id === HELMETS_CATEGORY && name === '头部装备') name = '头盔';
    if (!name) name = CATEGORY_FALLBACKS[category.id];
    if (!name) throw new Error(`分类 ${category.id} 缺少名称`);
    return { id: category.id, name, parentId: category.parent ?? null };
  });

  const withFlea = output.filter((item) => item.flea).length;
  const withSell = output.filter((item) => item.sell.length > 0).length;
  if (output.length < MIN_ITEMS) throw new Error(`只有 ${output.length} 个物品，少于 ${MIN_ITEMS}`);
  if (withFlea === 0) throw new Error('没有任何跳蚤价格');
  if (withSell === 0) throw new Error('没有任何商人收购价');
  if (!(fleaMarket?.minPlayerLevel > 0)) throw new Error('缺少跳蚤市场解锁等级');
  if (!(fleaMarket.sellOfferFeeRate > 0 && fleaMarket.sellRequirementFeeRate > 0)) throw new Error('缺少手续费率');
  for (const item of output) {
    if (!(item.width > 0 && item.height > 0)) throw new Error(`${item.id} 的格数无效`);
    if (typeof item.basePrice !== 'number') throw new Error(`${item.id} 缺少基础价`);
  }

  return {
    data: {
      fetchedAt: new Date().toISOString(),
      gameMode: GAME_MODE,
      fleaMinLevel: fleaMarket.minPlayerLevel,
      feeRates: { offer: fleaMarket.sellOfferFeeRate, requirement: fleaMarket.sellRequirementFeeRate },
      traders: traderList,
      categories,
      items: output,
    },
    stats: { withFlea, withSell, missingZh },
  };
}
