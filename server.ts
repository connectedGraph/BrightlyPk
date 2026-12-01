import './preload.cjs';
import { createServer } from 'node:http';
import next from 'next';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { BrightlyWSServer } from './src/lib/ws-server';
import { getDatabaseAdapter } from './src/db';

// 加载环境变量
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...vals] = trimmed.split('=');
      if (key && process.env[key.trim()] === undefined) {
        process.env[key.trim()] = vals.join('=').trim();
      }
    }
  }
}
loadEnv();

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT || '3001', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

function getLocalIp(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        if (iface.address.startsWith('192.168.') || iface.address.startsWith('10.') || iface.address.startsWith('172.')) {
          return iface.address;
        }
      }
    }
  }
  return '127.0.0.1';
}

async function bootstrap() {
  console.log('🚀 [BrightlyPK] 正在准备全栈服务与数据库...');
  await app.prepare();

  // 初始化数据库（包含建表与种子题库灌入）
  const db = await getDatabaseAdapter();
  const qCount = await db.questions.count();
  console.log(`📚 [BrightlyPK] 题库数据就绪，当前共 ${qCount} 道题目`);

  const server = createServer(async (req, res) => {
    try {
      if (req.headers.upgrade) {
        console.log('⚠️ [HTTP Server] 收到带 upgrade 头的 HTTP request 请求:', req.url);
      }
            // 所有其他页面与 API 均由统一的 Next.js React 处理
      await handle(req, res);
    } catch (err) {
      console.error('Error occurred handling', req.url, err);
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  });

  // 隔离保护：精准路由 upgrade 事件，游戏走 BrightlyWSServer，HMR 走 Next.js
  let gameWsUpgradeHandler: any = null;

  const origOn = server.on.bind(server);
  (server as any).on = function (event: string, listener: any) {
    if (event === 'upgrade') {
      return origOn('upgrade', (req: any, socket: any, head: any) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const isNextHmr = url.pathname.startsWith('/_next/');
        if (listener === gameWsUpgradeHandler) {
          if (!isNextHmr) listener(req, socket, head);
        } else {
          if (isNextHmr) listener(req, socket, head);
        }
      });
    }
    return origOn(event, listener);
  };

  // 绑定 WebSocket 游戏服
  const wsServer = new BrightlyWSServer(server);
  gameWsUpgradeHandler = (wsServer as any).upgradeHandler;

  server.listen(port, hostname, () => {
    const localIp = getLocalIp();
    console.log('\n==================================================');
    console.log('BrightlyPK 全栈服务已启动（统一 React 简约风架构）');
    console.log(`React 前端主站: http://localhost:${port}/`);
    console.log(`题库与 AI 管理: http://localhost:${port}/studio`);
    console.log(`局域网访问: http://${localIp}:${port}`);
    console.log(`WebSocket 端口: ws://localhost:${port}`);
    console.log(`LLM 接口: ${process.env.OPENAI_BASE_URL || '未配置（AI 录入功能需设置 OPENAI_BASE_URL）'}`);
    console.log('==================================================\n');
  });
}

bootstrap().catch((err) => {
  console.error('💥 启动失败:', err);
  process.exit(1);
});
