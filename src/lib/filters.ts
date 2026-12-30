import type { Item, ItemSummary, Station } from './progress';

export interface Filters {
  query: string;
  onlyMissing: boolean;
  onlyFir: boolean;
  hideFinished: boolean;
  /** 是否也显示前置未满足的设施 */
  showLocked: boolean;
}

export const emptyFilters: Filters = {
  query: '',
  onlyMissing: false,
  onlyFir: false,
  hideFinished: false,
  showLocked: false,
};

export function matchesItem(item: Item, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || item.name.toLowerCase().includes(q) || item.shortName.toLowerCase().includes(q);
}

export function matchesStationName(station: Station, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || station.name.toLowerCase().includes(q);
}

export function stationHasItem(station: Station, items: Record<string, Item>, query: string): boolean {
  return station.levels.some((l) => l.items.some((r) => matchesItem(items[r.itemId], query)));
}

/** 按筛选条件保留物品的部分用途，并据此重算总数 */
export function filterSummaries(
  summaries: ItemSummary[],
  items: Record<string, Item>,
  filters: Filters,
): ItemSummary[] {
  const result: ItemSummary[] = [];
  for (const summary of summaries) {
    if (!matchesItem(items[summary.itemId], filters.query)) continue;
    const uses = summary.uses.filter(
      (u) => (!filters.onlyFir || u.fir) && (!filters.onlyMissing || u.have < u.need),
    );
    if (uses.length === 0) continue;
    const need = uses.reduce((n, u) => n + u.need, 0);
    const have = uses.reduce((n, u) => n + u.have, 0);
    result.push({
      ...summary,
      uses,
      need,
      have,
      missing: need - have,
      firMissing: uses.reduce((n, u) => n + (u.fir ? u.need - u.have : 0), 0),
    });
  }
  return result;
}
