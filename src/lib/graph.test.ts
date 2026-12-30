import { describe, expect, it } from 'vitest';
import raw from '../data/hideout.json';
import {
  ancestorsOf,
  buildGraph,
  buildTree,
  descendantsOf,
  layoutTree,
  nodeKey,
  nodeStatus,
  otherPendingPrereqs,
  pathTo,
  pendingPrereqs,
  subtreeSize,
  TREE_ROOT,
} from './graph';
import { emptyProgress, markLevel, type HideoutData, type Station, type StationLevel } from './progress';

const makeLevel = (level: number, stations: StationLevel['requires']['stations'] = []): StationLevel => ({
  level,
  constructionTime: 0,
  items: [],
  requires: { stations, traders: [], skills: [] },
});

const vents: Station = { id: 'vents', slug: 'vents', name: '通风', levels: [makeLevel(1), makeLevel(2)] };
const gen: Station = {
  id: 'gen',
  slug: 'generator',
  name: '发电机',
  levels: [makeLevel(1, [{ stationId: 'vents', level: 1 }]), makeLevel(2, [{ stationId: 'gen', level: 1 }])],
};
const med: Station = {
  id: 'med',
  slug: 'medstation',
  name: '医疗站',
  levels: [makeLevel(1, [{ stationId: 'gen', level: 2 }, { stationId: 'vents', level: 2 }])],
};
const all = [med, gen, vents];
const graph = buildGraph(all);
const node = (id: string, level: number) => graph.nodes.get(nodeKey(id, level))!;

