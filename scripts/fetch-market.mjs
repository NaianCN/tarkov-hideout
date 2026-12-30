// 生成 public/data/market.json，作为页面首次打开时的价格。校验失败时不写文件。
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadMarket } from '../src/lib/build-market.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = join(ROOT, 'public/data/market.json');

let result;
try {
  result = await downloadMarket();
} catch (err) {
  console.error(`校验失败：${err.message}`);
  process.exit(1);
}
const { data, stats } = result;

await mkdir(dirname(OUT_JSON), { recursive: true });
const temp = `${OUT_JSON}.tmp`;
await writeFile(temp, `${JSON.stringify(data)}\n`);
await rename(temp, OUT_JSON);

console.log(
  `完成：${data.items.length} 个物品，${stats.withFlea} 个有跳蚤价，${stats.withSell} 个能卖给商人，${data.traders.length} 个商人，${data.categories.length} 个分类，${stats.missingZh} 处缺中文`,
);
