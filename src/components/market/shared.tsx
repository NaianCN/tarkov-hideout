import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import {
  bestSell,
  canListOnFlea,
  fleaAccess,
  isStale,
  isThin,
  type MarketData,
  type MarketItem,
  type SortDirection,
} from '../../lib/market';

const PAGE_SIZE = 100;

export const ViewContext = createContext('');
const viewState = new Map<string, unknown>();

// 仅在当前页面会话中保留各视图的排序、筛选和翻页位置。
export function useViewState<T>(key: string, initial: T) {
  const id = useContext(ViewContext) + ':' + key;
  const state = useState<T>(() => (viewState.has(id) ? (viewState.get(id) as T) : initial));
  const [value] = state;
  useLayoutEffect(() => {
    viewState.set(id, value);
  }, [id, value]);
  return state;
}

export const FavoritesContext = createContext<{
  favorites: Set<string>;
  watch: Set<string>;
  toggleWatch: (id: string) => void;
  calculate: (item: MarketItem) => void;
  needs: Map<string, number>;
  toggleFavorite: (id: string) => void;
} | null>(null);

export function useFavorites() {
  const value = useContext(FavoritesContext);
  if (!value) throw new Error('useFavorites 必须在 FavoritesContext 内使用');
  return value;
}

export const rub = (value: number) => `${Math.round(value).toLocaleString('zh-CN')} ₽`;

export const iconOf = (item: MarketItem) => item.icon ?? `https://assets.tarkov.dev/${item.id}-icon.webp`;

export const traderNames = (data: MarketData) => new Map(data.traders.map((t) => [t.id, t.name]));

