import { describe, expect, it } from 'vitest';
import raw from '../data/hideout.json';
import { EDITIONS, type EditionId } from './editions';
import {
  blockers,
  builtLevel,
  canMark,
  clampCount,
  effectiveCount,
  emptyProgress,
  getCount,
  isFinished,
  isUnlocked,
  levelCompletion,
  markLevel,
  maxLevel,
  missing,
  nextLevel,
  parseSave,
  shortCount,
  summarizeTracked,
  toggleTracked,
  reqKey,
  selectEdition,
  setCount,
  setLevel,
  stepFor,
  summarizeItems,
  totals,
  unlockOrder,
  upgradeReady,
  unmetStations,
  type HideoutData,
  type Requirement,
  type Station,
  type StationLevel,
} from './progress';

const hideout = raw as HideoutData;

const wire: Requirement = { itemId: 'wire', count: 5, fir: false };
const wireFir: Requirement = { itemId: 'wire', count: 2, fir: true };
const roubles: Requirement = { itemId: 'rub', count: 400000, fir: false };

const makeLevel = (level: number, items: Requirement[], stations: StationLevel['requires']['stations'] = []): StationLevel => ({
  level,
  constructionTime: 0,
  items,
  requires: { stations, traders: [], skills: [] },
});

const generator: Station = {
  id: 'gen',
  slug: 'generator',
  name: '发电机',
  levels: [makeLevel(1, [wire]), makeLevel(2, [wire, roubles]), makeLevel(3, [wireFir])],
};
const medstation: Station = {
  id: 'med',
  slug: 'medstation',
  name: '医疗站',
  levels: [makeLevel(1, [wire], [{ stationId: 'gen', level: 2 }])],
};
const stations = [generator, medstation];

describe('物资备齐自动升级', () => {
  it('只升已备齐的连续等级，前置达标后也推进等待中的设施', () => {
    const order = [medstation, generator];
    let p = setCount(emptyProgress(), 'med', 1, wire, 5);
    p = setCount(p, 'gen', 2, wire, 5);
    p = setCount(p, 'gen', 2, roubles, 399999);
    expect(upgradeReady(p, order).levels).toEqual({});
    p = upgradeReady(setCount(p, 'gen', 1, wire, 5), order);
    expect(p.levels).toEqual({ gen: 1 });
    expect(markLevel(p, order, generator, 2).levels).toEqual({ gen: 2, med: 1 });
    p = upgradeReady(setCount(p, 'gen', 2, roubles, 400000), order);
    expect(p.levels).toEqual({ gen: 2, med: 1 });
  });

  it('旧存档补升，手动降级后刷新保留原计数，重新填满再升级', () => {
    const saved = setCount(emptyProgress(), 'gen', 1, wire, 5);
    const upgraded = parseSave(saved, stations)!;
    expect(upgraded.levels.gen).toBe(1);
    const lowered = parseSave(markLevel(upgraded, stations, generator, 0), stations)!;
    expect(lowered.levels.gen).toBe(0);
    expect(getCount(lowered, 'gen', 1, wire)).toBe(5);
    const partial = upgradeReady(setCount(lowered, 'gen', 1, wire, 4), stations);
    expect(upgradeReady(setCount(partial, 'gen', 1, wire, 5), stations).levels.gen).toBe(1);
  });

  it('没有物资要求的等级仍需手动标记', () => {
    expect(upgradeReady(emptyProgress(), [{ ...generator, levels: [makeLevel(1, [])] }]).levels).toEqual({});
  });
});

describe('等级标记', () => {
  it('标记到某级，并限制在有效范围内', () => {
    let p = setLevel(emptyProgress(), generator, 2);
    expect(builtLevel(p, 'gen')).toBe(2);
    p = setLevel(p, generator, 99);
    expect(builtLevel(p, 'gen')).toBe(3);
    expect(isFinished(p, generator)).toBe(true);
    p = setLevel(p, generator, -1);
    expect(builtLevel(p, 'gen')).toBe(0);
  });

  it('已建等级算作完成，取消标记后恢复原计数', () => {
    let p = setCount(emptyProgress(), 'gen', 1, wire, 2);
    expect(missing(p, 'gen', 1, wire)).toBe(3);
    p = setLevel(p, generator, 1);
    expect(missing(p, 'gen', 1, wire)).toBe(0);
    expect(effectiveCount(p, 'gen', 1, wire)).toBe(5);
    p = setLevel(p, generator, 0);
    expect(getCount(p, 'gen', 1, wire)).toBe(2);
    expect(missing(p, 'gen', 1, wire)).toBe(3);
  });

  it('下一级跳过已建等级，全部建完时为空', () => {
    expect(nextLevel(emptyProgress(), generator)?.level).toBe(1);
    expect(nextLevel(setLevel(emptyProgress(), generator, 1), generator)?.level).toBe(2);
    expect(nextLevel(setLevel(emptyProgress(), generator, 3), generator)).toBeNull();
  });

  it('前置设施未达标时给出提示', () => {
    const level = medstation.levels[0];
    expect(unmetStations(emptyProgress(), level)).toHaveLength(1);
    expect(unmetStations(setLevel(emptyProgress(), generator, 2), level)).toHaveLength(0);
  });
});

