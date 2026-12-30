// 从 json.tarkov.dev 下载藏身处数据和图片，生成 src/data/hideout.json 和 public/img/。
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_MODE = 'regular';
const BASE = `https://json.tarkov.dev/${GAME_MODE}`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = join(ROOT, 'src/data/hideout.json');
const IMG_DIR = join(ROOT, 'public/img');
const CONCURRENCY = 8;

const problems = [];

async function fetchJson(name) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`下载 ${name} 失败：HTTP ${res.status}`);
  return res.json();
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0) throw new Error('文件为空');
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, bytes);
}

async function pool(tasks, size) {
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < tasks.length) await tasks[next++]();
    }),
  );
}

function translate(table, key, what) {
  const text = table[key];
  if (!text) problems.push(`缺少中文：${what}（${key}）`);
  return text ?? key;
}

const [hideout, hideoutZh, items, itemsZh, traders, tradersZh] = await Promise.all([
  fetchJson('hideout'),
  fetchJson('hideout_zh'),
  fetchJson('items'),
  fetchJson('items_zh'),
  fetchJson('traders'),
  fetchJson('traders_zh'),
]);
const rawItems = items.data.items;
const zh = { ...hideoutZh.data, ...itemsZh.data, ...tradersZh.data };

const usedItems = new Set();
const stations = Object.values(hideout.data).map((station) => ({
  id: station.id,
  slug: station.normalizedName,
  name: translate(zh, station.name, '设施名'),
  imageUrl: station.imageLink,
  levels: station.levels.map((level) => {
    // 同一等级内相同物品且 FiR 标记相同的需求合并数量
    const merged = new Map();
    for (const req of level.itemRequirements) {
      const fir = Boolean(req.attributes?.foundInRaid);
      const key = `${req.item}-${fir}`;
      const prev = merged.get(key);
      if (prev) prev.count += req.count;
      else merged.set(key, { itemId: req.item, count: req.count, fir });
      if (!rawItems[req.item]) problems.push(`需求指向不存在的物品：${req.item}`);
      usedItems.add(req.item);
    }
    return {
      level: level.level,
      constructionTime: level.constructionTime,
      items: [...merged.values()],
      requires: {
        stations: level.stationLevelRequirements.map((r) => ({ stationId: r.station, level: r.level })),
        traders: level.traderRequirements.map((r) => ({
          name: translate(zh, traders.data[r.trader]?.name, '商人名'),
          value: r.value,
          type: r.requirementType,
        })),
        skills: level.skillRequirements.map((r) => ({
          name: translate(zh, r.skill, '技能名'),
          level: r.level,
        })),
      },
    };
  }),
}));

const itemTable = {};
const imageTasks = [];
for (const id of usedItems) {
  const raw = rawItems[id];
  if (!raw) continue;
  if (!raw.iconLink) problems.push(`缺少图标：${id}`);
  itemTable[id] = {
    name: translate(zh, raw.name, '物品名'),
    shortName: translate(zh, raw.shortName, '物品简称'),
    wikiLink: raw.wikiLink ?? null,
  };
  imageTasks.push({ url: raw.iconLink, dest: join(IMG_DIR, 'items', `${id}.webp`) });
}
for (const station of stations) {
  imageTasks.push({ url: station.imageUrl, dest: join(IMG_DIR, 'stations', `${station.slug}.png`) });
  delete station.imageUrl;
}

await pool(
  imageTasks.map(({ url, dest }) => async () => {
    try {
      await download(url, dest);
      if ((await stat(dest)).size === 0) problems.push(`图片为空：${dest}`);
    } catch (err) {
      problems.push(`图片下载失败：${url}（${err.message}）`);
    }
  }),
  CONCURRENCY,
);

if (problems.length > 0) {
  console.error(`校验失败，共 ${problems.length} 个问题：\n${problems.join('\n')}`);
  process.exit(1);
}

await mkdir(dirname(OUT_JSON), { recursive: true });
await writeFile(
  OUT_JSON,
  `${JSON.stringify({ fetchedAt: new Date().toISOString().slice(0, 10), gameMode: GAME_MODE, stations, items: itemTable }, null, 1)}\n`,
);

const levels = stations.reduce((n, s) => n + s.levels.length, 0);
const reqs = stations.reduce((n, s) => n + s.levels.reduce((m, l) => m + l.items.length, 0), 0);
console.log(`完成：${stations.length} 个设施，${levels} 个等级，${reqs} 条需求，${usedItems.size} 种物品，${imageTasks.length} 张图片`);
