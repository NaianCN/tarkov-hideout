import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import {
  categoryScope,
  inScope,
  ladderRows,
  matchesQuery,
  categoryTops,
  type LadderOptions,
  OTHER_CATEGORY,
  type MarketData,
} from '../../lib/market';
import { ResponsivePanel } from '../ResponsivePanel';
import { builtLevel } from '../../lib/progress';
import { data as hideout, useProgress } from '../../store';
import { readManagementLevel } from './FeeCalculator';
import { CategoryTops } from './CategoryTops';
import { useFavorites, FleaBadges, ItemCell, ItemPriceDetail, rub, traderNames, usePaged } from './shared';

const COLUMNS = 6;
const PREFERENCES_KEY = 'tarkov-market-ladder-v1';
const metrics = { perCell: '单格价', flea: '跳蚤最低价', sell: '商人收购价', net: '税后收入' };
type Metric = keyof typeof metrics;
type Preference = {
  ascending?: boolean;
  ignoreThinOffers?: boolean;
  ignoreStale?: boolean;
  metric?: Metric;
  limit?: number;
  cardLimit?: number;
  depth?: number;
  favoritesOnly?: boolean;
};
type Preferences = Record<string, Preference>;
const intel = hideout.stations.find((s) => s.slug === 'intelligence-center');

