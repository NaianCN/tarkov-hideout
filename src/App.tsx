import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BuildRoute } from './components/BuildRoute';
import { ItemOverview } from './components/ItemOverview';
import { StationDetail } from './components/StationDetail';
import { ResponsivePanel } from './components/ResponsivePanel';
import { StationGrid } from './components/StationGrid';
import { Toolbar } from './components/Toolbar';
import { TrackedItems } from './components/TrackedItems';
import { emptyFilters, type Filters } from './lib/filters';
import { loadMarketPrices } from './lib/market-data';
import { data, stationOrder, stationsById, useProgress, wasSaveCorrupted } from './store';

export type View = 'stations' | 'items' | 'tracked' | 'route' | 'market' | 'favorites';
export type HideoutView = Exclude<View, 'market' | 'favorites'>;

const MARKET_HASH = '#market';
const Market = lazy(async () => {
  // 让数据请求与市场代码并行。市场组件负责显示加载错误和重试。
  void loadMarketPrices().catch(() => {});
  const { Market } = await import('./components/market/Market');
  return { default: Market };
});

/** 左侧列表顶部吸附的切换按钮高度，与 styles.css 保持一致 */
const RAIL_STICKY_HEIGHT = 44;

function StorageReminder() {
  const dialog = useRef<HTMLDialogElement>(null);
  const key = 'tarkov-storage-reminder-v1';
  useEffect(() => {
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      // 禁用会话存储时仍显示提醒。
    }
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="storage-reminder"
      ref={dialog}
      aria-labelledby="storage-title"
      aria-describedby="storage-message"
      onClose={() => {
        try {
          sessionStorage.setItem(key, '1');
        } catch {
          /* 当前页面可继续使用 */
        }
      }}
    >
      <h2 id="storage-title">本地存储提醒</h2>
      <p id="storage-message">数据仅保留到本设备本浏览器</p>
      <form method="dialog">
        <button className="primary" type="submit">
          知道了
        </button>
      </form>
    </dialog>
  );
}

export function App() {
  // 市场是单独的页面，地址带 #market，刷新后还在市场
  const [view, setView] = useState<View>(() =>
    window.location.hash === '#favorites' ? 'favorites' : window.location.hash === MARKET_HASH ? 'market' : 'stations',
  );
  const [lastHideoutView, setLastHideoutView] = useState<HideoutView>('stations');
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedId, setSelectedId] = useState(stationOrder[0].station.id);
  const [jumpTo, setJumpTo] = useState<{ stationId: string; level: number } | null>(null);
  const [alignTick, setAlignTick] = useState(0);
  const { notice, clearNotice } = useProgress();
  const selected = stationsById.get(selectedId) ?? stationOrder[0].station;

  const openStage = (stationId: string, level: number) => {
    setSelectedId(stationId);
    setView('stations');
    setLastHideoutView('stations');
    setJumpTo({ stationId, level });
  };

  const switchView = (next: View) => {
    setView(next);
    if (next !== 'market' && next !== 'favorites') setLastHideoutView(next);
    window.history.replaceState(
      null,
      '',
      next === 'favorites'
        ? '#favorites'
        : next === 'market'
          ? MARKET_HASH
          : window.location.pathname + window.location.search,
    );
    if (next !== 'market' && next !== 'favorites') window.scrollTo(0, 0);
  };

  // 从市场回到藏身处时回到离开前的视图
  const switchPage = (page: 'hideout' | 'market' | 'favorites') =>
    switchView(page === 'hideout' ? lastHideoutView : page);

  const selectStation = (id: string) => {
    setSelectedId(id);
    setAlignTick((tick) => tick + 1);
  };

  useEffect(() => {
    if (!jumpTo || view !== 'stations') return;
    document.getElementById(`stage-${jumpTo.stationId}-${jumpTo.level}`)?.scrollIntoView({ block: 'start' });
    setJumpTo(null);
  }, [jumpTo, view]);

  // 切换设施后让详情从顶部开始，和左侧列表对齐；单列布局下直接滚到详情
  useEffect(() => {
    if (alignTick === 0) return;
    const detail = document.querySelector('.detail');
    if (!detail) return;
    const singleColumn = window.matchMedia('(max-width: 860px)').matches;
    if (singleColumn || detail.getBoundingClientRect().top < 0) detail.scrollIntoView({ block: 'start' });
  }, [alignTick]);

  // 选中的设施始终露在左侧列表可见范围内，不带动页面滚动
  useEffect(() => {
    const rail = document.querySelector('.rail');
    const row = rail?.querySelector('.rail-row.selected');
    if (!rail || !row) return;
    const railTop = rail.getBoundingClientRect().top + RAIL_STICKY_HEIGHT;
    const rowRect = row.getBoundingClientRect();
    const railBottom = rail.getBoundingClientRect().bottom;
    if (rowRect.top < railTop) rail.scrollTop -= railTop - rowRect.top;
    else if (rowRect.bottom > railBottom) rail.scrollTop += rowRect.bottom - railBottom;
  }, [selectedId, view]);

  return (
    <div className="app">
      <StorageReminder />
      <Toolbar view={view} onView={switchView} onPage={switchPage} filters={filters} onFilters={setFilters} />
      {wasSaveCorrupted() && <p className="banner">存档无法读取，已从空进度开始。可以“导入”之前导出的文件。</p>}
      {view === 'stations' ? (
        <main className="layout">
          <ResponsivePanel label={`切换设施 · ${selected.name}`}>
            {(close) => (
              <StationGrid
                filters={filters}
                onFilters={setFilters}
                selectedId={selected.id}
                onSelect={(id) => {
                  close();
                  selectStation(id);
                }}
              />
            )}
          </ResponsivePanel>
          <StationDetail key={selected.id} station={selected} filters={filters} />
        </main>
      ) : view === 'items' ? (
        <main className="overview">
          <ItemOverview filters={filters} onOpenStage={openStage} />
        </main>
      ) : view === 'tracked' ? (
        <main className="overview">
          <TrackedItems filters={filters} onOpenStage={openStage} />
        </main>
      ) : view === 'route' ? (
        <main className="route">
          <BuildRoute onOpenStage={openStage} />
        </main>
      ) : (
        <main className="market">
          <Suspense fallback={<p className="market-status">正在加载 PVE 价格…</p>}>
            <Market personal={view === 'favorites'} />
          </Suspense>
        </main>
      )}
      {notice && (
        <div className="notice" role="status">
          <p>{notice}</p>
          <button type="button" onClick={clearNotice}>
            知道了
          </button>
        </div>
      )}
      {view !== 'market' && view !== 'favorites' && (
        <footer className="footer">
          <p>
            数据和图片来自{' '}
            <a href="https://tarkov.dev" target="_blank" rel="noreferrer">
              tarkov.dev
            </a>
            ，抓取于 {data.fetchedAt}。游戏素材版权归 Battlestate Games 所有。
          </p>
        </footer>
      )}
    </div>
  );
}