describe('建造路线', () => {
  it('前置在左，同一设施的高等级在低等级之后', () => {
    expect(node('vents', 1).depth).toBe(0);
    expect(node('vents', 2).depth).toBe(1);
    expect(node('gen', 1).depth).toBe(1);
    expect(node('gen', 2).depth).toBe(2);
    expect(node('med', 1).depth).toBe(3);
    expect(graph.maxDepth).toBe(3);
  });

  it('同一设施的前一级只算一次，也记录反向关系', () => {
    expect(node('gen', 2).requires).toEqual([nodeKey('gen', 1)]);
    expect(node('gen', 2).unlocks).toEqual([nodeKey('med', 1)]);
  });

  it('能追到全部前置和后续', () => {
    expect(ancestorsOf(graph, nodeKey('med', 1))).toEqual(
      new Set([nodeKey('gen', 2), nodeKey('gen', 1), nodeKey('vents', 2), nodeKey('vents', 1)]),
    );
    expect(descendantsOf(graph, nodeKey('vents', 1))).toEqual(
      new Set([nodeKey('vents', 2), nodeKey('gen', 1), nodeKey('gen', 2), nodeKey('med', 1)]),
    );
  });

  it('状态跟随进度：已建、可建、未解锁', () => {
    const p = markLevel(emptyProgress(), all, vents, 1);
    expect(nodeStatus(p, graph, node('vents', 1))).toBe('built');
    expect(nodeStatus(p, graph, node('gen', 1))).toBe('available');
    expect(nodeStatus(p, graph, node('gen', 2))).toBe('locked');
    expect(nodeStatus(p, graph, node('vents', 2))).toBe('available');
  });

  it('还要先建的前置按先后排序，已建的不再列出', () => {
    const names = (p: ReturnType<typeof emptyProgress>) =>
      pendingPrereqs(p, graph, nodeKey('med', 1)).map((n) => `${n.station.id}${n.level}`);
    expect(names(emptyProgress())).toEqual(['vents1', 'gen1', 'vents2', 'gen2']);
    expect(names(markLevel(emptyProgress(), all, vents, 2))).toEqual(['gen1', 'gen2']);
  });

  it('思维导图：每个等级只有一个父节点，并挂在最晚的前置下', () => {
    const tree = buildTree(graph);
    expect(tree.parentOf.get(nodeKey('vents', 1))).toBe(TREE_ROOT);
    expect(tree.parentOf.get(nodeKey('gen', 2))).toBe(nodeKey('gen', 1));
    expect(tree.parentOf.get(nodeKey('med', 1))).toBe(nodeKey('gen', 2));
    expect(tree.childrenOf.get(TREE_ROOT)).toEqual([nodeKey('vents', 1)]);
    expect(subtreeSize(tree, TREE_ROOT)).toBe(graph.nodes.size);
  });

  it('思维导图：并列时优先挂在同一设施的前一级下', () => {
    const a: Station = { id: 'a', slug: 'a', name: 'A', levels: [makeLevel(1), makeLevel(2)] };
    const b: Station = {
      id: 'b',
      slug: 'b',
      name: 'B',
      levels: [makeLevel(1), makeLevel(2, [{ stationId: 'a', level: 1 }])],
    };
    const tree = buildTree(buildGraph([a, b]));
    expect(tree.parentOf.get(nodeKey('b', 2))).toBe(nodeKey('b', 1));
  });

  it('思维导图：没画在树上的未建前置写进节点文字', () => {
    const tree = buildTree(graph);
    const names = (p: ReturnType<typeof emptyProgress>) =>
      otherPendingPrereqs(p, graph, tree, nodeKey('med', 1)).map((n) => `${n.station.id}${n.level}`);
    expect(names(emptyProgress())).toEqual(['vents2']);
    expect(names(markLevel(emptyProgress(), all, vents, 2))).toEqual([]);
  });

  it('思维导图：折叠时隐藏子节点，父节点居中，同列不重叠', () => {
    const tree = buildTree(graph);
    const collapsed = layoutTree(tree, new Set());
    expect(collapsed.placed.map((n) => n.key).sort()).toEqual([nodeKey('vents', 1), TREE_ROOT].sort());
    expect(pathTo(tree, nodeKey('med', 1))).toEqual([nodeKey('gen', 2), nodeKey('gen', 1), nodeKey('vents', 1)]);

    const open = layoutTree(tree, new Set(graph.nodes.keys()));
    expect(open.placed).toHaveLength(graph.nodes.size + 1);
    const vents1 = open.placed.find((n) => n.key === nodeKey('vents', 1))!;
    expect(open.edges.filter((e) => e.from === nodeKey('vents', 1)).map((e) => e.to)).toEqual([
      nodeKey('vents', 2),
      nodeKey('gen', 1),
    ]);
    expect(vents1.row).toBe(0.5);
  });

  it('真实数据：全部展开时 68 个等级都在树上，同列不重叠', () => {
    const real = buildGraph((raw as HideoutData).stations);
    const tree = buildTree(real);
    const open = layoutTree(tree, new Set(real.nodes.keys()));
    expect(open.placed).toHaveLength(real.nodes.size + 1);
    expect(open.edges).toHaveLength(real.nodes.size);
    const seen = new Set(open.placed.map((n) => `${n.column}:${n.row}`));
    expect(seen.size).toBe(open.placed.length);
  });

  it('真实数据：节点齐全，每条前置都在左边', () => {
    const real = buildGraph((raw as HideoutData).stations);
    expect(real.nodes.size).toBe((raw as HideoutData).stations.reduce((n, s) => n + s.levels.length, 0));
    for (const n of real.nodes.values()) {
      for (const key of n.requires) expect(real.nodes.get(key)!.depth).toBeLessThan(n.depth);
    }
  });

  it('真实数据：Standard 开局仓库 1 级已建，安保 1 级可建', () => {
    const real = buildGraph((raw as HideoutData).stations);
    const find = (slug: string, level: number) =>
      [...real.nodes.values()].find((n) => n.station.slug === slug && n.level === level)!;
    expect(nodeStatus(emptyProgress(), real, find('stash', 1))).toBe('built');
    expect(nodeStatus(emptyProgress(), real, find('security', 1))).toBe('available');
    expect(nodeStatus(emptyProgress(), real, find('generator', 1))).toBe('locked');
  });
});
