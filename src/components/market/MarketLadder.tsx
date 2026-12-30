import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import {
  categoryScope,
  inScope,
  ladderRows,
  matchesQuery,
  orderedCategories,
  OTHER_CATEGORY,
  type MarketData,
} from '../../lib/market';
import { FleaBadges, ItemCell, ItemPriceDetail, rub, traderNames, usePaged } from './shared';

const COLUMNS = 6;
const PREFERENCES_KEY = 'tarkov-market-ladder-v1';
type Preferences = Record<string, { ascending: boolean; ignoreThinOffers: boolean }>;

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
}: {
  data: MarketData;
  query: string;
  playerLevel: number;
}) {
  const selectId = useId();
  const [selected, setSelected] = useState('');
  const [preferences, setPreferences] = useState(readPreferences);
  const [openId, setOpenId] = useState<string | null>(null);
  const names = useMemo(() => traderNames(data), [data]);
  const categories = useMemo(() => orderedCategories(data.categories), [data.categories]);
  const hasOther = useMemo(() => data.items.some((item) => item.categoryId === null), [data.items]);
  const selectionExists = selected === OTHER_CATEGORY
    ? hasOther
    : categories.some(({ category }) => category.id === selected);
  const categoryId = selectionExists ? selected : '';
  const ascending = preferences[categoryId]?.ascending === true;
  const ignoreThinOffers = preferences[categoryId]?.ignoreThinOffers !== false;

  useEffect(() => {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // 当前页面仍可使用这些设置。
    }
  }, [preferences]);

  const ladder = useMemo(() => {
    const scope = categoryId ? categoryScope(data.categories, categoryId) : null;
    return ladderRows(data.items.filter((item) => inScope(item, scope)), {
      playerLevel,
      fleaMinLevel: data.fleaMinLevel,
      ignoreThinOffers,
    });
  }, [data, categoryId, playerLevel, ignoreThinOffers]);
  const rows = useMemo(() => {
    const filtered = ladder.filter((row) => matchesQuery(row.item, query));
    return ascending ? filtered.reverse() : filtered;
  }, [ladder, query, ascending]);

  const { shown, more } = usePaged(rows, `${categoryId}|${query}|${ascending}|${ignoreThinOffers}|${playerLevel}`);

  return (
    <div className="market-page">
      <search className="market-filters" aria-label="天梯筛选">
        <div className="ladder-category-filter">
          <label htmlFor={selectId}>分类</label>
          <select id={selectId} value={categoryId} onChange={(e) => setSelected(e.target.value)}>
            <option value="">全部分类</option>
            {categories.map(({ category, depth }) => (
              <option key={category.id} value={category.id}>
                {`${'　'.repeat(depth)}${category.name}`}
              </option>
            ))}
            {hasOther && <option value={OTHER_CATEGORY}>其他（未分类）</option>}
          </select>
        </div>
        <label className="toggle">
          <input
            type="checkbox"
            checked={ignoreThinOffers}
            onChange={(e) => setPreferences({
              ...preferences,
              [categoryId]: { ascending, ignoreThinOffers: e.target.checked },
            })}
          />
          忽略挂单少于 3 个的跳蚤价
        </label>
        <button
          type="button"
          onClick={() => setPreferences({
            ...preferences,
            [categoryId]: { ascending: !ascending, ignoreThinOffers },
          })}
        >
          {ascending ? '单格价从低到高' : '单格价从高到低'}
        </button>
        <span className="market-count">{rows.length} 个物品</span>
      </search>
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
                采用的价格
              </th>
              <th scope="col" className="optional">
                来源
              </th>
              <th
                scope="col"
                className="num"
                title="采用的价格 ÷ 格数。跳蚤最低价低于商人收购价时用商人价，否则用跳蚤价；未组装的枪不参与排名。"
              >
                单格价
              </th>
              <th scope="col" className="row-arrow" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const open = openId === row.item.id;
              const toggle = () => setOpenId(open ? null : row.item.id);
              const source = row.source.kind === 'flea' ? '跳蚤' : (names.get(row.source.traderId) ?? '商人');
              const badges = row.source.kind === 'flea' && <FleaBadges item={row.item} fetchedAt={data.fetchedAt} />;
              return (
                <Fragment key={row.item.id}>
                  <tr className={open ? 'open' : undefined} onClick={toggle}>
                    <td className="num rank">{row.rank}</td>
                    <td>
                      <ItemCell item={row.item} open={open} onToggle={toggle} />
                    </td>
                    <td className="num optional">
                      <span className="price">{rub(row.price)}</span>
                      {badges}
                    </td>
                    <td className="optional">{source}</td>
                    <td className="num per-cell">
                      {rub(row.perCell)}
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
    </div>
  );
}
