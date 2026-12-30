import { useEffect, useMemo, useState } from 'react';
import {
  bestListingPrice,
  canListOnFlea,
  clampManagementLevel,
  compareNames,
  feeDiscount,
  listingFee,
  listingGross,
  matchesQuery,
  MAX_MANAGEMENT_LEVEL,
  parseManagementLevel,
  type ListingOptions,
  type MarketData,
  type MarketItem,
} from '../../lib/market';
import { builtLevel } from '../../lib/progress';
import { GroupedInput } from '../GroupedInput';
import { data as hideout, useProgress } from '../../store';
import { ProfitCurve } from './ProfitCurve';
import { ItemName, rub, usePaged, useFavorites } from './shared';

const FEE_SETTINGS_KEY = 'tarkov-market-fee-v1';
const MAX_PRICE_DIGITS = 11;
const MAX_COUNT_DIGITS = 5;

const intelCenter = hideout.stations.find((station) => station.slug === 'intelligence-center');

// 切到别的子页再回来时保留选中的物品
let rememberedItemId: string | null = null;

export function readManagementLevel() {
  try {
    return parseManagementLevel(localStorage.getItem(FEE_SETTINGS_KEY));
  } catch {
    return 0;
  }
}

function parseWhole(text: string): number | null {
  const value = Number(text);
  return value >= 1 ? value : null;
}

const percent = (value: number) => `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`;

/** 没有跳蚤价的物品从基础价开始填 */
const startingUnitPrice = (item: MarketItem) => item.flea?.low ?? item.basePrice;

