import { baseLevel, DEFAULT_EDITION, isEditionId, type EditionId } from './editions';

export interface Requirement {
  itemId: string;
  count: number;
  fir: boolean;
}

export interface StationLevel {
  level: number;
  constructionTime: number;
  items: Requirement[];
  requires: {
    stations: { stationId: string; level: number }[];
    traders: { name: string; value: number; type: string }[];
    skills: { name: string; level: number }[];
  };
}

export interface Station {
  id: string;
  slug: string;
  name: string;
  levels: StationLevel[];
}

export interface Item {
  name: string;
  shortName: string;
  wikiLink: string | null;
}

export interface HideoutData {
  fetchedAt: string;
  gameMode: string;
  stations: Station[];
  items: Record<string, Item>;
}

export interface Progress {
  version: 1;
  /** 游戏版本，决定开局自带的设施等级 */
  edition: EditionId;
  /** 设施 id -> 已建等级，未出现表示未标记 */
  levels: Record<string, number>;
  /** 手动降级时保留已填满的物资，直到再次修改该级。 */
  pausedLevels?: Record<string, number>;
  /** reqKey -> 该阶段已有数量 */
  counts: Record<string, number>;
  /** 追踪中的设施 id，按加入先后排列 */
  tracked: string[];
}

export const emptyProgress = (edition: EditionId = DEFAULT_EDITION): Progress => ({
  version: 1,
  edition,
  levels: {},
  counts: {},
  tracked: [],
});

export function reqKey(stationId: string, level: number, req: Requirement): string {
  return `${stationId}-${level}-${req.itemId}-${req.fir ? 'fir' : 'any'}`;
}

export function builtLevel(progress: Progress, stationId: string): number {
  return Math.max(progress.levels[stationId] ?? 0, baseLevel(progress.edition, stationId));
}

export function isBuilt(progress: Progress, stationId: string, level: number): boolean {
  return builtLevel(progress, stationId) >= level;
}

export function maxLevel(station: Station): number {
  return station.levels.reduce((max, l) => Math.max(max, l.level), 0);
}

export function isFinished(progress: Progress, station: Station): boolean {
  return builtLevel(progress, station.id) >= maxLevel(station);
}

export function clampCount(value: number, need: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(need, Math.max(0, Math.trunc(value)));
}

/** 卢布这类大额需求按 1000 增减，否则点不完 */
export function stepFor(need: number): number {
  return need >= 1000 ? 1000 : 1;
}

/** 小图标下放不下完整的大数字，1 万以上用“万”表示 */
export function shortCount(value: number): string {
  if (value < 10000) return value.toLocaleString('zh-CN');
  return `${Number((value / 10000).toFixed(1))}万`;
}

export function setLevel(progress: Progress, station: Station, level: number): Progress {
  return {
    ...progress,
    levels: { ...progress.levels, [station.id]: Math.min(maxLevel(station), Math.max(0, Math.trunc(level))) },
  };
}

export function setCount(
  progress: Progress,
  stationId: string,
  level: number,
  req: Requirement,
  value: number,
): Progress {
  return {
    ...progress,
    counts: { ...progress.counts, [reqKey(stationId, level, req)]: clampCount(value, req.count) },
  };
}

export function getCount(progress: Progress, stationId: string, level: number, req: Requirement): number {
  return clampCount(progress.counts[reqKey(stationId, level, req)] ?? 0, req.count);
}

/** 已建等级的物品算作完成，保存的计数不变 */
export function effectiveCount(progress: Progress, stationId: string, level: number, req: Requirement): number {
  return isBuilt(progress, stationId, level) ? req.count : getCount(progress, stationId, level, req);
}

export function missing(progress: Progress, stationId: string, level: number, req: Requirement): number {
  return req.count - effectiveCount(progress, stationId, level, req);
}

/** 完成度：每条需求权重相同，避免几十万卢布压过其他物品 */
export function levelCompletion(progress: Progress, stationId: string, level: StationLevel): number {
  if (level.items.length === 0) return 1;
  const sum = level.items.reduce(
    (total, req) => total + effectiveCount(progress, stationId, level.level, req) / req.count,
    0,
  );
  return sum / level.items.length;
}

export function nextLevel(progress: Progress, station: Station): StationLevel | null {
  const built = builtLevel(progress, station.id);
  return station.levels.find((l) => l.level > built) ?? null;
}

export function toggleTracked(progress: Progress, stationId: string): Progress {
  const tracked = progress.tracked.includes(stationId)
    ? progress.tracked.filter((id) => id !== stationId)
    : [...progress.tracked, stationId];
  return { ...progress, tracked };
}

