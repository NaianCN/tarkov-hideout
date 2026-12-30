import { filterSummaries, type Filters } from '../lib/filters';
import {
  blockers,
  levelCompletion,
  nextLevel,
  shortCount,
  summarizeTracked,
  type ItemSummary,
  type Station,
} from '../lib/progress';
import { data, itemImage, stationImage, stationsById, useProgress } from '../store';

interface Props {
  filters: Filters;
  onOpenStage: (stationId: string, level: number) => void;
}

function TrackedArea({ station, onOpenStage }: { station: Station; onOpenStage: Props['onOpenStage'] }) {
  const { progress, dispatch } = useProgress();
  const next = nextLevel(progress, station);
  const blocking = next ? blockers(progress, station, next.level) : [];
  const status = !next
    ? '已建完'
    : blocking.length > 0
      ? `${next.level} 级未解锁，需 ${stationsById.get(blocking[0].stationId)?.name} ${blocking[0].level} 级${
          blocking.length > 1 ? ` 等 ${blocking.length} 项` : ''
        }`
      : next.items.length === 0
        ? `${next.level} 级无需物品`
        : `${next.level} 级备料 ${Math.floor(levelCompletion(progress, station.id, next) * 100)}%`;
  return (
    <li className="tracked-area">
      <button
        type="button"
        className="tracked-open"
        onClick={() => onOpenStage(station.id, next?.level ?? station.levels[station.levels.length - 1].level)}
      >
        <img src={stationImage(station.slug)} alt="" width="40" height="40" loading="lazy" />
        <span className="tracked-text">
          <span>{station.name}</span>
          <span className={blocking.length > 0 ? 'tracked-status blocked' : 'tracked-status'}>{status}</span>
        </span>
      </button>
      <button type="button" onClick={() => dispatch({ type: 'toggleTracked', stationId: station.id })}>
        取消追踪
      </button>
    </li>
  );
}

function ItemTile({ summary, onOpenStage }: { summary: ItemSummary; onOpenStage: Props['onOpenStage'] }) {
  const item = data.items[summary.itemId];
  const done = summary.missing === 0;
  const target = summary.uses.find((use) => use.have < use.need) ?? summary.uses[0];
  const uses = summary.uses.map(
    (use) =>
      `${use.stationName} ${use.level} 级 ${use.have.toLocaleString('zh-CN')}/${use.need.toLocaleString('zh-CN')}${use.fir ? ' FiR' : ''}`,
  );
  return (
    <li>
      <button
        type="button"
        className={done ? 'item-tile done' : 'item-tile'}
        title={[item.name, ...uses].join('\n')}
        aria-label={`${item.name}，${uses.join('，')}，点击跳到 ${target.stationName} ${target.level} 级`}
        onClick={() => onOpenStage(target.stationId, target.level)}
      >
        <span className="item-tile-icon">
          <img src={itemImage(summary.itemId)} alt="" width="56" height="56" loading="lazy" />
          {summary.firMissing > 0 && <span className="item-tile-fir">FiR</span>}
        </span>
        <span className="item-tile-count">
          {summary.have > 0 && `${shortCount(summary.have)}/`}
          {shortCount(summary.need)}
        </span>
      </button>
    </li>
  );
}

export function TrackedItems({ filters, onOpenStage }: Props) {
  const { progress } = useProgress();
  const stations = progress.tracked.flatMap((id) => stationsById.get(id) ?? []);

  if (stations.length === 0) {
    return <p className="empty">还没有追踪区域，到“按设施”打开区域点“追踪”。</p>;
  }

  const all = summarizeTracked(progress, data.stations);
  const summaries = filterSummaries(all, data.items, filters);

  return (
    <>
      <ul className="tracked-areas" aria-label="追踪中的区域">
        {stations.map((station) => (
          <TrackedArea key={station.id} station={station} onOpenStage={onOpenStage} />
        ))}
      </ul>
      {summaries.length === 0 ? (
        <p className="empty">
          {all.length === 0 ? '追踪的区域下一级都不需要物品。' : '没有符合筛选的物品。'}
        </p>
      ) : (
        <>
          <p className="overview-note">
            下一级需要 {summaries.length} 种物品
          </p>
          <ul className="item-tiles">
            {summaries.map((summary) => (
              <ItemTile key={summary.itemId} summary={summary} onOpenStage={onOpenStage} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
