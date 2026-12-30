import { matchesStationName, stationHasItem, type Filters } from '../lib/filters';
import { blockers, isFinished, isUnlocked, levelCompletion, nextLevel } from '../lib/progress';
import { data, stationImage, stationOrder, stationsById, useProgress } from '../store';
import { LevelIndicator } from './LevelPicker';

interface Props {
  filters: Filters;
  onFilters: (filters: Filters) => void;
  selectedId: string;
  onSelect: (id: string) => void;
}

export function StationGrid({ filters, onFilters, selectedId, onSelect }: Props) {
  const { progress } = useProgress();
  const lockedCount = stationOrder.filter(({ station: s }) => !isUnlocked(progress, s)).length;
  const rows = stationOrder
    .filter(({ station: s }) => matchesStationName(s, filters.query) || stationHasItem(s, data.items, filters.query))
    .filter(({ station: s }) => !filters.hideFinished || !isFinished(progress, s))
    .filter(({ station: s }) => filters.showLocked || isUnlocked(progress, s) || s.id === selectedId);

  return (
    <nav className="rail" aria-label="设施列表">
      <div className="rail-head" role="group" aria-label="设施显示范围">
        <button type="button" aria-pressed={!filters.showLocked} onClick={() => onFilters({ ...filters, showLocked: false })}>
          已解锁
        </button>
        <button type="button" aria-pressed={filters.showLocked} onClick={() => onFilters({ ...filters, showLocked: true })}>
          全部{lockedCount > 0 && `（${lockedCount} 个未解锁）`}
        </button>
      </div>
      {rows.length === 0 && <p className="empty">没有符合条件的设施。</p>}
      {rows.map(({ station }) => {
        const next = nextLevel(progress, station);
        const percent = next ? Math.floor(levelCompletion(progress, station.id, next) * 100) : 100;
        const blocking = next ? blockers(progress, station, next.level) : [];
        const blocked = blocking.length > 0;
        const status = !next
          ? '已建完'
          : blocked
            ? `${next.level} 级未解锁，需 ${stationsById.get(blocking[0].stationId)?.name} ${blocking[0].level} 级${
                blocking.length > 1 ? ` 等 ${blocking.length} 项` : ''
              }`
            : next.items.length === 0
              ? `${next.level} 级无需物品`
              : `${next.level} 级备料 ${percent}%`;
        const classes = [
          'rail-row',
          station.id === selectedId && 'selected',
          !isUnlocked(progress, station) && 'locked',
          blocked && 'blocked',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div key={station.id} className={classes}>
            <button
              type="button"
              className="rail-open"
              aria-current={station.id === selectedId}
              onClick={() => onSelect(station.id)}
            >
              <img src={stationImage(station.slug)} alt="" width="40" height="40" loading="lazy" />
              <span className="rail-name">
                {station.name}
                {progress.tracked.includes(station.id) && <span className="rail-tracked">追踪中</span>}
              </span>
              <span className="rail-next">{status}</span>
              <LevelIndicator station={station} />
            </button>
          </div>
        );
      })}
    </nav>
  );
}
