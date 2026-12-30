import { baseLevel, editionName } from '../lib/editions';
import { matchesItem, matchesStationName, type Filters } from '../lib/filters';
import {
  blockers,
  builtLevel,
  isFinished,
  isBuilt,
  levelCompletion,
  missing,
  unmetStations,
  type Station,
  type StationLevel,
} from '../lib/progress';
import { data, stationImage, stationsById, useProgress } from '../store';
import { ItemRow } from './ItemRow';
import { LevelPicker } from './LevelPicker';

function formatDuration(seconds: number): string {
  if (seconds === 0) return '无需建造时间';
  const hours = seconds / 3600;
  if (hours < 1) return `建造 ${Math.round(seconds / 60)} 分钟`;
  return `建造 ${Number.isInteger(hours) ? hours : hours.toFixed(1)} 小时`;
}

function Requirements({ stationId, level }: { stationId: string; level: StationLevel }) {
  const { progress } = useProgress();
  const unmet = new Set(unmetStations(progress, level).map((r) => r.stationId));
  const { traders, skills } = level.requires;
  const stations = level.requires.stations.filter((r) => r.stationId !== stationId);
  if (stations.length + traders.length + skills.length === 0) return null;
  return (
    <ul className="prereqs" aria-label="前置条件">
      {stations.map((r) => (
        <li key={r.stationId} className={unmet.has(r.stationId) ? 'unmet' : 'met'}>
          {stationsById.get(r.stationId)?.name} {r.level} 级
        </li>
      ))}
      {traders.map((r) => (
        <li key={r.name}>
          商人 {r.name} {r.value} 级
        </li>
      ))}
      {skills.map((r) => (
        <li key={r.name}>
          技能 {r.name} {r.level} 级
        </li>
      ))}
    </ul>
  );
}

function Stage({ station, level, filters }: { station: Station; level: StationLevel; filters: Filters }) {
  const { progress, mark } = useProgress();
  const built = isBuilt(progress, station.id, level.level);
  const blocking = built ? [] : blockers(progress, station, level.level);
  const percent = Math.floor(levelCompletion(progress, station.id, level) * 100);
  const showAllByName = filters.query.trim() !== '' && matchesStationName(station, filters.query);
  const visible = level.items.filter(
    (req) =>
      (showAllByName || matchesItem(data.items[req.itemId], filters.query)) &&
      (!filters.onlyFir || req.fir) &&
      (!filters.onlyMissing || missing(progress, station.id, level.level, req) > 0),
  );

  const body = (
    <>
      <Requirements stationId={station.id} level={level} />
      {blocking.length > 0 && (
        <p className="stage-lock">
          需要先建：
          {blocking.map((b) => `${stationsById.get(b.stationId)?.name} ${b.level} 级`).join('、')}
        </p>
      )}
      {level.items.length === 0 ? (
        <p className="empty">这一级不需要物品。</p>
      ) : visible.length === 0 ? (
        <p className="empty">这一级没有符合筛选的物品。</p>
      ) : (
        <div className="stash">
          {visible.map((req) => (
            <ItemRow
              key={`${req.itemId}-${req.fir}`}
              stationId={station.id}
              level={level.level}
              req={req}
              built={built}
            />
          ))}
        </div>
      )}
    </>
  );

  const heading = (
    <>
      <span className="stage-level">{level.level}</span>
      <span className="stage-unit">级</span>
      <span className="stage-time">{formatDuration(level.constructionTime)}</span>
    </>
  );

  if (built) {
    return (
      <details className="stage stage-built" id={`stage-${station.id}-${level.level}`}>
        <summary>
          {heading}
          <span className="stage-state">
            {level.level <= baseLevel(progress.edition, station.id)
              ? `${editionName(progress.edition)} 自带`
              : '已建成'}
          </span>
        </summary>
        {body}
      </details>
    );
  }

  return (
    <section className="stage" id={`stage-${station.id}-${level.level}`}>
      <div className="stage-head">
        <h3>{heading}</h3>
        <div className="meter" role="img" aria-label={`备料 ${percent}%`}>
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className="stage-percent">{percent}%</span>
        <button
          type="button"
          className="primary"
          disabled={blocking.length > 0}
          onClick={() => mark(station, level.level)}
        >
          标记建到 {level.level} 级
        </button>
      </div>
      {body}
    </section>
  );
}

export function StationDetail({ station, filters }: { station: Station; filters: Filters }) {
  const { progress, dispatch } = useProgress();
  const current = builtLevel(progress, station.id);
  const tracked = progress.tracked.includes(station.id);
  return (
    <article className="detail">
      <header className="detail-head">
        <img src={stationImage(station.slug)} alt={station.name} width="88" height="88" />
        <div>
          <div className="detail-title">
            <h2>{station.name}</h2>
            {(tracked || !isFinished(progress, station)) && (
              <button
                type="button"
                className={tracked ? 'track-button active' : 'track-button'}
                aria-pressed={tracked}
                onClick={() => dispatch({ type: 'toggleTracked', stationId: station.id })}
              >
                {tracked ? '取消追踪' : '追踪'}
              </button>
            )}
          </div>
          <p>{current === 0 ? '尚未建造' : `当前 ${current} 级`}</p>
          <LevelPicker station={station} />
        </div>
      </header>
      {station.levels.map((level) => (
        <Stage key={level.level} station={station} level={level} filters={filters} />
      ))}
    </article>
  );
}
