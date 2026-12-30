import { useEffect, useState } from 'react';
import {
  ancestorsOf,
  buildGraph,
  buildTree,
  descendantsOf,
  layoutTree,
  nodeStatus,
  otherPendingPrereqs,
  pathTo,
  pendingPrereqs,
  subtreeSize,
  TREE_ROOT,
  type GraphNode,
  type NodeStatus,
} from '../lib/graph';
import { isBuilt, type Progress } from '../lib/progress';
import { data, stationImage, useProgress } from '../store';

const COLUMN = 226;
const ROW = 60;
const NODE_WIDTH = 176;
const NODE_HEIGHT = 46;
const ROOT_WIDTH = 96;
const PADDING = 12;

const graph = buildGraph(data.stations);
const tree = buildTree(graph);

const STATUS_TEXT: Record<NodeStatus, string> = { built: '已建成', available: '现在可以建', locked: '未解锁' };

const nodeName = (node: GraphNode) => `${node.station.name} ${node.level} 级`;

const nodeX = (column: number) => PADDING + (column === 0 ? 0 : ROOT_WIDTH + 34 + (column - 1) * COLUMN);
const nodeY = (row: number) => PADDING + row * ROW;
const nodeRight = (column: number) => nodeX(column) + (column === 0 ? ROOT_WIDTH : NODE_WIDTH);

/** 已建的等级展开，正好露出下一步能建什么 */
function progressExpansion(progress: Progress): Set<string> {
  const built = [...graph.nodes.values()].filter((n) => isBuilt(progress, n.station.id, n.level));
  return new Set(built.map((n) => n.key));
}

// 切到别的视图再回来时保留展开和选中状态
let rememberedExpanded: Set<string> | null = null;
let rememberedSelection: string | null = null;

