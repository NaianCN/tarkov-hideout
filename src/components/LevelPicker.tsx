import { baseLevel, editionName } from '../lib/editions';
import { blockers, builtLevel, canMark, maxLevel, type Station } from '../lib/progress';
import { stationsById, useProgress } from '../store';

const levelsOf = (station: Station) => Array.from({ length: maxLevel(station) + 1 }, (_, i) => i);

/** 可操作的等级块，用于设施详情 */
export function LevelPicker({ station }: { station: Station }) {
  const { progress, mark } = useProgress();
  const current = builtLevel(progress, station.id);

  return (
    <div className="picker" role="group" aria-label={`${station.name}的已建等级`}>
      {levelsOf(station).map((level) => {
        const allowed = canMark(progress, station, level);
        const reason = allowed
          ? undefined
          : level < baseLevel(progress.edition, station.id)
            ? `${editionName(progress.edition)} 自带 ${baseLevel(progress.edition, station.id)} 级`
            : `需要先建：${blockers(progress, station, level)
                .map((b) => `${stationsById.get(b.stationId)?.name} ${b.level} 级`)
                .join('、')}`;
        return (
          <button
            key={level}
            type="button"
            className={level > 0 && level <= current ? 'rung built' : 'rung'}
            disabled={!allowed}
            title={reason}
            aria-pressed={level === current}
            aria-label={level === 0 ? `标记${station.name}为未建` : `标记${station.name}已建到 ${level} 级`}
            onClick={() => mark(station, level)}
          >
            {level}
          </button>
        );
      })}
    </div>
  );
}

/** 只显示当前等级，用于设施列表 */
export function LevelIndicator({ station }: { station: Station }) {
  const { progress } = useProgress();
  const current = builtLevel(progress, station.id);

  return (
    <span className="level-marks" role="img" aria-label={`已建 ${current} 级，共 ${maxLevel(station)} 级`}>
      {levelsOf(station).map((level) => (
        <span
          key={level}
          className={['level-mark', level > 0 && level <= current && 'built', level === current && 'current']
            .filter(Boolean)
            .join(' ')}
        >
          {level}
        </span>
      ))}
    </span>
  );
}