describe('解锁顺序', () => {
  const vents: Station = { id: 'vents', slug: 'vents', name: '通风', levels: [makeLevel(1, [])] };
  const gen: Station = {
    id: 'gen',
    slug: 'generator',
    name: '发电机',
    levels: [
      makeLevel(1, [], [{ stationId: 'vents', level: 1 }]),
      makeLevel(2, [], [{ stationId: 'gen', level: 1 }]),
    ],
  };
  const med: Station = {
    id: 'med',
    slug: 'medstation',
    name: '医疗站',
    levels: [makeLevel(1, [], [{ stationId: 'gen', level: 2 }])],
  };
  const all = [med, gen, vents];
  const build = (...steps: [Station, number][]) =>
    steps.reduce((p, [s, l]) => markLevel(p, all, s, l), emptyProgress());

  it('前置未完成时不能标记，完成后可以', () => {
    expect(builtLevel(build([gen, 1]), 'gen')).toBe(0);
    expect(canMark(emptyProgress(), gen, 1)).toBe(false);
    expect(blockers(emptyProgress(), gen, 2)).toEqual([{ stationId: 'vents', level: 1 }]);
    expect(builtLevel(build([vents, 1], [gen, 2]), 'gen')).toBe(2);
  });

  it('同一设施的前一级不算阻塞，可以直接标记到高等级', () => {
    expect(blockers(build([vents, 1]), gen, 2)).toEqual([]);
  });

  it('降级时依赖它的设施连锁退回，计数保留', () => {
    let p = build([vents, 1], [gen, 2], [med, 1]);
    p = setCount(p, 'med', 1, wire, 3);
    p = markLevel(p, all, vents, 0);
    expect(builtLevel(p, 'gen')).toBe(0);
    expect(builtLevel(p, 'med')).toBe(0);
    expect(getCount(p, 'med', 1, wire)).toBe(3);
  });

  it('降级只退回受影响的等级', () => {
    const p = markLevel(build([vents, 1], [gen, 2], [med, 1]), all, gen, 1);
    expect(builtLevel(p, 'gen')).toBe(1);
    expect(builtLevel(p, 'med')).toBe(0);
    expect(builtLevel(p, 'vents')).toBe(1);
  });

  it('前置满足或已建过的设施才算出现', () => {
    expect(isUnlocked(emptyProgress(), vents)).toBe(true);
    expect(isUnlocked(emptyProgress(), gen)).toBe(false);
    expect(isUnlocked(build([vents, 1]), gen)).toBe(true);
    expect(isUnlocked(build([vents, 1], [gen, 1]), vents)).toBe(true);
  });

  it('按前置深度排序并连续编号', () => {
    expect(unlockOrder(all).map((o) => [o.station.id, o.tier])).toEqual([
      ['vents', 1],
      ['gen', 2],
      ['med', 3],
    ]);
  });

  it('数据里有环时不会卡死', () => {
    const a: Station = { id: 'a', slug: 'a', name: 'A', levels: [makeLevel(1, [], [{ stationId: 'b', level: 1 }])] };
    const b: Station = { id: 'b', slug: 'b', name: 'B', levels: [makeLevel(1, [], [{ stationId: 'a', level: 1 }])] };
    expect(unlockOrder([a, b])).toHaveLength(2);
  });
});

