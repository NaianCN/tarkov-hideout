import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  clampPlayerLevel,
  downloadPercent,
  MAX_PLAYER_LEVEL,
  MIN_PLAYER_LEVEL,
  parseFavorites,
  parseSettings,
  type MarketData,
  type MarketItem,
  OTHER_CATEGORY,
} from '../../lib/market';
import { getMarketPrices, loadMarketPrices, saveMarketPrices } from '../../lib/market-data';
import { downloadMarket } from '../../lib/build-market.mjs';
import { createPortal } from 'react-dom';
import { CategoryTree } from './CategoryTree';
import { ResponsivePanel, useStickyHeight } from '../ResponsivePanel';
import { data as hideout, useProgress } from '../../store';
import { summarizeTracked } from '../../lib/progress';
import { FeeCalculator } from './FeeCalculator';
import { MarketBrowse } from './MarketBrowse';
import { MarketLadder } from './MarketLadder';
import { FavoritesContext, ViewContext } from './shared';
import { TraderSell } from './TraderSell';

const SETTINGS_KEY = 'tarkov-market-settings-v1';
const FAVORITES_KEY = 'tarkov-market-favorites-v1';

type MarketTab = 'browse' | 'ladder' | 'tops' | 'sell' | 'fee';
type PersonalTab = 'favorites' | 'watch' | 'tracked';
type Tab = MarketTab | PersonalTab;
const marketTabs: Record<MarketTab, string> = {
  browse: '市场浏览',
  ladder: '单格天梯',
  tops: '分类排行',
  sell: '商人收购',
  fee: '手续费',
};
const personalTabs: Record<PersonalTab, string> = { favorites: '收藏物品', watch: '关注价格', tracked: '追踪物资' };
let rememberedTab: MarketTab = 'browse';
let rememberedPersonal: PersonalTab = 'favorites';
let rememberedCategory: string | null = null;
let rememberedQuery = '';
let personalQuery = '';
const scrollPositions = new Map<Tab, number>();

