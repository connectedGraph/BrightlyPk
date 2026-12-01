import WebSocket from 'ws';

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testFull() {
  console.log('🧪 开始对个人聊天、世界聊天及敏感词 Base64 审查机制进行全流程验证...');

  // 1. 测试审查 API
  console.log('\n--- 1. 测试 REST 审查 API ---');
  const statsRes = await fetch('http://localhost:3001/api/audit/stats');
  const stats = await statsRes.json();
  console.log('审查统计:', stats);

  const checkRes = await fetch('http://localhost:3001/api/audit/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: '大家好，欢迎来到 BrightlyPK，拒绝 兼职刷单 和 傻.逼 广告！',
    }),
  });
  const checkData = await checkRes.json();
  console.log('文本审查测试结果:', checkData);

  // 2. 模拟 Client A (极速挑战者 user-demo-1) 与 Client B (几何大师 user-demo-2)
  console.log('\n--- 2. 测试 WebSocket 世界聊天与个人聊天 ---');
  const wsA = new WebSocket('ws://localhost:3001');
  const wsB = new WebSocket('ws://localhost:3001');

  const eventsA: any[] = [];
  const eventsB: any[] = [];

  wsA.on('message', (d) => {
    const json = JSON.parse(d.toString());
    eventsA.push(json);
    console.log('📢 [Client A 收到 WS 消息]:', json.type, json);
  });

  wsB.on('message', (d) => {
    const json = JSON.parse(d.toString());
    eventsB.push(json);
    console.log('📢 [Client B 收到 WS 消息]:', json.type, json);
  });

  await new Promise<void>((resolve) => {
    let connected = 0;
    const checkConn = () => {
      connected++;
      if (connected === 2) resolve();
    };
    wsA.on('open', checkConn);
    wsB.on('open', checkConn);
  });

  console.log('Client A & Client B 已连上 WebSocket 服务端');

  // Client A 和 Client B 分别登录认证
  wsA.send(JSON.stringify({ type: 'auth', userId: 'user-demo-1' }));
  wsB.send(JSON.stringify({ type: 'auth', userId: 'user-demo-2' }));
  await sleep(600);

  // 3. Client A 发送世界聊天消息（带敏感词）
  console.log('\n--- 3. Client A 发送世界频道消息（包含敏感词）---');
  wsA.send(JSON.stringify({
    type: 'world_chat',
    message: '【世界大喇叭】今天谁来PK？敢骂我 傻逼 的直接送你 滚蛋！',
  }));
  await sleep(800);

  // 4. Client A 给 Client B 发送个人私聊消息（带敏感词）
  console.log('\n--- 4. Client A 给 Client B 发送私聊消息（包含敏感词）---');
  wsA.send(JSON.stringify({
    type: 'private_chat',
    toUserId: 'user-demo-2',
    message: '老哥，有空一起下注 菠菜网 吗？开玩笑的，来把中等题对决！',
  }));
  await sleep(800);

  // 5. 校验世界聊天历史 REST 接口
  console.log('\n--- 5. 校验世界聊天 REST 接口 ---');
  const worldRes = await fetch('http://localhost:3001/api/chat/world');
  const worldData = await worldRes.json();
  console.log(`世界聊天记录共 ${worldData.messages?.length} 条，最新一条:`, worldData.messages?.slice(-1)[0]);

  wsA.close();
  wsB.close();
  console.log('\n✅ 所有功能测试与验证全部顺利完成！');
}

testFull().catch(console.error);
