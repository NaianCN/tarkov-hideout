import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  bestSell,
  compareNames,
  hasReliableSize,
  matchesQuery,
  pricePerCell,
  sortBy,
  sortByName,
  type MarketData,
  type MarketItem,
} from '../../lib/market';
import {
  ItemCell,
  ItemPriceDetail,
  nextSort,
  rub,
  SortHeader,
  SortSelect,
  usePaged,
  useViewState,
  type Sort,
} from './shared';

type SortKey = 'name' | 'best' | 'perCell';

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'best', label: '最高收购价' },
  { key: 'perCell', label: '单格收购价' },
  { key: 'name', label: '名称' },
];

const perCellSell = (item: MarketItem) => {
  const best = bestSell(item);
  return best && hasReliableSize(item) ? pricePerCell(best.price, item) : null;
};

export function TraderSell({ data, query, playerLevel }: { data: MarketData; query: string; playerLevel: number }) {
  const [traderId, setTraderId] = useViewState('trader', '');
  const [sort, setSort] = useViewState<Sort<SortKey>>('sort', { key: 'best', direction: 'desc' });
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const filtered = data.items.filter(
      (item) =>
        item.sell.length > 0 &&
        matchesQuery(item, query) &&
        (!traderId || item.sell.some((offer) => offer.traderId === traderId)),
    );
    if (sort.key === 'name') return sortByName(filtered, sort.direction, compareNames);
    const value = sort.key === 'best' ? (item: MarketItem) => bestSell(item)?.price ?? null : perCellSell;
    return sortBy(filtered, value, sort.direction, compareNames);
  }, [data, query, traderId, sort]);

  const { shown, more } = usePaged(rows, `${query}|${traderId}|${sort.key}|${sort.direction}`);
  const columns = data.traders.length + 4;

  const heading = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const hasRows = rows.length > 0;

  // 表头在横向滚动容器外吸顶，按实际数据列宽对齐。纵向滚动无需 JS。
  useLayoutEffect(() => {
    const head = heading.current;
    const scroll = body.current;
    if (!head || !scroll) return;
    const table = head.querySelector('table')!;
    const labels = Array.from(scroll.querySelectorAll('th'));
    const sync = () => {
      head.scrollLeft = scroll.scrollLeft;
    };
    const measure = () => {
      const widths = labels.map((cell) => cell.getBoundingClientRect().width);
      table.style.width = widths.reduce((a, b) => a + b, 0) + 'px';
      widths.forEach((width, i) => {
        table.rows[0].cells[i].style.width = width + 'px';
      });
      sync();
    };
    const observer = new ResizeObserver(measure);
    labels.forEach((cell) => observer.observe(cell));
    measure();
    scroll.addEventListener('scroll', sync);
    return () => {
      observer.disconnect();
      scroll.removeEventListener('scroll', sync);
    };
  }, [hasRows, data.traders]);

  const onSort = (key: SortKey) => setSort(nextSort(sort, key, key === 'name' ? 'asc' : 'desc'));

  return (
    <div className="market-page">
      <div className="market-filters">
        <label>
          商人
          <select value={traderId} onChange={(e) => setTraderId(e.target.value)}>
            <option value="">全部</option>
            {data.traders.map((trader) => (
              <option key={trader.id} value={trader.id}>
                {trader.name}
              </option>
            ))}
          </select>
        </label>
        <SortSelect options={SORT_OPTIONS} sort={sort} onChange={setSort} />
        <span className="market-count">{rows.length} 个物品</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty">没有符合条件的物品。</p>
      ) : (
        <div className="sell-grid">
          <div className="sell-heading" ref={heading}>
            <table className="market-table sell">
              <thead>
                <tr>
                  <SortHeader sortKey="name" sort={sort} onSort={onSort}>
                    物品
                  </SortHeader>
                  <SortHeader sortKey="best" sort={sort} onSort={onSort} className="num">
                    最高价
                  </SortHeader>
                  <SortHeader sortKey="perCell" sort={sort} onSort={onSort} className="num optional">
                    单格收购价
                  </SortHeader>
                  {data.traders.map((trader) => (
                    <th
                      key={trader.id}
                      scope="col"
                      className={trader.id === traderId ? 'num optional trader-picked' : 'num optional'}
                    >
                      {trader.name}
                    </th>
                  ))}
                  <th scope="col" className="row-arrow" aria-hidden="true" />
                </tr>
              </thead>
            </table>
          </div>
          <div className="market-table-scroll" ref={body}>
            <table className="market-table sell">
              <thead className="sell-labels">
                <tr>
                  {['物品', '最高价', '单格收购价', ...data.traders.map((t) => t.name), ''].map((name, i) => (
                    <th key={i} scope="col" className={i === columns - 1 ? 'row-arrow' : i >= 2 ? 'optional' : ''}>
                      <span>{name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => {
                  const open = openId === item.id;
                  const toggle = () => setOpenId(open ? null : item.id);
                  const best = bestSell(item)!;
                  const perCell = perCellSell(item);
                  const prices = new Map(item.sell.map((offer) => [offer.traderId, offer.price]));
                  return (
                    <Fragment key={item.id}>
                      <tr className={open ? 'open' : undefined} onClick={toggle}>
                        <td>
                          <ItemCell item={item} open={open} onToggle={toggle} />
                        </td>
                        <td className="num per-cell">{rub(best.price)}</td>
                        <td className="num optional">{perCell === null ? '—' : rub(perCell)}</td>
                        {data.traders.map((trader) => {
                          const price = prices.get(trader.id);
                          return (
                            <td
                              key={trader.id}
                              className={`num optional${price === best.price ? ' best-offer' : ''}${trader.id === traderId ? ' trader-picked' : ''}`}
                            >
                              {price ? rub(price) : '—'}
                            </td>
                          );
                        })}
                        <td className="row-arrow" aria-hidden="true">
                          {open ? '−' : '+'}
                        </td>
                      </tr>
                      {open && (
                        <tr className="detail-row">
                          <td colSpan={columns}>
                            <ItemPriceDetail item={item} data={data} playerLevel={playerLevel} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {more}
    </div>
  );
}