function useSavedIds(key: string) {
  const [ids, setIds] = useState(() => {
    try {
      return parseFavorites(localStorage.getItem(key));
    } catch {
      return new Set<string>();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
    } catch {
      /* 禁用存储时仅当前页面有效 */
    }
  }, [ids, key]);
  const toggle = useCallback(
    (id: string) =>
      setIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  return [ids, toggle] as const;
}

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

function readSettings() {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

function PlayerLevelInput({ value, onChange }: { value: number; onChange: (level: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  return (
    <label className="player-level">
      玩家等级
      <input
        type="number"
        min={MIN_PLAYER_LEVEL}
        max={MAX_PLAYER_LEVEL}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value !== '') onChange(clampPlayerLevel(Number(e.target.value)));
        }}
        onBlur={() => setDraft(String(value))}
      />
    </label>
  );
}

export function Market({ personal }: { personal: boolean }) {
  const [data, setData] = useState<MarketData | null>(getMarketPrices);
  const [error, setError] = useState('');
  const [marketTab, setMarketTab] = useState<MarketTab>(rememberedTab);
  const [personalTab, setPersonalTab] = useState<PersonalTab>(rememberedPersonal);
  const tab = personal ? personalTab : marketTab;
  const [marketSearch, setMarketSearch] = useState(rememberedQuery);
  const [personalSearch, setPersonalSearch] = useState(personalQuery);
  const query = personal ? personalSearch : marketSearch;
  const [selected, setSelected] = useState(rememberedCategory);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [quickItem, setQuickItem] = useState<MarketItem>();
  const { progress } = useProgress();
  const needs = useMemo(
    () =>
      new Map(
        summarizeTracked(progress, hideout.stations)
          .filter((s) => s.missing > 0)
          .map((s) => [s.itemId, s.missing]),
      ),
    [progress],
  );
  const tracked = useMemo(() => new Set(needs.keys()), [needs]);
  const [favorites, toggleFavorite] = useSavedIds(FAVORITES_KEY);
  const [watch, toggleWatch] = useSavedIds('tarkov-market-watch-v1');
  const [pins, togglePin] = useSavedIds('tarkov-category-pins-v1');
  const categoryId = selected === OTHER_CATEGORY || data?.categories.some((c) => c.id === selected) ? selected : null;
  const hasCategories = tab === 'browse' || tab === 'ladder' || tab === 'tops';
  const categoryName = data?.categories.find((c) => c.id === categoryId)?.name ?? (categoryId ? '未分类' : '全部分类');
  const ready = !!data;
  useLayoutEffect(() => {
    setTools(document.getElementById('market-tools'));
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    window.scrollTo(0, scrollPositions.get(tab) ?? 0);
    const save = () => scrollPositions.set(tab, window.scrollY);
    window.addEventListener('scroll', save);
    return () => window.removeEventListener('scroll', save);
  }, [tab, ready]);
  const [playerLevel, setPlayerLevel] = useState(() => readSettings().playerLevel);

  const [refreshPercent, setRefreshPercent] = useState<number | null>(null);
  const [refreshMessage, setRefreshMessage] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await loadMarketPrices());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const refresh = async () => {
    setRefreshPercent(0);
    setRefreshMessage('');
    let received = 0;
    try {
      const { data: prices } = await downloadMarket((bytes) => {
        received += bytes;
        setRefreshPercent(downloadPercent(received));
      });
      setData(prices);
      await saveMarketPrices(prices);
      setRefreshMessage('价格已更新。');
    } catch (err) {
      setRefreshMessage(`刷新失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRefreshPercent(null);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    rememberedTab = marketTab;
    rememberedPersonal = personalTab;
    rememberedQuery = marketSearch;
    personalQuery = personalSearch;
    rememberedCategory = selected;
  }, [marketTab, personalTab, marketSearch, personalSearch, selected]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ playerLevel }));
    } catch {
      // 存不了时本次仍然可用，下次回到默认等级
    }
  }, [playerLevel]);

  const favoritesValue = useMemo(
    () => ({
      favorites,
      toggleFavorite,
      watch,
      toggleWatch,
      needs,
      calculate: setQuickItem,
    }),
    [favorites, toggleFavorite, watch, toggleWatch, needs],
  );

  const header = useStickyHeight('--market-height', ready && !error);
  if (error) {
    return (
      <div className="market-status" role="alert">
        <p>市场数据加载失败：{error}</p>
        <button type="button" className="primary" onClick={() => void load()}>
          重试
        </button>
      </div>
    );
  }
  if (!data) return <p className="market-status">正在加载 PVE 价格…</p>;

  const counts = { favorites: favorites.size, watch: watch.size, tracked: tracked.size };
  const include = { favorites, watch, tracked };
  const empty = {
    favorites: '点物品旁的 ☆ 添加收藏。',
    watch: '展开物品详情，点击「关注价格」添加到这里。',
    tracked: '暂无缺口。可在藏身处追踪设施，查看下一级所缺物资。',
  };
  const choose = (id: string | null) => {
    setSelected(id);
    scrollPositions.clear();
    window.scrollTo(0, 0);
  };
  return (
    <FavoritesContext.Provider value={favoritesValue}>
      {tools &&
        createPortal(
          <>
            <PlayerLevelInput value={playerLevel} onChange={setPlayerLevel} />
            {playerLevel < data.fleaMinLevel && (
              <span className="market-level-hint">跳蚤市场 {data.fleaMinLevel} 级解锁</span>
            )}
            <span className="market-refresh">
              <span className="market-updated">更新于 {formatTime(data.fetchedAt)}</span>
              <button type="button" disabled={refreshPercent !== null} onClick={() => void refresh()}>
                {refreshPercent === null ? '刷新价格' : `正在刷新 ${refreshPercent}%`}
              </button>
            </span>
          </>,
          tools,
        )}
      <section ref={header} className="market-head">
        <div className="tabs" role="group" aria-label={personal ? '收藏页面' : '市场页面'}>
          {personal
            ? (Object.keys(personalTabs) as PersonalTab[]).map((id) => (
                <button key={id} type="button" aria-pressed={tab === id} onClick={() => setPersonalTab(id)}>
                  {personalTabs[id]}（{counts[id]}）
                </button>
              ))
            : (Object.keys(marketTabs) as MarketTab[]).map((id) => (
                <button key={id} type="button" aria-pressed={tab === id} onClick={() => setMarketTab(id)}>
                  {marketTabs[id]}
                </button>
              ))}
        </div>
        <input
          className="search"
          type="search"
          placeholder="搜索物品或简称"
          aria-label="搜索物品名称或简称"
          value={query}
          onChange={(e) => {
            (personal ? setPersonalSearch : setMarketSearch)(e.target.value);
            scrollPositions.clear();
            window.scrollTo(0, 0);
          }}
        />
      </section>
      {refreshMessage && (
        <p className="market-refresh-message" role="status">
          {refreshMessage}
        </p>
      )}
      <div className={hasCategories ? 'market-browse' : 'market-content'}>
        {hasCategories && (
          <ResponsivePanel label={categoryName}>
            {(close) => (
              <CategoryTree
                data={data}
                selected={categoryId}
                onSelect={(id) => {
                  choose(id);
                  if (!id || !data.categories.some((c) => c.parentId === id)) close();
                }}
                pins={pins}
                onPin={togglePin}
                playerLevel={playerLevel}
              />
            )}
          </ResponsivePanel>
        )}
        <ViewContext.Provider key={tab} value={tab}>
          {tab === 'browse' && (
            <MarketBrowse data={data} query={query} playerLevel={playerLevel} categoryId={categoryId} />
          )}
          {(tab === 'ladder' || tab === 'tops') && (
            <MarketLadder
              data={data}
              query={query}
              playerLevel={playerLevel}
              categoryId={categoryId ?? ''}
              cards={tab === 'tops'}
            />
          )}
          {tab === 'sell' && <TraderSell data={data} query={query} playerLevel={playerLevel} />}
          {personal && (
            <MarketBrowse
              data={data}
              query={query}
              playerLevel={playerLevel}
              categoryId={null}
              include={include[personalTab]}
              emptyText={empty[personalTab]}
            />
          )}
          {tab === 'fee' && <FeeCalculator data={data} query={query} />}
        </ViewContext.Provider>
      </div>
      {quickItem && <QuickFee item={quickItem} data={data} close={() => setQuickItem(undefined)} />}
      <p className="market-source">
        PVE 价格来自{' '}
        <a href="https://tarkov.dev" target="_blank" rel="noreferrer">
          tarkov.dev
        </a>
        。
      </p>
    </FavoritesContext.Provider>
  );
}

function QuickFee({ item, data, close }: { item: MarketItem; data: MarketData; close: () => void }) {
  const open = useCallback((dialog: HTMLDialogElement | null) => dialog?.showModal(), []);
  return (
    <dialog ref={open} className="quick-fee" aria-label="计算手续费" onClose={close}>
      <div className="panel-title">
        <strong>计算手续费</strong>
        <button type="button" onClick={(event) => event.currentTarget.closest('dialog')?.close()}>
          关闭
        </button>
      </div>
      <ViewContext.Provider value="quick-fee">
        <FeeCalculator initialItem={item} data={data} query="" />
      </ViewContext.Provider>
    </dialog>
  );
}
