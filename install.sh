#!/usr/bin/env bash
set -euo pipefail

# BrightlyPK 幂等安装脚本
cd "$(dirname "$0")"

echo "==> [BrightlyPK] 正在检查 Node.js 环境..."
node -v || { echo "未检测到 Node.js，请先安装 Node.js 22.5+（需要内置 node:sqlite）"; exit 1; }

echo "==> [BrightlyPK] 安装项目依赖..."
npm install

echo "==> [BrightlyPK] 初始化 SQLite 数据库与种子题库..."
mkdir -p data
npx tsx -e '
import { getDatabaseAdapter } from "./src/db";
async function init() {
  const db = await getDatabaseAdapter();
  const count = await db.questions.count();
  console.log(`[Init] 数据库就绪，当前收录 ${count} 道试题。`);
}
init().catch(console.error);
'

echo "==> [BrightlyPK] 安装完成！"
echo "使用说明："
echo "  启动开发服务: npm run dev"
echo "  构建生产版本: npm run build && npm start"