function NodeChips({ nodes, onSelect }: { nodes: GraphNode[]; onSelect: (key: string) => void }) {
  return (
    <ul className="route-chips">
      {nodes.map((node) => (
        <li key={node.key}>
          <button type="button" className="use" onClick={() => onSelect(node.key)}>
            {nodeName(node)}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function BuildRoute({ onOpenStage }: { onOpenStage: (stationId: string, level: number) => void }) {
  const { progress } = useProgress();
  const [expanded, setExpanded] = useState<Set<string>>(() => rememberedExpanded ?? progressExpansion(progress));
  const [selectedKey, setSelectedKey] = useState<string | null>(rememberedSelection);
  const selected = selectedKey ? graph.nodes.get(selectedKey)! : null;
  const before = selectedKey ? ancestorsOf(graph, selectedKey) : new Set<string>();
  const after = selectedKey ? descendantsOf(graph, selectedKey) : new Set<string>();

  useEffect(() => {
    rememberedExpanded = expanded;
    rememberedSelection = selectedKey;
  }, [expanded, selectedKey]);

  useEffect(() => {
    if (!selectedKey) return;
    document.getElementById(`route-${selectedKey}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedKey]);

  const select = (key: string) => {
    setExpanded((current) => new Set([...current, ...pathTo(tree, key)]));
    setSelectedKey(key);
  };

  const toggle = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const layout = layoutTree(tree, expanded);
  const positions = new Map(layout.placed.map((node) => [node.key, node]));
  const width = nodeRight(layout.columns - 1) + PADDING + 40;
  const height = PADDING * 2 + layout.rows * ROW;

  const edgePath = (fromKey: string, toKey: string) => {
    const from = positions.get(fromKey)!;
    const to = positions.get(toKey)!;
    const x1 = nodeRight(from.column);
    const y1 = nodeY(from.row) + NODE_HEIGHT / 2;
    const x2 = nodeX(to.column);
    const y2 = nodeY(to.row) + NODE_HEIGHT / 2;
    const bend = (x2 - x1) / 2;
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
  };

  const edgeClass = (from: string, to: string) => {
    if (!selectedKey) return 'edge';
    const fromBefore = from === TREE_ROOT || before.has(from);
    if (fromBefore && (before.has(to) || to === selectedKey)) return 'edge before';
    if (after.has(to) && (after.has(from) || from === selectedKey)) return 'edge after';
    return 'edge faded';
  };

  const nodeClass = (node: GraphNode) => {
    const classes = ['route-node', nodeStatus(progress, graph, node)];
    if (node.key === selectedKey) classes.push('selected');
    else if (before.has(node.key)) classes.push('before');
    else if (after.has(node.key)) classes.push('after');
    else if (selectedKey) classes.push('faded');
    return classes.join(' ');
  };

  const pending = selected ? pendingPrereqs(progress, graph, selected.key) : [];
  const unlocks = selected ? selected.unlocks.map((key) => graph.nodes.get(key)!) : [];

  return (
    <>
      <section className="route-panel" aria-live="polite">
        {selected ? (
          <>
            <div className="route-panel-head">
              <h2>{nodeName(selected)}</h2>
              <span className={`route-status ${nodeStatus(progress, graph, selected)}`}>
                {STATUS_TEXT[nodeStatus(progress, graph, selected)]}
              </span>
              <button
                type="button"
                className="primary"
                onClick={() => onOpenStage(selected.station.id, selected.level)}
              >
                查看这一级的物品
              </button>
              <button type="button" onClick={() => setSelectedKey(null)}>
                取消选择
              </button>
            </div>
            <div className="route-lists">
              <div>
                <h3>还要先建（按先后）</h3>
                {pending.length > 0 ? (
                  <NodeChips nodes={pending} onSelect={select} />
                ) : (
                  <p className="empty">无</p>
                )}
              </div>
              <div>
                <h3>建好后可以继续</h3>
                {unlocks.length > 0 ? (
                  <NodeChips nodes={unlocks} onSelect={select} />
                ) : (
                  <p className="empty">无</p>
                )}
              </div>
            </div>
          </>
        ) : (
          <p>点等级查看前置，点右侧数字展开分支。</p>
        )}
      </section>

      <div className="route-controls">
        <ul className="route-legend" aria-label="图例">
          <li>
            <span className="route-swatch built" />
            已建成
          </li>
          <li>
            <span className="route-swatch available" />
            现在可以建
          </li>
          <li>
            <span className="route-swatch locked" />
            未解锁
          </li>
        </ul>
        <div className="route-actions">
          <button type="button" onClick={() => setExpanded(progressExpansion(progress))}>
            展开到当前进度
          </button>
          <button type="button" onClick={() => setExpanded(new Set(graph.nodes.keys()))}>
            全部展开
          </button>
        </div>
      </div>

      <div className="route-scroll">
        <div className="route-canvas" style={{ width, height }}>
          <svg className="route-edges" width={width} height={height} aria-hidden="true">
            {layout.edges.map(({ from, to }) => (
              <path key={to} className={edgeClass(from, to)} d={edgePath(from, to)} />
            ))}
          </svg>
          {layout.placed.map(({ key, column, row }) => {
            const x = nodeX(column);
            const y = nodeY(row);
            if (key === TREE_ROOT) {
              return (
                <div key={key} className="route-root" style={{ left: x, top: y, width: ROOT_WIDTH, height: NODE_HEIGHT }}>
                  藏身处
                </div>
              );
            }
            const node = graph.nodes.get(key)!;
            const others = otherPendingPrereqs(progress, graph, tree, key);
            const count = subtreeSize(tree, key);
            const isOpen = expanded.has(key);
            return (
              <div key={key}>
                <button
                  id={`route-${key}`}
                  type="button"
                  className={nodeClass(node)}
                  style={{ left: x, top: y, width: NODE_WIDTH, height: NODE_HEIGHT }}
                  aria-pressed={key === selectedKey}
                  aria-label={`${nodeName(node)}，${STATUS_TEXT[nodeStatus(progress, graph, node)]}`}
                  onClick={() => select(key)}
                >
                  <img src={stationImage(node.station.slug)} alt="" width="26" height="26" />
                  <span className="route-node-text">
                    <span className="route-node-name">{nodeName(node)}</span>
                    {others.length > 0 && (
                      <span className="route-node-extra">
                        还需 {others[0].station.name} {others[0].level} 级
                        {others.length > 1 && ` 等 ${others.length} 项`}
                      </span>
                    )}
                  </span>
                </button>
                {count > 0 && (
                  <button
                    type="button"
                    className="route-toggle"
                    style={{ left: x + NODE_WIDTH - 1, top: y + (NODE_HEIGHT - 24) / 2 }}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? '收起' : '展开'}${nodeName(node)}后面的 ${count} 个等级`}
                    onClick={() => toggle(key)}
                  >
                    {isOpen ? '−' : `+${count}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
