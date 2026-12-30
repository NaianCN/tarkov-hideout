import { useState } from 'react';
import { effectiveCount, getCount, stepFor, type Requirement } from '../lib/progress';
import { data, itemImage, useProgress } from '../store';
import { GroupedInput } from './GroupedInput';

interface Props {
  stationId: string;
  level: number;
  req: Requirement;
  built: boolean;
}

export function ItemRow({ stationId, level, req, built }: Props) {
  const { progress, dispatch } = useProgress();
  const [draft, setDraft] = useState<string | null>(null);
  const item = data.items[req.itemId];
  const saved = getCount(progress, stationId, level, req);
  const shown = effectiveCount(progress, stationId, level, req);
  const step = stepFor(req.count);
  const full = shown >= req.count;
  const set = (value: number) => dispatch({ type: 'count', stationId, level, req, value });

  const commitDraft = () => {
    if (draft === null) return;
    const value = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(value)) set(value);
    setDraft(null);
  };

  return (
    <div className={full ? 'cell full' : 'cell'}>
      <div className="cell-top">
        <div className="cell-icon">
          <img src={itemImage(req.itemId)} alt={item.name} width="64" height="64" loading="lazy" />
          {req.fir && (
            <span className="fir" title="必须是战局内找到的物品（Found in Raid）">
              FiR
            </span>
          )}
        </div>
        <span className="cell-name" title={item.name}>
          {item.name}
        </span>
      </div>
      <div className="stepper">
        <button
          type="button"
          disabled={built || saved <= 0}
          aria-label={`${item.name}减少 ${step}`}
          onClick={() => set(saved - step)}
        >
          −
        </button>
        <GroupedInput
          disabled={built}
          aria-label={`${item.name}已有数量，需要 ${req.count}`}
          value={draft ?? String(shown)}
          onChange={setDraft}
          onFocus={(e) => e.target.select()}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setDraft(null);
          }}
        />
        <button
          type="button"
          disabled={built || saved >= req.count}
          aria-label={`${item.name}增加 ${step}`}
          onClick={() => set(saved + step)}
        >
          +
        </button>
      </div>
      <div className="cell-foot">
        <span>需要 {req.count.toLocaleString('zh-CN')}</span>
        <button
          type="button"
          className="fill"
          disabled={built || saved >= req.count}
          aria-label={`${item.name}填满`}
          onClick={() => set(req.count)}
        >
          填满
        </button>
      </div>
    </div>
  );
}
