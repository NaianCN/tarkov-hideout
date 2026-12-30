import { useMemo, useState } from 'react';
import { categoryTops, ladderRows, matchesQuery, type MarketData } from '../../lib/market';
import { FleaBadges, iconOf, rub, traderNames } from './shared';

export function CategoryTops({ data, query, playerLevel }: { data: MarketData; query: string; playerLevel: number }) {
  const [ignoreThinOffers, setIgnoreThinOffers] = useState(true);
  const names = useMemo(() => traderNames(data), [data]);

  const groups = useMemo(() => {
    const rows = ladderRows(data.items, { playerLevel, fleaMinLevel: data.fleaMinLevel, ignoreThinOffers });
    return categoryTops(
      data.categories,
      rows.filter((row) => matchesQuery(row.item, query)),
    );
  }, [data, playerLevel, ignoreThinOffers, query]);

  return (
    <div className="market-page">
      <div className="market-filters">
        <label className="toggle">
          <input
            type="checkbox"
            checked={ignoreThinOffers}
            onChange={(e) => setIgnoreThinOffers(e.target.checked)}
          />
          忽略挂单少于 3 个的跳蚤价
        </label>
        <span className="market-count">单格价算法与单格天梯相同，名次是天梯总名次</span>
      </div>
      {groups.length === 0 ? (
        <p className="empty">没有符合条件的物品。</p>
      ) : (
        groups.map(({ root, categories }) => (
          <section key={root.id} className="tops-group">
            <h2>{root.name}</h2>
            <div className="tops-grid">
              {categories.map(({ category, rows }) => (
                <div key={category.id} className="tops-card">
                  {category.id !== root.id && <h3>{category.name}</h3>}
                  <ol>
                    {rows.map((row) => {
                      const source =
                        row.source.kind === 'flea' ? '跳蚤' : (names.get(row.source.traderId) ?? '商人');
                      return (
                        <li key={row.item.id}>
                          <img src={iconOf(row.item)} alt="" width="36" height="36" loading="lazy" />
                          <span className="tops-name" title={row.item.name}>
                            {row.item.name}
                            <small>
                              {source} {rub(row.price)}，{row.item.width}×{row.item.height} 格，天梯第 {row.rank}
                              {row.source.kind === 'flea' && <FleaBadges item={row.item} fetchedAt={data.fetchedAt} />}
                            </small>
                          </span>
                          <span className="tops-price">{rub(row.perCell)}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