describe('游戏版本', () => {
  const stash = hideout.stations.find((s) => s.slug === 'stash')!;
  const circle = hideout.stations.find((s) => s.slug === 'cultist-circle')!;
  const weaponRack = hideout.stations.find((s) => s.slug === 'weapon-rack')!;
  const real = hideout.stations;

  it('版本表里的设施都存在，等级不超过数据上限', () => {
    for (const edition of EDITIONS) {
      for (const [id, level] of Object.entries(edition.base)) {
        const station = real.find((s) => s.id === id);
        expect(station).toBeDefined();
        expect(level).toBeLessThanOrEqual(maxLevel(station!));
      }
    }
  });

  it('各版本的默认等级正确', () => {
    const levelsOf = (id: EditionId) => [builtLevel(emptyProgress(id), stash.id), builtLevel(emptyProgress(id), circle.id)];
    expect(levelsOf('standard')).toEqual([1, 0]);
    expect(levelsOf('left-behind')).toEqual([2, 0]);
    expect(levelsOf('prepare-for-escape')).toEqual([3, 0]);
    expect(levelsOf('edge-of-darkness')).toEqual([4, 0]);
    expect(levelsOf('unheard')).toEqual([4, 1]);
  });

  it('版本自带的等级不需要前置，也不能标记到更低', () => {
    const p = emptyProgress('edge-of-darkness');
    expect(blockers(p, stash, 4)).toEqual([]);
    expect(canMark(p, stash, 3)).toBe(false);
    expect(builtLevel(markLevel(p, real, stash, 1), stash.id)).toBe(4);
    expect(isUnlocked(emptyProgress('unheard'), circle)).toBe(true);
    expect(isUnlocked(emptyProgress('standard'), circle)).toBe(false);
  });

  it('自带等级能满足其他设施的前置', () => {
    expect(blockers(emptyProgress('standard'), weaponRack, 1)).toContainEqual({ stationId: stash.id, level: 2 });
    expect(blockers(emptyProgress('left-behind'), weaponRack, 1).map((b) => b.stationId)).not.toContain(stash.id);
  });

  it('切到低版本时连锁退回依赖设施，手动标记的更高等级保留', () => {
    const rack: Station = {
      id: 'rack',
      slug: 'rack',
      name: '货架',
      levels: [makeLevel(1, [], [{ stationId: stash.id, level: 2 }])],
    };
    let p = markLevel(emptyProgress('left-behind'), [stash, rack], rack, 1);
    expect(builtLevel(p, rack.id)).toBe(1);
    p = selectEdition(p, [stash, rack], 'standard');
    expect(builtLevel(p, stash.id)).toBe(1);
    expect(builtLevel(p, rack.id)).toBe(0);

    let manual = markLevel(emptyProgress('edge-of-darkness'), real, stash, 4);
    manual = selectEdition(manual, real, 'standard');
    expect(builtLevel(manual, stash.id)).toBe(4);
  });

  it('旧存档没有版本时按 Standard，存档保留版本', () => {
    expect(parseSave({ version: 1, levels: {}, counts: {} }, real)?.edition).toBe('standard');
    expect(parseSave({ version: 1, edition: 'ghost', levels: {}, counts: {} }, real)?.edition).toBe('standard');
    expect(parseSave({ version: 1, edition: 'unheard', levels: {}, counts: {} }, real)?.edition).toBe('unheard');
  });
});

describe('按阶段计数', () => {
  it('同一物品在不同阶段互不影响', () => {
    const p = setCount(emptyProgress(), 'gen', 1, wire, 3);
    expect(getCount(p, 'gen', 1, wire)).toBe(3);
    expect(getCount(p, 'gen', 2, wire)).toBe(0);
    expect(getCount(p, 'med', 1, wire)).toBe(0);
  });

  it('同一等级内 FiR 与非 FiR 需求分开计数', () => {
    expect(reqKey('gen', 1, wire)).not.toBe(reqKey('gen', 1, wireFir));
  });

  it('数量限制在 0 到需要数量之间', () => {
    expect(clampCount(-3, 5)).toBe(0);
    expect(clampCount(9, 5)).toBe(5);
    expect(clampCount(2.7, 5)).toBe(2);
    expect(clampCount(Number.NaN, 5)).toBe(0);
    expect(getCount(setCount(emptyProgress(), 'gen', 1, wire, 99), 'gen', 1, wire)).toBe(5);
  });

  it('大额需求按 1000 增减', () => {
    expect(stepFor(5)).toBe(1);
    expect(stepFor(400000)).toBe(1000);
  });

  it('完成度按需求条目平均，不受卢布数额影响', () => {
    const p = setCount(emptyProgress(), 'gen', 2, wire, 5);
    expect(levelCompletion(p, 'gen', generator.levels[1])).toBeCloseTo(0.5);
  });
});

describe('汇总', () => {
  it('跳过已建等级，累加多个阶段的缺口', () => {
    let p = setLevel(emptyProgress(), generator, 1);
    p = setCount(p, 'gen', 2, wire, 1);
    const item = summarizeItems(p, stations).find((s) => s.itemId === 'wire')!;
    expect(item.need).toBe(5 + 2 + 5);
    expect(item.have).toBe(1);
    expect(item.missing).toBe(11);
    expect(item.firMissing).toBe(2);
    expect(item.uses.map((u) => `${u.stationId}${u.level}`)).toEqual(['gen2', 'gen3', 'med1']);
  });

  it('总进度统计已建等级和完成度', () => {
    const t = totals(setLevel(emptyProgress(), generator, 3), stations);
    expect(t.levels).toBe(4);
    expect(t.levelsBuilt).toBe(3);
    expect(t.completion).toBeCloseTo(4 / 5);
  });
});

