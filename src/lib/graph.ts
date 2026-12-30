import { isBuilt, type Progress, type Station } from './progress';

export interface GraphNode {
  key: string;
  station: Station;
  level: number;
  /** 从起点到这一级最长的前置链长度，决定从左到右的位置 */
  depth: number;
  /** 直接前置：其他设施的要求，加上同一设施的前一级 */
  requires: string[];
  unlocks: string[];
}

export interface BuildGraph {
  nodes: Map<string, GraphNode>;
  maxDepth: number;
}

export type NodeStatus = 'built' | 'available' | 'locked';

export const nodeKey = (stationId: string, level: number) => `${stationId}:${level}`;

export function buildGraph(stations: Station[]): BuildGraph {
  const nodes = new Map<string, GraphNode>();
  for (const station of stations) {
    for (const { level } of station.levels) {
      const key = nodeKey(station.id, level);
      nodes.set(key, { key, station, level, depth: 0, requires: [], unlocks: [] });
    }
  }

  for (const station of stations) {
    for (const stationLevel of station.levels) {
      const node = nodes.get(nodeKey(station.id, stationLevel.level))!;
      const requires = new Set<string>();
      const previous = nodeKey(station.id, stationLevel.level - 1);
      if (nodes.has(previous)) requires.add(previous);
      for (const req of stationLevel.requires.stations) {
        const key = nodeKey(req.stationId, req.level);
        if (req.stationId !== station.id && nodes.has(key)) requires.add(key);
      }
      node.requires = [...requires];
      for (const key of requires) nodes.get(key)!.unlocks.push(node.key);
    }
  }

  const visited = new Set<string>();
  const depthOf = (key: string): number => {
    const node = nodes.get(key)!;
    if (visited.has(key)) return node.depth; // 数据里若出现环，也不会无限递归
    visited.add(key);
    node.depth = node.requires.reduce((max, req) => Math.max(max, depthOf(req) + 1), 0);
    return node.depth;
  };
  let maxDepth = 0;
  for (const key of nodes.keys()) maxDepth = Math.max(maxDepth, depthOf(key));

  return { nodes, maxDepth };
}

export function nodeStatus(progress: Progress, graph: BuildGraph, node: GraphNode): NodeStatus {
  if (isBuilt(progress, node.station.id, node.level)) return 'built';
  const ready = node.requires.every((key) => {
    const req = graph.nodes.get(key)!;
    return isBuilt(progress, req.station.id, req.level);
  });
  return ready ? 'available' : 'locked';
}

function walk(graph: BuildGraph, start: string, next: (node: GraphNode) => string[]): Set<string> {
  const seen = new Set<string>();
  const pending = [...next(graph.nodes.get(start)!)];
  while (pending.length > 0) {
    const key = pending.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    pending.push(...next(graph.nodes.get(key)!));
  }
  return seen;
}

export const ancestorsOf = (graph: BuildGraph, key: string) => walk(graph, key, (node) => node.requires);
export const descendantsOf = (graph: BuildGraph, key: string) => walk(graph, key, (node) => node.unlocks);

export const TREE_ROOT = 'root';

export interface RouteTree {
  parentOf: Map<string, string>;
  childrenOf: Map<string, string[]>;
}

/** 把多前置的关系收成一棵树：每个等级只挂在最晚的前置下，并列时优先挂在同一设施的前一级下 */
export function buildTree(graph: BuildGraph): RouteTree {
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>([[TREE_ROOT, []]]);
  for (const key of graph.nodes.keys()) childrenOf.set(key, []);

  for (const node of graph.nodes.values()) {
    const candidates = node.requires.map((key) => graph.nodes.get(key)!);
    const parent = candidates.reduce<GraphNode | null>((best, candidate) => {
      if (!best || candidate.depth > best.depth) return candidate;
      if (candidate.depth === best.depth && candidate.station.id === node.station.id) return candidate;
      return best;
    }, null);
    const parentKey = parent?.key ?? TREE_ROOT;
    parentOf.set(node.key, parentKey);
    childrenOf.get(parentKey)!.push(node.key);
  }

  for (const [parentKey, children] of childrenOf) {
    const parent = graph.nodes.get(parentKey);
    const rank = (key: string) => (graph.nodes.get(key)!.station.id === parent?.station.id ? 0 : 1);
    children.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        graph.nodes.get(a)!.station.name.localeCompare(graph.nodes.get(b)!.station.name, 'zh-CN'),
    );
  }
  return { parentOf, childrenOf };
}

/** 树上没有画出来的前置中还没建的部分，显示在节点文字里 */
export function otherPendingPrereqs(progress: Progress, graph: BuildGraph, tree: RouteTree, key: string): GraphNode[] {
  return graph.nodes
    .get(key)!
    .requires.filter((req) => req !== tree.parentOf.get(key))
    .map((req) => graph.nodes.get(req)!)
    .filter((req) => !isBuilt(progress, req.station.id, req.level));
}

export function subtreeSize(tree: RouteTree, key: string): number {
  return (tree.childrenOf.get(key) ?? []).reduce((total, child) => total + 1 + subtreeSize(tree, child), 0);
}

/** 让某个节点显示出来所需要展开的全部祖先 */
export function pathTo(tree: RouteTree, key: string): string[] {
  const path: string[] = [];
  let current = tree.parentOf.get(key);
  while (current && current !== TREE_ROOT) {
    path.push(current);
    current = tree.parentOf.get(current);
  }
  return path;
}

export interface PlacedNode {
  key: string;
  column: number;
  row: number;
}

/** 从左到右排布展开的节点：叶子各占一行，父节点居中于子节点 */
export function layoutTree(tree: RouteTree, expanded: ReadonlySet<string>) {
  const placed: PlacedNode[] = [];
  const edges: { from: string; to: string }[] = [];
  let nextRow = 0;

  const place = (key: string, column: number): number => {
    const children = key === TREE_ROOT || expanded.has(key) ? (tree.childrenOf.get(key) ?? []) : [];
    let row: number;
    if (children.length === 0) {
      row = nextRow++;
    } else {
      const rows = children.map((child) => {
        edges.push({ from: key, to: child });
        return place(child, column + 1);
      });
      row = (rows[0] + rows[rows.length - 1]) / 2;
    }
    placed.push({ key, column, row });
    return row;
  };
  place(TREE_ROOT, 0);

  return {
    placed,
    edges,
    rows: nextRow,
    columns: placed.reduce((max, node) => Math.max(max, node.column), 0) + 1,
  };
}

/** 建到这一级前还没建的前置，按建造先后排序；已建的等级不再往前追 */
export function pendingPrereqs(progress: Progress, graph: BuildGraph, key: string): GraphNode[] {
  const unbuilt = (k: string) => {
    const node = graph.nodes.get(k)!;
    return !isBuilt(progress, node.station.id, node.level);
  };
  const seen = walk(graph, key, (node) => node.requires.filter(unbuilt));
  return [...seen]
    .map((k) => graph.nodes.get(k)!)
    .sort((a, b) => a.depth - b.depth || a.station.name.localeCompare(b.station.name, 'zh-CN') || a.level - b.level);
}