export function totals(progress: Progress, stations: Station[]) {
  let levels = 0;
  let levelsBuilt = 0;
  let reqs = 0;
  let filled = 0;
  for (const station of stations) {
    for (const level of station.levels) {
      levels += 1;
      if (isBuilt(progress, station.id, level.level)) levelsBuilt += 1;
      for (const req of level.items) {
        reqs += 1;
        filled += effectiveCount(progress, station.id, level.level, req) / req.count;
      }
    }
  }
  return { levels, levelsBuilt, completion: reqs === 0 ? 1 : filled / reqs };
}

/** 前置设施中尚未达到的等级，只用于提示 */
export function unmetStations(progress: Progress, level: StationLevel) {
  return level.requires.stations.filter((r) => builtLevel(progress, r.stationId) < r.level);
}

/** 建到某级前必须先建好的其他设施，含更低等级的要求；同一设施的前一级由“标记到该级”隐含，版本自带的等级不需要前置 */
export function blockers(progress: Progress, station: Station, level: number) {
  const base = baseLevel(progress.edition, station.id);
  const needed = new Map<string, number>();
  for (const stationLevel of station.levels) {
    if (stationLevel.level > level || stationLevel.level <= base) continue;
    for (const req of stationLevel.requires.stations) {
      if (req.stationId === station.id || builtLevel(progress, req.stationId) >= req.level) continue;
      needed.set(req.stationId, Math.max(needed.get(req.stationId) ?? 0, req.level));
    }
  }
  return [...needed].map(([stationId, needLevel]) => ({ stationId, level: needLevel }));
}

export function canMark(progress: Progress, station: Station, level: number): boolean {
  if (level < baseLevel(progress.edition, station.id)) return false;
  return level <= builtLevel(progress, station.id) || blockers(progress, station, level).length === 0;
}

/** 设施已出现：已经建过，或 1 级的前置都已满足 */
export function isUnlocked(progress: Progress, station: Station): boolean {
  return builtLevel(progress, station.id) > 0 || blockers(progress, station, 1).length === 0;
}

/** 从已降级的设施出发，把依赖它们的设施一并退回；版本自带的等级不受影响 */
function cascadeDown(progress: Progress, stations: Station[], changedIds: string[]): Progress {
  let result = progress;
  const pending = [...changedIds];
  while (pending.length > 0) {
    const changedId = pending.pop()!;
    for (const other of stations) {
      if (other.id === changedId) continue;
      const base = baseLevel(result.edition, other.id);
      const broken = other.levels.find(
        (l) =>
          l.level > base &&
          l.level <= builtLevel(result, other.id) &&
          l.requires.stations.some((r) => r.stationId === changedId && builtLevel(result, changedId) < r.level),
      );
      if (broken) {
        result = setLevel(result, other, broken.level - 1);
        pending.push(other.id);
      }
    }
  }
  return result;
}

/** 只推进下一级。一次升级可能解锁已备齐的其他设施，直到没有新升级。 */
export function upgradeReady(progress: Progress, stations: Station[]): Progress {
  let result = progress;
  const paused = { ...progress.pausedLevels };
  let changed: boolean;
  do {
    changed = false;
    for (const station of stations) {
      const next = nextLevel(result, station);
      const full = next && next.items.length > 0 &&
        next.items.every((req) => getCount(result, station.id, next.level, req) === req.count);
      if (!full || paused[station.id] !== next.level) delete paused[station.id];
      if (!full || paused[station.id] || !canMark(result, station, next.level)) continue;
      result = setLevel(result, station, next.level);
      changed = true;
    }
  } while (changed);
  if (!progress.pausedLevels) return result;
  const updated = { ...result };
  if (Object.keys(paused).length) updated.pausedLevels = paused;
  else delete updated.pausedLevels;
  return updated;
}

/** 标记等级：前置不满足或低于版本自带等级时不改动；降级时把依赖它的设施一并退回 */
export function markLevel(progress: Progress, stations: Station[], station: Station, level: number): Progress {
  if (!canMark(progress, station, level)) return progress;
  const lowered = level < builtLevel(progress, station.id);
  const result = setLevel(progress, station, level);
  if (!lowered) return upgradeReady(result, stations);
  const next = nextLevel(result, station);
  if (next) result.pausedLevels = { ...progress.pausedLevels, [station.id]: next.level };
  return upgradeReady(cascadeDown(result, stations, [station.id]), stations);
}

/** 切换游戏版本：自带等级变低的设施退回，依赖它们的设施一并退回 */
export function selectEdition(progress: Progress, stations: Station[], edition: EditionId): Progress {
  const result = { ...progress, edition };
  const lowered = stations.filter((s) => builtLevel(result, s.id) < builtLevel(progress, s.id)).map((s) => s.id);
  return upgradeReady(cascadeDown(result, stations, lowered), stations);
}