export function FeeCalculator({
  data,
  query,
  initialItem,
}: {
  data: MarketData;
  query: string;
  initialItem?: MarketItem;
}) {
  const { progress } = useProgress();
  const { favorites } = useFavorites();
  const [itemId, setItemId] = useState(initialItem?.id ?? rememberedItemId);
  const [priceText, setPriceText] = useState(() => {
    const item = initialItem ?? data.items.find((candidate) => candidate.id === rememberedItemId);
    return item ? String(startingUnitPrice(item)) : '';
  });
  const [countText, setCountText] = useState('1');
  const [requireAll, setRequireAll] = useState(false);
  const [managementLevel, setManagementLevel] = useState(readManagementLevel);

  useEffect(() => {
    if (!initialItem) rememberedItemId = itemId;
  }, [itemId, initialItem]);

  useEffect(() => {
    try {
      localStorage.setItem(FEE_SETTINGS_KEY, JSON.stringify({ managementLevel }));
    } catch {
      // 存不了时本次仍然可用，下次回到 0 级
    }
  }, [managementLevel]);

  const searching = query.trim() !== '';
  const matches = useMemo(
    () =>
      initialItem
        ? []
        : data.items
            .filter((item) => (searching ? matchesQuery(item, query) : favorites.has(item.id)))
            .sort(compareNames),
    [data, query, searching, favorites, initialItem],
  );
  const { shown, more } = usePaged(matches, query);

  const item = data.items.find((candidate) => candidate.id === itemId && canListOnFlea(candidate)) ?? null;
  const intelCenterLevel = intelCenter ? builtLevel(progress, intelCenter.id) : 0;
  const discount = feeDiscount(intelCenterLevel, managementLevel);
  const count = parseWhole(countText) ?? 1;
  const price = parseWhole(priceText);
  const options: ListingOptions = { rates: data.feeRates, count, requireAll, intelCenterLevel, managementLevel };

  const select = (next: MarketItem) => {
    setItemId(next.id);
    setPriceText(String(startingUnitPrice(next) * (requireAll ? count : 1)));
  };

  // 切换后是同一批物品，单价和总价互相换算，避免价格突然差 count 倍
  const changeRequireAll = (next: boolean) => {
    setRequireAll(next);
    if (price !== null) setPriceText(String(next ? price * count : Math.max(1, Math.round(price / count))));
  };

  const best = item ? bestListingPrice(item.basePrice, options) : 0;
  const gross = price === null ? 0 : listingGross(price, options);
  const fee = item && price !== null ? listingFee(item.basePrice, price, options) : 0;
  const net = gross - fee;
  const fleaPrice = item?.flea ? item.flea.low * (requireAll ? count : 1) : null;
  const aboveMarket = fleaPrice !== null && price !== null && price > fleaPrice;

  return (
    <div className="fee-page">
      {!initialItem && (
        <section className="fee-picker" aria-label="选择物品">
          <h3>{searching ? `搜索结果（${matches.length}）` : '收藏的物品'}</h3>
          {matches.length === 0 ? (
            <p className="empty">{searching ? '没有符合的物品。' : '搜索物品，或收藏后在这里选。'}</p>
          ) : (
            <ul>
              {shown.map((option) => {
                const listable = canListOnFlea(option);
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      className="fee-option"
                      aria-pressed={option.id === item?.id}
                      disabled={!listable}
                      onClick={() => select(option)}
                    >
                      <ItemName item={option} />
                      {listable ? (
                        <span className="price">{option.flea ? rub(option.flea.low) : '暂无挂单'}</span>
                      ) : (
                        <span className="price-none">跳蚤不可售</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {more}
        </section>
      )}

      <section className="fee-calc" aria-label="手续费计算">
        {!item ? (
          <p className="empty">先选择一个物品。</p>
        ) : (
          <>
            <ItemName item={item} />
            <div className="fee-main">
              <div className="fee-form">
                <div className="fee-fields">
                  <label>
                    {requireAll ? '整组总价' : '上架单价'}
                    <GroupedInput value={priceText} onChange={setPriceText} maxDigits={MAX_PRICE_DIGITS} />
                  </label>
                  <label>
                    数量
                    <GroupedInput
                      value={countText}
                      onChange={setCountText}
                      maxDigits={MAX_COUNT_DIGITS}
                      onBlur={() => setCountText(String(count))}
                    />
                  </label>
                </div>
                <div className="fee-actions">
                  <button type="button" className="primary" onClick={() => setPriceText(String(best))}>
                    最大利润价
                  </button>
                  {fleaPrice !== null && (
                    <button type="button" onClick={() => setPriceText(String(fleaPrice))}>
                      跳蚤最低价
                    </button>
                  )}
                  <label className="toggle">
                    <input type="checkbox" checked={requireAll} onChange={(e) => changeRequireAll(e.target.checked)} />
                    整组出售
                  </label>
                </div>

                {price === null ? (
                  <p className="empty">输入大于 0 的价格。</p>
                ) : (
                  <dl className="price-facts">
                    <div>
                      <dt>上架总价</dt>
                      <dd className="price">{rub(gross)}</dd>
                    </div>
                    <div>
                      <dt>手续费</dt>
                      <dd className="price">
                        {rub(fee)}（{percent(fee / gross)}）
                      </dd>
                    </div>
                    <div className="fee-net">
                      <dt>税后收入</dt>
                      <dd className={net < 0 ? 'price loss' : 'price'}>{rub(net)}</dd>
                    </div>
                    {count > 1 && (
                      <div>
                        <dt>税后单价</dt>
                        <dd className="price">{rub(net / count)}</dd>
                      </div>
                    )}
                  </dl>
                )}
                {aboveMarket && (
                  <p className="fee-warning" role="status">
                    高于跳蚤最低价 {percent(price / fleaPrice - 1)}，可能卖不出去。
                  </p>
                )}

                <dl className="price-facts fee-factors">
                  <div>
                    <dt>基础价</dt>
                    <dd className="price">{rub(item.basePrice)}</dd>
                  </div>
                  <div>
                    <dt>情报中心</dt>
                    <dd className="price">{intelCenterLevel} 级</dd>
                  </div>
                  <div>
                    <dt>
                      <label htmlFor="fee-management">藏身处管理技能</label>
                    </dt>
                    <dd>
                      <input
                        id="fee-management"
                        className="fee-skill"
                        type="number"
                        min={0}
                        max={MAX_MANAGEMENT_LEVEL}
                        value={managementLevel}
                        onChange={(e) => setManagementLevel(clampManagementLevel(Number(e.target.value)))}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>减免</dt>
                    <dd className="price">{discount > 0 ? percent(discount) : '无（需情报中心 3 级）'}</dd>
                  </div>
                </dl>
              </div>

              <div className="fee-chart">
                <h3>税后收入曲线</h3>
                <ProfitCurve
                  basePrice={item.basePrice}
                  options={options}
                  price={price}
                  best={best}
                  fleaPrice={fleaPrice}
                  onPick={(picked) => setPriceText(String(picked))}
                />
                <p className="market-note">
                  横轴是上架{requireAll ? '总价' : '单价'}（对数），点曲线可选价。公式未计入耐久等物品状态。
                </p>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
