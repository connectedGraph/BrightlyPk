import WebSocket from 'ws';

async function testWS() {
  const ws = new WebSocket('ws://localhost:3001');

  ws.on('open', () => {
    console.log('Connected to WS server!');
    // Send auth as test user
    ws.send(JSON.stringify({ type: 'auth', userId: 'test_user_1', anonymous: false }));

    setTimeout(() => {
      console.log('Sending world chat message...');
      ws.send(JSON.stringify({
        type: 'world_chat',
        message: '大家好！今天一起刷题吧！兼职刷单 勿信！',
      }));
    }, 500);
  });

  ws.on('message', (data) => {
    console.log('Received from WS:', data.toString());
  });

  setTimeout(() => {
    console.log('Closing test client...');
    ws.close();
    process.exit(0);
  }, 2500);
}

testWS().catch(console.error);