/** 按设施 1 级的解锁先后排序，tier 从 1 开始连续编号 */
export function unlockOrder(stations: Station[]): { station: Station; tier: number }[] {
  const byId = new Map(stations.map((s) => [s.id, s]));
  const memo = new Map<string, number>();

  const depth = (stationId: string, level: number): number => {
    const key = `${stationId}-${level}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    memo.set(key, 0); // 数据里若出现环，也不会无限递归
    const station = byId.get(stationId);
    let result = 0;
    for (const stationLevel of station?.levels ?? []) {
      if (stationLevel.level > level) continue;
      for (const req of stationLevel.requires.stations) {
        if (req.stationId !== stationId) result = Math.max(result, depth(req.stationId, req.level) + 1);
      }
    }
    memo.set(key, result);
    return result;
  };

  const depths = stations.map((station) => ({ station, depth: depth(station.id, 1) }));
  const tiers = [...new Set(depths.map((d) => d.depth))].sort((a, b) => a - b);
  return depths
    .map(({ station, depth: d }) => ({ station, tier: tiers.indexOf(d) + 1 }))
    .sort((a, b) => a.tier - b.tier || a.station.name.localeCompare(b.station.name, 'zh-CN'));
}

export interface ItemUse {
  stationId: string;
  stationName: string;
  level: number;
  need: number;
  have: number;
  fir: boolean;
}

export interface ItemSummary {
  itemId: string;
  need: number;
  have: number;
  missing: number;
  firMissing: number;
  uses: ItemUse[];
}

function summarizeLevels(progress: Progress, levels: { station: Station; level: StationLevel }[]): ItemSummary[] {
  const byItem = new Map<string, ItemSummary>();
  for (const { station, level } of levels) {
    for (const req of level.items) {
      const have = getCount(progress, station.id, level.level, req);
      const entry = byItem.get(req.itemId) ?? {
        itemId: req.itemId,
        need: 0,
        have: 0,
        missing: 0,
        firMissing: 0,
        uses: [],
      };
      entry.need += req.count;
      entry.have += have;
      entry.missing += req.count - have;
      if (req.fir) entry.firMissing += req.count - have;
      entry.uses.push({
        stationId: station.id,
        stationName: station.name,
        level: level.level,
        need: req.count,
        have,
        fir: req.fir,
      });
      byItem.set(req.itemId, entry);
    }
  }
  return [...byItem.values()].sort((a, b) => b.uses.length - a.uses.length || b.missing - a.missing);
}

/** 汇总所有未建等级的需求 */
export function summarizeItems(progress: Progress, stations: Station[]): ItemSummary[] {
  return summarizeLevels(
    progress,
    stations.flatMap((station) =>
      station.levels
        .filter((level) => !isBuilt(progress, station.id, level.level))
        .map((level) => ({ station, level })),
    ),
  );
}

/** 汇总追踪中设施的下一级需求；建好一级后自动换成再下一级 */
export function summarizeTracked(progress: Progress, stations: Station[]): ItemSummary[] {
  const levels = stations
    .filter((station) => progress.tracked.includes(station.id))
    .flatMap((station) => {
      const level = nextLevel(progress, station);
      return level ? [{ station, level }] : [];
    });
  return summarizeLevels(progress, levels);
}

/** 校验存档：丢弃未知设施、未知需求和无效数值，无法识别时返回 null */
export function parseSave(raw: unknown, stations: Station[]): Progress | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { version, edition, levels, counts, tracked, pausedLevels } = raw as Record<string, unknown>;
  if (version !== 1 || typeof levels !== 'object' || levels === null || typeof counts !== 'object' || counts === null) {
    return null;
  }
  const result = emptyProgress(isEditionId(edition) ? edition : DEFAULT_EDITION);
  // 旧存档没有这个字段，当作没有追踪
  if (Array.isArray(tracked)) {
    const known = new Set(stations.map((s) => s.id));
    result.tracked = [...new Set(tracked)].filter((id): id is string => typeof id === 'string' && known.has(id));
  }
  for (const station of stations) {
    if (pausedLevels && typeof pausedLevels === 'object') {
      const paused = (pausedLevels as Record<string, unknown>)[station.id];
      if (typeof paused === 'number') (result.pausedLevels ??= {})[station.id] = paused;
    }
    const level = (levels as Record<string, unknown>)[station.id];
    if (typeof level === 'number' && Number.isFinite(level)) {
      Object.assign(result.levels, setLevel(result, station, level).levels);
    }
    for (const stationLevel of station.levels) {
      for (const req of stationLevel.items) {
        const key = reqKey(station.id, stationLevel.level, req);
        const count = (counts as Record<string, unknown>)[key];
        if (typeof count === 'number' && Number.isFinite(count)) {
          result.counts[key] = clampCount(count, req.count);
        }
      }
    }
  }
  return upgradeReady(result, stations);
}
