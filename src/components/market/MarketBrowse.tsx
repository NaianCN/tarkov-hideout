import { ResponsivePanel } from '../ResponsivePanel';
import { Fragment, useCallback, useMemo, useState } from 'react';
import {
  bestSell,
  categoryScope,
  compareNames,
  fleaAccess,
  hasReliableSize,
  inScope,
  ladderPrice,
  matchesQuery,
  pricePerCell,
  sortBy,
  sortByName,
  type MarketData,
  type MarketItem,
} from '../../lib/market';
import {
  Change,
  FleaPriceCell,
  ItemCell,
  ItemPriceDetail,
  nextSort,
  rub,
  SortHeader,
  SortSelect,
  useViewState,
  usePaged,
  type Sort,
} from './shared';

type SortKey = 'name' | 'low' | 'avg' | 'change' | 'offers' | 'perCell' | 'sell';

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'name', label: '名称' },
  { key: 'low', label: '跳蚤最低价' },
  { key: 'avg', label: '24 小时均价' },
  { key: 'change', label: '48 小时涨跌' },
  { key: 'offers', label: '挂单数' },
  { key: 'perCell', label: '单格价' },
  { key: 'sell', label: '商人最高收购价' },
];

const COLUMNS = 8;

export function MarketBrowse({
  data,
  query,
  playerLevel,
  categoryId,
  include,
  emptyText,
}: {
  data: MarketData;
  query: string;
  playerLevel: number;
  categoryId: string | null;
  include?: Set<string>;
  emptyText?: string;
}) {
  const [onlyBuyable, setOnlyBuyable] = useViewState('buyable', false);
  const [sort, setSort] = useViewState<Sort<SortKey>>('sort', { key: 'low', direction: 'desc' });
  const [openId, setOpenId] = useState<string | null>(null);

  const perCellOf = useCallback(
    (item: MarketItem) => {
      if (!hasReliableSize(item)) return null;
      // 和天梯的默认设置一致，两个页面的单格价才对得上
      const result = ladderPrice(item, { playerLevel, fleaMinLevel: data.fleaMinLevel, ignoreThinOffers: true });
      return result ? pricePerCell(result.price, item) : null;
    },
    [data, playerLevel],
  );

  const sortedRows = useMemo(() => {
    const scope = categoryId ? categoryScope(data.categories, categoryId) : null;
    const filtered = data.items.filter(
      (item) =>
        (!include || include.has(item.id)) &&
        inScope(item, scope) &&
        (!onlyBuyable || fleaAccess(item, playerLevel, data.fleaMinLevel).kind === 'available'),
    );
    const value: Record<Exclude<SortKey, 'name'>, (item: MarketItem) => number | null> = {
      low: (item) => item.flea?.low ?? null,
      avg: (item) => item.flea?.avg ?? null,
      change: (item) => item.flea?.change ?? null,
      offers: (item) => item.flea?.offers ?? null,
      perCell: perCellOf,
      sell: (item) => bestSell(item)?.price ?? null,
    };
    return sort.key === 'name'
      ? sortByName(filtered, sort.direction, compareNames)
      : sortBy(filtered, value[sort.key], sort.direction, compareNames);
  }, [data, categoryId, onlyBuyable, playerLevel, sort, perCellOf, include]);

  const rows = useMemo(
    () => (query.trim() ? sortedRows.filter((item) => matchesQuery(item, query)) : sortedRows),
    [sortedRows, query],
  );

  const { shown, more } = usePaged(
    rows,
    `${categoryId}|${query}|${onlyBuyable}|${playerLevel}|${sort.key}|${sort.direction}`,
  );

  const onSort = (key: SortKey) => setSort(nextSort(sort, key, key === 'name' ? 'asc' : 'desc'));
  const header = (key: SortKey, label: string, className?: string) => (
    <SortHeader sortKey={key} sort={sort} onSort={onSort} className={className}>
      {label}
    </SortHeader>
  );

  return (
    <div className="market-results">
      <div className="market-filters">
        <ResponsivePanel label="筛选与排序">
          {() => (
            <div className="filter-set">
              <label className="toggle">
                <input type="checkbox" checked={onlyBuyable} onChange={(e) => setOnlyBuyable(e.target.checked)} />
                只看当前能在跳蚤买的
              </label>
              <SortSelect options={SORT_OPTIONS} sort={sort} onChange={setSort} />
            </div>
          )}
        </ResponsivePanel>
        <span className="market-count">{rows.length} 个物品</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty">{include && include.size === 0 ? emptyText : '没有符合条件的物品。'}</p>
      ) : (
        <table className="market-table">
          <thead>
            <tr>
              {header('name', '物品')}
              {header('low', '跳蚤最低价', 'num')}
              {header('avg', '24 小时均价', 'num optional')}
              {header('change', '48 小时涨跌', 'num optional')}
              {header('offers', '挂单', 'num optional')}
              {header('perCell', '单格价', 'num optional')}
              {header('sell', '最高收购价', 'num optional')}
              <th scope="col" className="row-arrow" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((item) => {
              const open = openId === item.id;
              const perCell = perCellOf(item);
              const sell = bestSell(item);
              const toggle = () => setOpenId(open ? null : item.id);
              return (
                <Fragment key={item.id}>
                  <tr className={open ? 'open' : undefined} onClick={toggle}>
                    <td>
                      <ItemCell item={item} open={open} onToggle={toggle} />
                    </td>
                    <td className="num">
                      <FleaPriceCell item={item} data={data} playerLevel={playerLevel} />
                    </td>
                    <td className="num optional">{item.flea ? rub(item.flea.avg) : '—'}</td>
                    <td className="num optional">{item.flea ? <Change value={item.flea.change} /> : '—'}</td>
                    <td className="num optional">{item.flea ? item.flea.offers : '—'}</td>
                    <td
                      className="num optional"
                      title={hasReliableSize(item) ? undefined : '未组装的枪格数不准，不计单格价'}
                    >
                      {perCell === null ? '—' : rub(perCell)}
                    </td>
                    <td className="num optional">{sell ? rub(sell.price) : '—'}</td>
                    <td className="row-arrow" aria-hidden="true">
                      {open ? '−' : '+'}
                    </td>
                  </tr>
                  {open && (
                    <tr className="detail-row">
                      <td colSpan={COLUMNS}>
                        <ItemPriceDetail item={item} data={data} playerLevel={playerLevel} />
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
