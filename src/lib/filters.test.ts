import { describe, expect, it } from 'vitest';
import { emptyFilters, filterSummaries } from './filters';
import type { ItemSummary } from './progress';

const items = {
  wire: { name: '电线', shortName: 'Wires', wikiLink: null },
  rub: { name: '卢布', shortName: 'RUB', wikiLink: null },
};
const use = (level: number, need: number, have: number, fir: boolean) => ({
  stationId: 'gen',
  stationName: '发电机',
  level,
  need,
  have,
  fir,
});
const summaries: ItemSummary[] = [
  { itemId: 'wire', need: 7, have: 5, missing: 2, firMissing: 2, uses: [use(1, 5, 5, false), use(2, 2, 0, true)] },
  { itemId: 'rub', need: 100, have: 0, missing: 100, firMissing: 0, uses: [use(1, 100, 0, false)] },
];

describe('filterSummaries', () => {
  it('没有筛选时全部保留', () => {
    expect(filterSummaries(summaries, items, emptyFilters)).toEqual(summaries);
  });

  it('按中文名或简称搜索', () => {
    expect(filterSummaries(summaries, items, { ...emptyFilters, query: '电线' }).map((s) => s.itemId)).toEqual(['wire']);
    expect(filterSummaries(summaries, items, { ...emptyFilters, query: 'rub' }).map((s) => s.itemId)).toEqual(['rub']);
  });

  it('只看缺口时去掉已满的阶段并重算总数', () => {
    const [wire] = filterSummaries(summaries, items, { ...emptyFilters, onlyMissing: true });
    expect(wire.uses.map((u) => u.level)).toEqual([2]);
    expect(wire.need).toBe(2);
    expect(wire.have).toBe(0);
  });

  it('只看 FiR 时去掉没有 FiR 需求的物品', () => {
    const result = filterSummaries(summaries, items, { ...emptyFilters, onlyFir: true });
    expect(result.map((s) => s.itemId)).toEqual(['wire']);
    expect(result[0].missing).toBe(2);
  });
});