describe('存档校验', () => {
  it('合法存档原样恢复', () => {
    const p = setCount(setLevel(emptyProgress(), generator, 2), 'gen', 3, wireFir, 1);
    expect(parseSave(JSON.parse(JSON.stringify(p)), stations)).toEqual(p);
  });

  it('无法识别的内容返回 null', () => {
    for (const raw of [null, 'x', 3, [], {}, { version: 2, levels: {}, counts: {} }, { version: 1, levels: null, counts: {} }]) {
      expect(parseSave(raw, stations)).toBeNull();
    }
  });

  it('丢弃未知字段和无效数值，超范围的值被限制', () => {
    const key = reqKey('gen', 1, wire);
    const p = parseSave(
      {
        version: 1,
        levels: { gen: 99, med: 'x', ghost: 1 },
        counts: { [key]: 999, ghost: 1, [reqKey('gen', 2, wire)]: 'x' },
      },
      stations,
    )!;
    expect(p.levels).toEqual({ gen: 3 });
    expect(p.counts).toEqual({ [key]: 5 });
  });
});

describe('追踪设施', () => {
  const makeStation = (id: string, levels: { itemId: string; count: number; fir?: boolean }[][]): Station => ({
    id,
    slug: id,
    name: id,
    levels: levels.map((items, index) => ({
      level: index + 1,
      constructionTime: 0,
      items: items.map((item) => ({ fir: false, ...item })),
      requires: { stations: [], traders: [], skills: [] },
    })),
  });
  const a = makeStation('a', [[{ itemId: 'bolt', count: 2 }], [{ itemId: 'bolt', count: 5 }, { itemId: 'nut', count: 1 }]]);
  const b = makeStation('b', [[{ itemId: 'bolt', count: 3, fir: true }]]);
  const all = [a, b];

  it('大数字用万表示', () => {
    expect(shortCount(5)).toBe('5');
    expect(shortCount(9999)).toBe('9,999');
    expect(shortCount(20000)).toBe('2万');
    expect(shortCount(45000)).toBe('4.5万');
    expect(shortCount(2500000)).toBe('250万');
  });

  it('切换追踪，再点一次取消', () => {
    const p = toggleTracked(emptyProgress(), 'a');
    expect(p.tracked).toEqual(['a']);
    expect(toggleTracked(p, 'a').tracked).toEqual([]);
  });

  it('只汇总追踪设施的下一级，同一物品合并并保留各自用途', () => {
    const p = toggleTracked(toggleTracked(emptyProgress(), 'a'), 'b');
    expect(summarizeTracked(emptyProgress(), all)).toEqual([]);
    const [bolt] = summarizeTracked(p, all);
    expect(bolt.itemId).toBe('bolt');
    expect(bolt.need).toBe(5);
    expect(bolt.firMissing).toBe(3);
    expect(bolt.uses.map((u) => `${u.stationId}${u.level}`)).toEqual(['a1', 'b1']);
  });

  it('建好一级后换成再下一级，建完后不再计入', () => {
    let p = toggleTracked(emptyProgress(), 'a');
    p = markLevel(p, all, a, 1);
    expect(summarizeTracked(p, all).map((s) => [s.itemId, s.need])).toEqual([
      ['bolt', 5],
      ['nut', 1],
    ]);
    p = markLevel(p, all, a, 2);
    expect(summarizeTracked(p, all)).toEqual([]);
    expect(p.tracked).toEqual(['a']);
  });

  it('计入已有数量', () => {
    let p = toggleTracked(emptyProgress(), 'a');
    p = setCount(p, 'a', 1, a.levels[0].items[0], 1);
    expect(summarizeTracked(p, all)[0].missing).toBe(1);
  });

  it('存档保留追踪，旧存档和无效内容安全回退', () => {
    const p = toggleTracked(emptyProgress(), 'a');
    expect(parseSave(JSON.parse(JSON.stringify(p)), all)?.tracked).toEqual(['a']);
    expect(parseSave({ version: 1, levels: {}, counts: {} }, all)?.tracked).toEqual([]);
    expect(parseSave({ version: 1, levels: {}, counts: {}, tracked: 'a' }, all)?.tracked).toEqual([]);
    expect(parseSave({ version: 1, levels: {}, counts: {}, tracked: ['a', 'a', 'ghost', 3] }, all)?.tracked).toEqual(['a']);
  });
});
