import { useState } from 'react';
import { type CategoryTopGroup, type MarketData } from '../../lib/market';
import { ItemCell, ItemPriceDetail, rub } from './shared';

export function CategoryTops({
  groups,
  names,
  data,
  ascending,
  playerLevel,
}: {
  groups: CategoryTopGroup[];
  names: Map<string, string>;
  data: MarketData;
  ascending: boolean;
  playerLevel: number;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});
  if (!groups.length) return <p className="empty">没有符合条件的物品。</p>;
  return (
    <>
      {groups.map(({ root, categories }) => (
        <section key={root.id} className="tops-group">
          <h2>{root.name}</h2>
          <div className="tops-grid">
            {categories.map(({ category, rows }) => {
              const limit = limits[category.id] ?? 20;
              const visible = ascending ? rows.slice(-limit).reverse() : rows.slice(0, limit);
              const parent = data.categories.find((c) => c.id === category.parentId);
              const title = parent && parent.id !== root.id ? parent.name + ' / ' + category.name : category.name;
              return (
                <div key={category.id} className="tops-card">
                  {category.id !== root.id && <h3>{title}</h3>}
                  <ol>
                    {visible.map((row) => {
                      const expanded = open === row.item.id;
                      return (
                        <li key={row.item.id}>
                          <ItemCell
                            item={row.item}
                            open={expanded}
                            onToggle={() => setOpen(expanded ? null : row.item.id)}
                          />
                          <span className="tops-price">
                            {rub(row.score)}
                            <small>
                              {row.source.kind === 'flea' ? '跳蚤' : names.get(row.source.traderId)} · 榜单第 {row.rank}
                            </small>
                          </span>
                          {expanded && <ItemPriceDetail item={row.item} data={data} playerLevel={playerLevel} />}
                        </li>
                      );
                    })}
                  </ol>
                  {rows.length > limit && (
                    <button type="button" className="market-more"
                      onClick={() => setLimits({ ...limits, [category.id]: limit + 50 })}>
                      再显示 {Math.min(50, rows.length - limit)} 个（还剩 {rows.length - limit} 个）
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
