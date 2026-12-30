import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clampPlayerLevel,
  downloadPercent,
  MAX_PLAYER_LEVEL,
  MIN_PLAYER_LEVEL,
  parseFavorites,
  parseSettings,
  type MarketData,
} from '../../lib/market';
import { getMarketPrices, loadMarketPrices, saveMarketPrices } from '../../lib/market-data';
import { downloadMarket } from '../../lib/build-market.mjs';
import { CategoryTops } from './CategoryTops';
import { FeeCalculator } from './FeeCalculator';
import { MarketBrowse } from './MarketBrowse';
import { MarketLadder } from './MarketLadder';
import { FavoritesContext } from './shared';
import { TraderSell } from './TraderSell';

const SETTINGS_KEY = 'tarkov-market-settings-v1';
const FAVORITES_KEY = 'tarkov-market-favorites-v1';

type Tab = 'browse' | 'ladder' | 'tops' | 'sell' | 'favorites' | 'fee';
const TABS: { id: Exclude<Tab, 'favorites' | 'fee'>; label: string }[] = [
  { id: 'browse', label: '市场' },
  { id: 'ladder', label: '单格天梯' },
  { id: 'tops', label: '分类前三' },
  { id: 'sell', label: '商人收购' },
];

// 切到别的视图再回来时保留子页和搜索词。
let rememberedTab: Tab = 'browse';
let rememberedQuery = '';

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

function readFavorites() {
  try {
    return parseFavorites(localStorage.getItem(FAVORITES_KEY));
  } catch {
    return new Set<string>();
  }
}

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

export function Market() {
  const [data, setData] = useState<MarketData | null>(getMarketPrices);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>(rememberedTab);
  const [query, setQuery] = useState(rememberedQuery);
  const [playerLevel, setPlayerLevel] = useState(() => readSettings().playerLevel);
  const [favorites, setFavorites] = useState(readFavorites);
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
    rememberedTab = tab;
    rememberedQuery = query;
  }, [tab, query]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ playerLevel }));
    } catch {
      // 存不了时本次仍然可用，下次回到默认等级
    }
  }, [playerLevel]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    } catch {
      // 存不了时本次仍然可用，下次回到之前的收藏
    }
  }, [favorites]);

  const favoritesValue = useMemo(
    () => ({
      favorites,
      toggleFavorite: (id: string) =>
        setFavorites((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        }),
    }),
    [favorites],
  );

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

  const favoriteCount = data.items.filter((item) => favorites.has(item.id)).length;

  return (
    <FavoritesContext.Provider value={favoritesValue}>
      <div className="market-head">
        <div className="tabs" role="group" aria-label="市场页面">
          {TABS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={tab === 'favorites'} onClick={() => setTab('favorites')}>
            收藏（{favoriteCount}）
          </button>
          <button type="button" aria-pressed={tab === 'fee'} onClick={() => setTab('fee')}>
            手续费
          </button>
        </div>
        <input
          className="search"
          type="search"
          placeholder="搜索物品"
          aria-label="搜索物品名称或简称"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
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
        {refreshMessage && (
          <p className="market-refresh-message" role="status">
            {refreshMessage}
          </p>
        )}
      </div>
      {tab === 'browse' && <MarketBrowse data={data} query={query} playerLevel={playerLevel} />}
      {tab === 'ladder' && <MarketLadder data={data} query={query} playerLevel={playerLevel} />}
      {tab === 'tops' && <CategoryTops data={data} query={query} playerLevel={playerLevel} />}
      {tab === 'sell' && <TraderSell data={data} query={query} playerLevel={playerLevel} />}
      {tab === 'favorites' && <MarketBrowse data={data} query={query} playerLevel={playerLevel} favoritesOnly />}
      {tab === 'fee' && <FeeCalculator data={data} query={query} />}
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
