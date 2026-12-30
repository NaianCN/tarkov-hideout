import { Fragment, useCallback, useMemo, useState } from 'react';
import {
  bestSell,
  categoryLevelRanges,
  categoryScope,
  compareNames,
  fleaAccess,
  hasReliableSize,
  inScope,
  ladderPrice,
  levelRangeText,
  matchesQuery,
  orderedCategories,
  OTHER_CATEGORY,
  pricePerCell,
  sortBy,
  sortByName,
  type LevelRange,
  type MarketCategory,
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
  useFavorites,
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

function CategoryButton({
  name,
  count,
  depth,
  selected,
  range,
  playerLevel,
  expanded,
  onClick,
}: {
  name: string;
  count: number;
  depth: number;
  selected: boolean;
  range: LevelRange | undefined;
  playerLevel: number;
  /** 没有下级时不传 */
  expanded?: boolean;
  onClick: () => void;
}) {
  const hasChildren = expanded !== undefined;
  const lockedSome = range !== undefined && playerLevel < range.max;
  const title = [
    range ? `跳蚤市场购买需要 ${levelRangeText(range)}${lockedSome ? `，当前 ${playerLevel} 级还有物品买不了` : ''}` : '这个分类没有跳蚤价',
    hasChildren ? (expanded ? '单击收起' : '单击展开') : '',
  ]
    .filter(Boolean)
    .join('；');
  return (
    <button
      type="button"
      className={`tree-depth-${Math.min(depth, 3)}`}
      aria-pressed={selected}
      aria-expanded={expanded}
      title={title}
      onClick={onClick}
    >
      <span className="tree-caret" aria-hidden="true">
        {hasChildren ? (expanded ? '▾' : '▸') : ''}
      </span>
      <span className="tree-text">
        <span>{name}</span>
        <span className={lockedSome ? 'tree-level locked' : 'tree-level'}>
          {range ? `跳蚤 ${levelRangeText(range)}` : '无跳蚤价'}
        </span>
      </span>
      <small>{count}</small>
    </button>
  );
}

function CategoryTree({
  data,
  selected,
  onSelect,
  counts,
  ranges,
  playerLevel,
}: {
  data: MarketData;
  selected: string | null;
  onSelect: (id: string | null) => void;
  counts: Map<string, number>;
  ranges: Map<string, LevelRange>;
  playerLevel: number;
}) {
  const [collapsedId, setCollapsedId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data]);
  const openPath = useMemo(() => {
    const path = new Set<string>();
    let current = selected ? byId.get(selected) : undefined;
    while (current) {
      path.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return path;
  }, [byId, selected]);

  const childrenOf = (parentId: string | null) =>
    data.categories
      .filter((c) => c.parentId === parentId && (counts.get(c.id) ?? 0) > 0)
      .sort((a: MarketCategory, b: MarketCategory) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));

  const renderLevel = (parentId: string | null, depth: number) => {
    const children = childrenOf(parentId);
    if (children.length === 0) return null;
    return (
      <ul>
        {children.map((category) => {
          const hasChildren = childrenOf(category.id).length > 0;
          const open = openPath.has(category.id) && collapsedId !== category.id;
          return (
            <li key={category.id}>
              <CategoryButton
                name={category.name}
                count={counts.get(category.id) ?? 0}
                depth={depth}
                selected={selected === category.id}
                range={ranges.get(category.id)}
                playerLevel={playerLevel}
                expanded={hasChildren ? open : undefined}
                onClick={() => {
                  // 展开着的分类再点一次就收起，仍然保持选中
                  setCollapsedId(hasChildren && open ? category.id : null);
                  onSelect(category.id);
                }}
              />
              {open && renderLevel(category.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  const otherCount = counts.get(OTHER_CATEGORY) ?? 0;
  return (
    <nav className="market-tree" aria-label="物品分类">
      <button
        type="button"
        className="tree-depth-0"
        aria-pressed={selected === null}
        onClick={() => {
          setCollapsedId(null);
          onSelect(null);
        }}
      >
        <span className="tree-caret" aria-hidden="true" />
        <span className="tree-text">全部物品</span>
        <small>{data.items.length}</small>
      </button>
      {renderLevel(null, 0)}
      {otherCount > 0 && (
        <CategoryButton
          name="其他"
          count={otherCount}
          depth={0}
          selected={selected === OTHER_CATEGORY}
          range={ranges.get(OTHER_CATEGORY)}
          playerLevel={playerLevel}
          onClick={() => {
            setCollapsedId(null);
            onSelect(OTHER_CATEGORY);
          }}
        />
      )}
    </nav>
  );
}

function indentedOptions(data: MarketData, counts: Map<string, number>, ranges: Map<string, LevelRange>) {
  return orderedCategories(data.categories)
    .filter(({ category }) => counts.get(category.id))
    .map(({ category, depth }) => {
      const range = ranges.get(category.id);
      return {
        id: category.id,
        label: `${'　'.repeat(depth)}${category.name}（${counts.get(category.id)}${range ? `，${levelRangeText(range)}` : ''}）`,
      };
    });
}

export function MarketBrowse({
  data,
  query,
  playerLevel,
  favoritesOnly = false,
}: {
  data: MarketData;
  query: string;
  playerLevel: number;
  favoritesOnly?: boolean;
}) {
  const { favorites } = useFavorites();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [onlyBuyable, setOnlyBuyable] = useState(false);
  const [sort, setSort] = useState<Sort<SortKey>>({ key: 'low', direction: 'desc' });
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const parents = new Map(data.categories.map((c) => [c.id, c.parentId]));
    const result = new Map<string, number>();
    for (const item of data.items) {
      let current: string | null | undefined = item.categoryId ?? OTHER_CATEGORY;
      while (current) {
        result.set(current, (result.get(current) ?? 0) + 1);
        current = parents.get(current);
      }
    }
    return result;
  }, [data]);

  const ranges = useMemo(() => categoryLevelRanges(data), [data]);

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
        (!favoritesOnly || favorites.has(item.id)) &&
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
  }, [data, categoryId, onlyBuyable, playerLevel, sort, perCellOf, favoritesOnly, favorites]);

  const rows = useMemo(
    () => query.trim() ? sortedRows.filter((item) => matchesQuery(item, query)) : sortedRows,
    [sortedRows, query],
  );

  const { shown, more } = usePaged(rows, `${categoryId}|${query}|${onlyBuyable}|${playerLevel}|${sort.key}|${sort.direction}`);

  const onSort = (key: SortKey) => setSort(nextSort(sort, key, key === 'name' ? 'asc' : 'desc'));
  const header = (key: SortKey, label: string, className?: string) => (
    <SortHeader sortKey={key} sort={sort} onSort={onSort} className={className}>
      {label}
    </SortHeader>
  );

  return (
    <div className={favoritesOnly ? 'market-browse favorites' : 'market-browse'}>
      {!favoritesOnly && (
        <CategoryTree
          data={data}
          selected={categoryId}
          onSelect={setCategoryId}
          counts={counts}
          ranges={ranges}
          playerLevel={playerLevel}
        />
      )}
      <div className="market-results">
        <div className="market-filters">
          {!favoritesOnly && (
            <label className="market-category-select">
              分类
              <select value={categoryId ?? ''} onChange={(e) => setCategoryId(e.target.value || null)}>
                <option value="">全部物品（{data.items.length}）</option>
                {indentedOptions(data, counts, ranges).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
                {(counts.get(OTHER_CATEGORY) ?? 0) > 0 && (
                  <option value={OTHER_CATEGORY}>其他（{counts.get(OTHER_CATEGORY)}）</option>
                )}
              </select>
            </label>
          )}
          <label className="toggle">
            <input type="checkbox" checked={onlyBuyable} onChange={(e) => setOnlyBuyable(e.target.checked)} />
            只看当前能在跳蚤买的
          </label>
          <SortSelect options={SORT_OPTIONS} sort={sort} onChange={setSort} />
          <span className="market-count">{rows.length} 个物品</span>
        </div>
        {rows.length === 0 ? (
          <p className="empty">
            {favoritesOnly && favorites.size === 0
              ? '还没有收藏，点物品前的 ☆ 添加。'
              : '没有符合条件的物品。'}
          </p>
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
                      <td className="num optional" title={hasReliableSize(item) ? undefined : '未组装的枪格数不准，不计单格价'}>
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
    </div>
  );
}