function readPreferences(): Preferences {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

export function MarketLadder({
  data,
  query,
  playerLevel,
  categoryId,
  cards,
}: {
  data: MarketData;
  query: string;
  playerLevel: number;
  categoryId: string;
  cards: boolean;
}) {
  const selectId = useId();
  const [preferences, setPreferences] = useState(readPreferences);
  const [openId, setOpenId] = useState<string | null>(null);
  const names = useMemo(() => traderNames(data), [data]);
  const { favorites } = useFavorites();
  const { progress } = useProgress();
  const prefs = preferences[categoryId] ?? {};
  const update = (patch: Preference) => setPreferences({ ...preferences, [categoryId]: { ...prefs, ...patch } });
  const ascending = prefs.ascending === true;
  const ignoreThinOffers = prefs.ignoreThinOffers !== false;
  const metric = prefs.metric && Object.hasOwnProperty.call(metrics, prefs.metric) ? prefs.metric : 'perCell';
  const limit = cards ? (prefs.cardLimit ?? 3) : (prefs.limit ?? 0);
  const depth = prefs.depth === 1 || prefs.depth === 3 ? prefs.depth : 2;
  const intelCenterLevel = intel ? builtLevel(progress, intel.id) : 0;
  const managementLevel = metric === 'net' ? readManagementLevel() : 0;
  useEffect(() => {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      /* 无法持久化时仍保留本页设置。 */
    }
  }, [preferences]);
  const ladder = useMemo(() => {
    const scope = categoryId ? categoryScope(data.categories, categoryId) : null;
    const options: LadderOptions = {
      playerLevel,
      fleaMinLevel: data.fleaMinLevel,
      ignoreThinOffers,
      metric,
      freshnessReference: prefs.ignoreStale ? data.fetchedAt : undefined,
      listing: { rates: data.feeRates, count: 1, requireAll: false, intelCenterLevel, managementLevel },
    };
    return ladderRows(
      data.items.filter((item) => inScope(item, scope) && (!prefs.favoritesOnly || favorites.has(item.id))),
      options,
    );
  }, [
    data,
    categoryId,
    playerLevel,
    ignoreThinOffers,
    metric,
    prefs.ignoreStale,
    prefs.favoritesOnly,
    favorites,
    intelCenterLevel,
    managementLevel,
  ]);
  const filtered = useMemo(() => ladder.filter((row) => matchesQuery(row.item, query)), [ladder, query]);
  const rows = useMemo(() => {
    const first = limit ? filtered.slice(0, limit) : filtered;
    return ascending ? [...first].reverse() : first;
  }, [filtered, limit, ascending]);
  const groups = useMemo(() => {
    if (!cards) return [];
    const categories = [...data.categories, { id: OTHER_CATEGORY, name: '未分类', parentId: null }];
    return categoryTops(categories, filtered, limit || Infinity, depth);
  }, [cards, data, filtered, limit, depth]);
  const { shown, more } = usePaged(rows, JSON.stringify([categoryId, query, playerLevel, prefs]));
  return (
    <div className="market-page">
      <search className="market-filters" aria-label="天梯筛选">
        <label htmlFor={selectId}>排行依据</label>
        <select
          aria-label="排行依据"
          id={selectId}
          value={metric}
          onChange={(e) => update({ metric: e.target.value as Metric })}
        >
          {Object.entries(metrics).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <ResponsivePanel label="排行设置">
          {() => (
            <div className="filter-set">
              <label>
                {cards ? '每类' : '显示'}{' '}
                <select
                  value={limit}
                  onChange={(e) =>
                    update(cards ? { cardLimit: Number(e.target.value) } : { limit: Number(e.target.value) })
                  }
                >
                  {[3, 5, 10, 20, 0].map((n) => (
                    <option key={n} value={n}>
                      {n ? `前 ${n} 名` : '全部'}
                    </option>
                  ))}
                </select>
              </label>
              {cards && (
                <label>
                  分类层级{' '}
                  <select value={depth} onChange={(e) => update({ depth: Number(e.target.value) })}>
                    <option value="1">一级</option>
                    <option value="2">二级</option>
                    <option value="3">三级</option>
                  </select>
                </label>
              )}
              <button type="button" onClick={() => update({ ascending: !ascending })}>
                {ascending ? '从低到高' : '从高到低'}
              </button>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={!!prefs.favoritesOnly}
                  onChange={(e) => update({ favoritesOnly: e.target.checked })}
                />
                只看收藏
              </label>
              {metric !== 'sell' && (
                <>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={ignoreThinOffers}
                      onChange={(e) => update({ ignoreThinOffers: e.target.checked })}
                    />
                    忽略少于 3 单的跳蚤价
                  </label>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={!!prefs.ignoreStale}
                      onChange={(e) => update({ ignoreStale: e.target.checked })}
                    />
                    忽略过期跳蚤价
                  </label>
                </>
              )}
            </div>
          )}
        </ResponsivePanel>
        {!cards && <span className="market-count">{rows.length} 个物品</span>}
      </search>
      {metric === 'net' && (
        <p className="market-note">按跳蚤最低价单件出售，扣除当前情报中心和管理技能折扣后的手续费。</p>
      )}
      {cards ? (
        <CategoryTops groups={groups} names={names} data={data} ascending={ascending} playerLevel={playerLevel} />
      ) : (
        <>
          {rows.length === 0 ? (
            <p className="empty">没有符合条件的物品。</p>
          ) : (
            <table className="market-table ladder">
              <thead>
                <tr>
                  <th scope="col" className="num rank">
                    名次
                  </th>
                  <th scope="col">物品</th>
                  <th scope="col" className="num optional">
                    {metric === 'perCell' ? '采用的价格' : '占用格数'}
                  </th>
                  <th scope="col" className="optional">
                    来源
                  </th>
                  <th scope="col" className="num">
                    {metrics[metric]}
                  </th>
                  <th scope="col" className="row-arrow" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => {
                  const open = openId === row.item.id;
                  const toggle = () => setOpenId(open ? null : row.item.id);
                  const source = row.source.kind === 'flea' ? '跳蚤' : (names.get(row.source.traderId) ?? '商人');
                  const badges = row.source.kind === 'flea' && (
                    <FleaBadges item={row.item} fetchedAt={data.fetchedAt} />
                  );
                  return (
                    <Fragment key={row.item.id}>
                      <tr className={open ? 'open' : undefined} onClick={toggle}>
                        <td className="num rank">{row.rank}</td>
                        <td>
                          <ItemCell item={row.item} open={open} onToggle={toggle} />
                        </td>
                        <td className="num optional">
                          <span className="price">
                            {metric === 'perCell' ? rub(row.price) : row.item.width * row.item.height}
                          </span>
                          {badges}
                        </td>
                        <td className="optional">{source}</td>
                        <td className="num per-cell">
                          {rub(row.score)}
                          <span className="source-inline">
                            {source}
                            {badges}
                          </span>
                        </td>
                        <td className="row-arrow" aria-hidden="true">
                          {open ? '−' : '+'}
                        </td>
                      </tr>
                      {open && (
                        <tr className="detail-row">
                          <td colSpan={COLUMNS}>
                            <ItemPriceDetail item={row.item} data={data} playerLevel={playerLevel} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
          {more}
        </>
      )}
    </div>
  );
}
