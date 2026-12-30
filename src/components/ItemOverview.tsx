import { filterSummaries, type Filters } from '../lib/filters';
import { summarizeItems } from '../lib/progress';
import { data, itemImage, useProgress } from '../store';

interface Props {
  filters: Filters;
  onOpenStage: (stationId: string, level: number) => void;
}

export function ItemOverview({ filters, onOpenStage }: Props) {
  const { progress } = useProgress();
  const all = summarizeItems(progress, data.stations);
  const summaries = filterSummaries(all, data.items, filters);

  if (summaries.length === 0) {
    return (
      <p className="empty">
        {all.some((s) => s.missing > 0) || filters.query
          ? '没有符合筛选的物品。'
          : '所有未建等级的物品都已备齐。'}
      </p>
    );
  }

  return (
    <>
      <p className="overview-note">
        未建等级共需 {summaries.length} 种物品
      </p>
      <ul className="overview-list">
        {summaries.map((summary) => {
          const item = data.items[summary.itemId];
          return (
            <li key={summary.itemId} className={summary.missing === 0 ? 'overview-row full' : 'overview-row'}>
              <div className="cell-icon">
                <img src={itemImage(summary.itemId)} alt={item.name} width="64" height="64" loading="lazy" />
              </div>
              <div className="overview-main">
                <h3>{item.name}</h3>
                <p>
                  已有 {summary.have.toLocaleString('zh-CN')} / 需要 {summary.need.toLocaleString('zh-CN')}
                  {summary.firMissing > 0 && `，其中 ${summary.firMissing.toLocaleString('zh-CN')} 个须 FiR`}
                </p>
                <ul className="uses">
                  {summary.uses.map((use) => (
                    <li key={`${use.stationId}-${use.level}-${use.fir}`}>
                      <button
                        type="button"
                        className={use.have >= use.need ? 'use done' : 'use'}
                        onClick={() => onOpenStage(use.stationId, use.level)}
                      >
                        {use.stationName} {use.level} 级 {use.have.toLocaleString('zh-CN')}/
                        {use.need.toLocaleString('zh-CN')}
                        {use.fir && ' FiR'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="overview-missing">
                <strong>{summary.missing.toLocaleString('zh-CN')}</strong>
                <span>还差</span>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
