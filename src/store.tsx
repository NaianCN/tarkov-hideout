import { createContext, useContext, useEffect, useReducer, useState, type Dispatch, type ReactNode } from 'react';
import raw from './data/hideout.json';
import { editionName, type EditionId } from './lib/editions';
import {
  builtLevel,
  emptyProgress,
  markLevel,
  parseSave,
  selectEdition,
  setCount,
  toggleTracked,
  unlockOrder,
  upgradeReady,
  type HideoutData,
  type Progress,
  type Requirement,
  type Station,
} from './lib/progress';

export const data = raw as HideoutData;
export const stationsById = new Map(data.stations.map((s) => [s.id, s]));
export const stationOrder = unlockOrder(data.stations);

const STORAGE_KEY = 'tarkov-hideout-progress-v1';

type Action =
  | { type: 'count'; stationId: string; level: number; req: Requirement; value: number }
  | { type: 'toggleTracked'; stationId: string }
  | { type: 'replace'; progress: Progress };

function reducer(state: Progress, action: Action): Progress {
  switch (action.type) {
    case 'count':
      return upgradeReady(setCount(state, action.stationId, action.level, action.req, action.value), data.stations);
    case 'toggleTracked':
      return toggleTracked(state, action.stationId);
    case 'replace':
      return action.progress;
  }
}

let saveWasCorrupted = false;

function load(): Progress {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === null) return emptyProgress();
    const parsed = parseSave(JSON.parse(stored), data.stations);
    if (parsed) return parsed;
    saveWasCorrupted = true;
  } catch {
    saveWasCorrupted = true;
  }
  return emptyProgress();
}

const ProgressContext = createContext<{
  progress: Progress;
  dispatch: Dispatch<Action>;
  mark: (station: Station, level: number) => void;
  setEdition: (edition: EditionId) => void;
  notice: string;
  clearNotice: () => void;
} | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [progress, dispatch] = useReducer(reducer, undefined, load);
  const [notice, setNotice] = useState('');

  const applyChange = (next: Progress, cause: string, except?: string) => {
    const dropped = data.stations.filter(
      (s) => s.id !== except && builtLevel(next, s.id) < builtLevel(progress, s.id),
    );
    dispatch({ type: 'replace', progress: next });
    setNotice(
      dropped.length === 0
        ? ''
        : `${cause}，这些设施退回了：${dropped
            .map((s) => `${s.name} ${builtLevel(next, s.id)} 级`)
            .join('、')}。物品计数都保留。`,
    );
  };

  const mark = (station: Station, level: number) =>
    applyChange(markLevel(progress, data.stations, station, level), `${station.name}降级后`, station.id);

  const setEdition = (edition: EditionId) =>
    applyChange(selectEdition(progress, data.stations, edition), `切换到 ${editionName(edition)} 后`);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // 浏览器禁用存储时仍可使用，只是刷新后不保留
    }
  }, [progress]);

  return (
    <ProgressContext.Provider value={{ progress, dispatch, mark, setEdition, notice, clearNotice: () => setNotice('') }}>
      {children}
    </ProgressContext.Provider>
  );
}

export function useProgress() {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress 必须在 ProgressProvider 内使用');
  return value;
}

export const wasSaveCorrupted = () => saveWasCorrupted;

export const itemImage = (itemId: string) => `${import.meta.env.BASE_URL}img/items/${itemId}.webp`;
export const stationImage = (slug: string) => `${import.meta.env.BASE_URL}img/stations/${slug}.png`;
