import { useRef, useState, type ChangeEvent } from 'react';
import { ResponsivePanel, useStickyHeight } from './ResponsivePanel';
import type { View } from '../App';
import { EDITIONS, isEditionId } from '../lib/editions';
import type { Filters } from '../lib/filters';
import { emptyProgress, parseSave, totals } from '../lib/progress';
import { data, useProgress } from '../store';

interface Props {
  view: View;
  onView: (view: View) => void;
  onPage: (page: 'hideout' | 'market' | 'favorites') => void;
  filters: Filters;
  onFilters: (filters: Filters) => void;
}

export function Toolbar({ view, onView, onPage, filters, onFilters }: Props) {
  const header = useStickyHeight('--toolbar-height');
  const inMarket = view === 'market' || view === 'favorites';
  const { progress, dispatch, setEdition } = useProgress();
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const t = totals(progress, data.stations);

  const exportSave = () => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tarkov-hideout-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('已导出进度文件。');
  };

  const importSave = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = parseSave(JSON.parse(await file.text()), data.stations);
      if (!parsed) throw new Error('invalid');
      dispatch({ type: 'replace', progress: parsed });
      setMessage('已导入进度。');
    } catch {
      setMessage('导入失败：这不是本工具导出的进度文件，当前进度没有改动。');
    }
  };

  const toggle = (key: 'onlyMissing' | 'onlyFir' | 'hideFinished', label: string, title?: string) => (
    <label className="toggle" title={title}>
      <input
        type="checkbox"
        checked={filters[key]}
        onChange={(e) => onFilters({ ...filters, [key]: e.target.checked })}
      />
      {label}
    </label>
  );

  return (
    <header ref={header} className="toolbar">
      <div className="toolbar-top">
        <h1>
          {view === 'favorites' ? '我的收藏' : inMarket ? '塔科夫 PVE 市场' : '塔科夫藏身处物资清单'}
          <small>非官方工具</small>
        </h1>
        <div className="tabs page-switch" role="group" aria-label="切换页面">
          <button type="button" aria-pressed={!inMarket} onClick={() => onPage('hideout')}>
            藏身处
          </button>
          <button type="button" aria-pressed={view === 'market'} onClick={() => onPage('market')}>
            PVE 市场
          </button>
          <button type="button" aria-pressed={view === 'favorites'} onClick={() => onPage('favorites')}>
            我的收藏
          </button>
        </div>
        {inMarket && <div id="market-tools" />}
        {!inMarket && (
          <>
            <dl className="totals">
              <div>
                <dt>已建等级</dt>
                <dd>
                  {t.levelsBuilt}/{t.levels}
                </dd>
              </div>
              <div>
                <dt>物资完成度</dt>
                <dd>{Math.floor(t.completion * 100)}%</dd>
              </div>
            </dl>
            <ResponsivePanel label="设置" always onClose={() => setConfirmingReset(false)}>
              {() => (
                <div className="settings-body">
                  <label className="edition">
                    游戏版本
                    <select
                      value={progress.edition}
                      onChange={(e) => {
                        if (isEditionId(e.target.value)) setEdition(e.target.value);
                      }}
                    >
                      {EDITIONS.map((edition) => (
                        <option key={edition.id} value={edition.id}>
                          {edition.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="save-actions">
                    <button type="button" onClick={exportSave}>
                      导出
                    </button>
                    <button type="button" onClick={() => fileInput.current?.click()}>
                      导入
                    </button>
                    <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importSave} />
                    {confirmingReset ? (
                      <>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => {
                            dispatch({ type: 'replace', progress: emptyProgress(progress.edition) });
                            setConfirmingReset(false);
                            setMessage('已清空全部进度。');
                          }}
                        >
                          确认清空
                        </button>
                        <button type="button" onClick={() => setConfirmingReset(false)}>
                          取消
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmingReset(true)}>
                        清空进度
                      </button>
                    )}
                  </div>
                </div>
              )}
            </ResponsivePanel>
          </>
        )}
      </div>
      {!inMarket && (
        <div className="toolbar-bottom">
          <div className="tabs" role="group" aria-label="切换视图">
            <button type="button" aria-pressed={view === 'stations'} onClick={() => onView('stations')}>
              按设施
            </button>
            <button type="button" aria-pressed={view === 'items'} onClick={() => onView('items')}>
              物品总览
            </button>
            <button type="button" aria-pressed={view === 'tracked'} onClick={() => onView('tracked')}>
              追踪（{progress.tracked.length}）
            </button>
            <button type="button" aria-pressed={view === 'route'} onClick={() => onView('route')}>
              建造路线
            </button>
          </div>
          {(view === 'stations' || view === 'items' || view === 'tracked') && (
            <>
              <input
                className="search"
                type="search"
                placeholder="搜索物品或设施"
                aria-label="搜索物品或设施"
                value={filters.query}
                onChange={(e) => onFilters({ ...filters, query: e.target.value })}
              />
              <ResponsivePanel label="筛选">
                {() => (
                  <div className="filter-set">
                    {toggle('onlyMissing', '只看缺口')}
                    {toggle('onlyFir', '只看 FiR', '只显示必须战局内找到的物品')}
                    {view === 'stations' && toggle('hideFinished', '隐藏已建完设施')}
                  </div>
                )}
              </ResponsivePanel>
            </>
          )}
          {message && (
            <p className="message" role="status">
              {message}
            </p>
          )}
        </div>
      )}
    </header>
  );
}