/** 物品实际占的格子形状 */
function Footprint({ item }: { item: MarketItem }) {
  return (
    <span
      className="footprint"
      role="img"
      aria-label={`占 ${item.width}×${item.height} 格`}
      title={`${item.width}×${item.height}`}
      style={{ gridTemplateColumns: `repeat(${item.width}, 5px)` }}
    >
      {Array.from({ length: item.width * item.height }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

export function ItemName({ item }: { item: MarketItem }) {
  return (
    <span className="market-item">
      <img src={iconOf(item)} alt="" width="40" height="40" loading="lazy" />
      <span className="market-item-text">
        <span className="market-item-name">{item.name}</span>
        <span className="market-item-meta">
          <Footprint item={item} />
          {item.shortName}
        </span>
      </span>
    </span>
  );
}

function FavoriteStar({ item }: { item: MarketItem }) {
  const { favorites, toggleFavorite } = useFavorites();
  const active = favorites.has(item.id);
  return (
    <button
      type="button"
      className="fav-star"
      aria-pressed={active}
      aria-label={`${active ? '取消收藏' : '收藏'}${item.name}`}
      title={active ? '取消收藏' : '收藏'}
      onClick={(event) => {
        event.stopPropagation();
        toggleFavorite(item.id);
      }}
    >
      {active ? '★' : '☆'}
    </button>
  );
}

/** 表格的物品列：左边是收藏星标，其余部分点击展开详情 */
export function ItemCell({ item, open, onToggle }: { item: MarketItem; open: boolean; onToggle: () => void }) {
  const { needs } = useFavorites();
  return (
    <div className="market-item-cell">
      <FavoriteStar item={item} />
      <ExpandButton open={open} onToggle={onToggle}>
        <ItemName item={item} />
      </ExpandButton>
      {needs.has(item.id) && <small className="need-count">缺 {needs.get(item.id)}</small>}
    </div>
  );
}

export function FleaBadges({ item, fetchedAt }: { item: MarketItem; fetchedAt: string }) {
  if (!item.flea) return null;
  return (
    <>
      {isThin(item.flea) && (
        <span className="price-flag" title="挂单少于 3 个，最低价可能不准">
          挂单少
        </span>
      )}
      {isStale(item.flea, fetchedAt) && (
        <span className="price-flag" title={`最后扫描于 ${item.flea.scannedAt.slice(0, 10)}`}>
          价格较旧
        </span>
      )}
    </>
  );
}

/** 跳蚤价，等级不够时变暗并写明原因 */
export function FleaPriceCell({
  item,
  data,
  playerLevel,
}: {
  item: MarketItem;
  data: MarketData;
  playerLevel: number;
}) {
  const access = fleaAccess(item, playerLevel, data.fleaMinLevel);
  switch (access.kind) {
    case 'available':
      return (
        <>
          <span className="price">{rub(access.price)}</span>
          <FleaBadges item={item} fetchedAt={data.fetchedAt} />
        </>
      );
    case 'locked':
      return (
        <>
          <span className="price locked">{rub(access.price)}</span>
          <span className="price-flag locked">需 {access.requiredLevel} 级</span>
        </>
      );
    case 'banned':
      return <span className="price-none">跳蚤不可售</span>;
    case 'no-offers':
      return <span className="price-none">暂无挂单</span>;
  }
}

export function ItemPriceDetail({
  item,
  data,
  playerLevel,
}: {
  item: MarketItem;
  data: MarketData;
  playerLevel: number;
}) {
  const { calculate, watch, toggleWatch } = useFavorites();
  const names = traderNames(data);
  const best = bestSell(item);
  const offers = [...item.sell].sort((a, b) => b.price - a.price);
  return (
    <div className="price-detail">
      <div>
        <div className="detail-tools">
          <h3>跳蚤市场</h3>
          {canListOnFlea(item) && (
            <button type="button" onClick={() => calculate(item)}>
              计算手续费
            </button>
          )}
          <button type="button" aria-pressed={watch.has(item.id)} onClick={() => toggleWatch(item.id)}>
            {watch.has(item.id) ? '取消关注价格' : '关注价格'}
          </button>
        </div>
        {item.flea ? (
          <dl className="price-facts">
            <div>
              <dt>最低价</dt>
              <dd>
                <FleaPriceCell item={item} data={data} playerLevel={playerLevel} />
              </dd>
            </div>
            <div>
              <dt>购买等级</dt>
              <dd className="price">{Math.max(data.fleaMinLevel, item.flea.minLevel)} 级</dd>
            </div>
            <div>
              <dt>24 小时均价</dt>
              <dd className="price">{rub(item.flea.avg)}</dd>
            </div>
            <div>
              <dt>48 小时涨跌</dt>
              <dd>
                <Change value={item.flea.change} />
              </dd>
            </div>
            <div>
              <dt>挂单数</dt>
              <dd className="price">{item.flea.offers}</dd>
            </div>
            <div>
              <dt>价格扫描于</dt>
              <dd className="price">{item.flea.scannedAt.slice(0, 10)}</dd>
            </div>
          </dl>
        ) : (
          <p className="empty">{item.noFlea ? '这个物品不能在跳蚤市场交易。' : '暂时没有挂单。'}</p>
        )}
      </div>
      <div>
        <h3>卖给商人</h3>
        {offers.length > 0 ? (
          <ul className="price-offers">
            {offers.map((offer) => (
              <li key={offer.traderId} className={offer === best || offer.price === best?.price ? 'best' : undefined}>
                <span>{names.get(offer.traderId) ?? offer.traderId}</span>
                <span className="price">{rub(offer.price)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">没有商人收购。</p>
        )}
      </div>
    </div>
  );
}

export function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="price-none">无数据</span>;
  const className = value > 0 ? 'change up' : value < 0 ? 'change down' : 'change';
  return (
    <span className={className}>
      {value > 0 ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}

export interface Sort<K extends string> {
  key: K;
  direction: SortDirection;
}

export function nextSort<K extends string>(current: Sort<K>, key: K, firstDirection: SortDirection): Sort<K> {
  if (current.key !== key) return { key, direction: firstDirection };
  return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}

export function SortHeader<K extends string>({
  sortKey,
  sort,
  onSort,
  className,
  children,
}: {
  sortKey: K;
  sort: Sort<K>;
  onSort: (key: K) => void;
  className?: string;
  children: ReactNode;
}) {
  const active = sort.key === sortKey;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" className={active ? 'sort active' : 'sort'} onClick={() => onSort(sortKey)}>
        {children}
        {active && <span aria-hidden="true">{sort.direction === 'asc' ? ' ▲' : ' ▼'}</span>}
      </button>
    </th>
  );
}

/** 手机上隐藏部分表头，用这个控件排序 */
export function SortSelect<K extends string>({
  options,
  sort,
  onChange,
}: {
  options: { key: K; label: string }[];
  sort: Sort<K>;
  onChange: (sort: Sort<K>) => void;
}) {
  return (
    <span className="sort-select">
      <label>
        排序
        <select value={sort.key} onChange={(e) => onChange({ key: e.target.value as K, direction: sort.direction })}>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => onChange({ key: sort.key, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
      >
        {sort.direction === 'asc' ? '升序' : '降序'}
      </button>
    </span>
  );
}

/** 条件变化时回到第一页 */
export function usePaged<T>(rows: T[], resetKey: string) {
  const [page, setPage] = useViewState('page', { resetKey, limit: PAGE_SIZE });
  const limit = page.resetKey === resetKey ? page.limit : PAGE_SIZE;
  useLayoutEffect(() => {
    if (page.resetKey !== resetKey) setPage({ resetKey, limit: PAGE_SIZE });
  }, [page.resetKey, resetKey, setPage]);
  return {
    shown: rows.slice(0, limit),
    more:
      rows.length > limit ? (
        <button type="button" className="market-more" onClick={() => setPage({ resetKey, limit: limit + PAGE_SIZE })}>
          再显示 {Math.min(PAGE_SIZE, rows.length - limit)} 个（还剩 {rows.length - limit} 个）
        </button>
      ) : null,
  };
}

/** 整行可点，真正的展开按钮放在名称列，键盘可以操作 */
function ExpandButton({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="market-expand"
      aria-expanded={open}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      {children}
    </button>
  );
}
