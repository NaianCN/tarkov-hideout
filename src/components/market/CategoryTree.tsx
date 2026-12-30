import { useMemo, useState } from 'react';
import {
  categoryLevelRanges,
  levelRangeText,
  OTHER_CATEGORY,
  type LevelRange,
  type MarketCategory,
  type MarketData,
} from '../../lib/market';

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
    range
      ? `跳蚤市场购买需要 ${levelRangeText(range)}${lockedSome ? `，当前 ${playerLevel} 级还有物品买不了` : ''}`
      : '这个分类没有跳蚤价',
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

export function CategoryTree({
  data,
  selected,
  onSelect,
  pins,
  onPin,
  playerLevel,
}: {
  data: MarketData;
  selected: string | null;
  onSelect: (id: string | null) => void;
  pins: Set<string>;
  onPin: (id: string) => void;
  playerLevel: number;
}) {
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

  const [search, setSearch] = useState('');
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

  const pathName = (category: MarketCategory) => {
    let current = category;
    const parts = [category.name];
    while (current.parentId) {
      const parent = byId.get(current.parentId);
      if (!parent) break;
      parts.unshift(parent.name);
      current = parent;
    }
    return parts.join(' / ');
  };
  const term = search.trim().toLowerCase().replace(/×/g, 'x');
  const shortcuts = data.categories.filter(
    (c) => counts.has(c.id) && (term ? pathName(c).toLowerCase().replace(/×/g, 'x').includes(term) : pins.has(c.id)),
  );
  const pinButton = (category: MarketCategory) => (
    <button
      type="button"
      className="pin-category"
      aria-pressed={pins.has(category.id)}
      aria-label={`${pins.has(category.id) ? '移除常用分类' : '添加常用分类'}${pathName(category)}`}
      onClick={() => onPin(category.id)}
    >
      {pins.has(category.id) ? '★' : '☆'}
    </button>
  );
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
              <div className="category-line">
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
                {pinButton(category)}
              </div>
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
      <input
        className="search"
        type="search"
        aria-label="搜索分类"
        placeholder="搜索分类或口径"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {shortcuts.length > 0 && (
        <section className="shortcuts">
          <h3>{term ? '匹配分类' : '常用分类'}</h3>
          {shortcuts.map((c) => (
            <div key={c.id} className="category-line">
              <button
                type="button"
                aria-pressed={selected === c.id}
                onClick={() => {
                  setSearch('');
                  setCollapsedId(null);
                  onSelect(c.id);
                }}
              >
                {pathName(c)}
              </button>
              {pinButton(c)}
            </div>
          ))}
        </section>
      )}
      {term && !shortcuts.length && <p className="empty">没有匹配的分类</p>}
      <button
        type="button"
        className="tree-depth-0"
        aria-pressed={selected === null}
        onClick={() => {
          setCollapsedId(null);
          setSearch('');
          onSelect(null);
        }}
      >
        <span className="tree-caret" aria-hidden="true" />
        <span className="tree-text">全部物品</span>
        <small>{data.items.length}</small>
      </button>
      {!term && renderLevel(null, 0)}
      {!term && otherCount > 0 && (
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
