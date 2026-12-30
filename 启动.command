#!/bin/bash
# 在访达里双击即可启动：需要时安装依赖，启动网站并打开浏览器。关闭这个终端窗口就会停止网站。
cd "$(dirname "$0")" || exit 1

PORT="${PORT:-5183}"
URL="http://localhost:$PORT/"

stop_with() {
  echo "$1"
  read -r -n 1 -p "按任意键关闭窗口…"
  exit 1
}

# 这个网站已经在运行时，直接打开，不重复启动
if curl -s --max-time 2 "$URL" | grep -q '塔科夫'; then
  echo "网站已经在运行：$URL"
  open "$URL"
  exit 0
fi

command -v npm >/dev/null || stop_with "没有找到 npm，请先安装 Node.js：https://nodejs.org"

if [ ! -d node_modules ]; then
  echo "第一次运行，正在安装依赖…"
  npm install || stop_with "依赖安装失败，请检查网络后重试。"
fi

echo "正在启动：$URL（关闭这个窗口就会停止）"
npm run dev -- --port "$PORT" --strictPort --open || stop_with "启动失败。端口 $PORT 可能被其他程序占用，请看上面的错误信息。"
