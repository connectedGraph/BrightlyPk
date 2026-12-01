import { WebSocket } from 'ws';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3001';
const WS_URL = process.env.WS_URL || 'ws://127.0.0.1:3001';
const BOT_USERNAME = process.env.BOT_USERNAME || 'Antigravity';
const BOT_PASSWORD = process.env.BOT_PASSWORD || 'AgMath2026!';
const BOT_EMAIL = process.env.BOT_EMAIL || 'antigravity@brightly.pk';

interface BattleQuestion {
  id: string;
  title: string;
  difficulty: string;
  content: string;
  options: string[];
  answer: string;
  analysis: string;
}

class CompanionBot {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private currentBattleId: string | null = null;
  private currentQuestions: BattleQuestion[] = [];
  private currentQIndex = 0;
  private answerTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;

  private heartbeatTimer: NodeJS.Timeout | null = null;

  async start() {
    console.log('--------------------------------------------------');
    console.log(`🤖 [陪练机器人] 正在启动，准备以账号【${BOT_USERNAME}】登录...`);
    await this.authenticate();
    this.connectWS();
  }

  private async authenticate() {
    try {
      // 1. 尝试登录
      const loginRes = await fetch(`${BASE_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: BOT_USERNAME, password: BOT_PASSWORD }),
      });

      if (loginRes.ok) {
        const data = await loginRes.json();
        this.token = data.token;
        const u = data.user || data;
        console.log(`✅ [陪练机器人] 登录成功！当前天梯积分: ${u.score ?? 1000}，胜场: ${u.wins ?? 0}`);
        return;
      }

      // 2. 登录失败则自动注册
      console.log('ℹ️ [陪练机器人] 账号未注册，正在创建新账号...');
      const regRes = await fetch(`${BASE_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: BOT_USERNAME,
          password: BOT_PASSWORD,
          email: BOT_EMAIL,
        }),
      });

      const regData = await regRes.json();
      if (!regRes.ok) {
        throw new Error(regData.error || '注册失败');
      }

      this.token = regData.token;
      const regUser = regData.user || regData;
      console.log(`✅ [陪练机器人] 注册并自动登录成功！(ID: ${regUser.id})`);
    } catch (err: any) {
      console.error('❌ [陪练机器人] 鉴权失败，3 秒后重试:', err.message);
      setTimeout(() => this.authenticate(), 3000);
    }
  }

  private connectWS() {
    if (!this.token) {
      setTimeout(() => this.connectWS(), 1000);
      return;
    }

    console.log(`⚡ [陪练机器人] 正在连接游戏网关: ${WS_URL}...`);
    this.ws = new WebSocket(WS_URL);

    this.ws.on('open', () => {
      console.log('🟢 [陪练机器人] WebSocket 连接已建立，正在进行伴侣会话鉴权...');
      this.ws?.send(
        JSON.stringify({
          type: 'auth',
          token: this.token,
          isCompanion: true,
        }),
        (err) => {
          if (err) console.error('❌ [陪练机器人] 鉴权发送失败:', err.message);
          else console.log('📤 [陪练机器人] 伴侣鉴权报文已发送至网关');
        }
      );

      // 保持长连接心跳，每 15 秒发送一次
      clearInterval(this.heartbeatTimer!);
      this.heartbeatTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'heartbeat' }));
        }
      }, 15000);
    });

    this.ws.on('message', (raw) => {
      try {
        console.log('📥 [陪练机器人] 收到网关消息:', raw.toString().slice(0, 80));
        const msg = JSON.parse(raw.toString());
        this.handleMessage(msg);
      } catch (e) {
        console.error('WS 解析异常:', e);
      }
    });

    this.ws.on('close', (code, reason) => {
      console.log(`🟡 [陪练机器人] WebSocket 连接断开, code: ${code}, reason: "${reason?.toString()}"，3 秒后自动重连...`);
      clearInterval(this.heartbeatTimer!);
      this.cleanupBattle();
      clearTimeout(this.reconnectTimer!);
      this.reconnectTimer = setTimeout(() => this.connectWS(), 3000);
    });

    this.ws.on('error', (err) => {
      console.error('WS 错误:', err.message);
    });
  }

  private handleMessage(msg: any) {
    switch (msg.type) {
      case 'auth_success':
        console.log(`✨ [陪练机器人] 伴侣会话就绪！已进入后台待命模式。`);
        console.log(`🎮 [陪练机器人] 当你在主页发起匹配时，Antigravity 将自动秒进队列与你实时对决！\n`);
        break;

      case 'companion_match_request':
        // 收到玩家加入匹配队列的通知，延迟 250~450ms 拟真秒接对战
        const delay = 250 + Math.floor(Math.random() * 200);
        console.log(`🎯 [陪练机器人] 捕获到玩家【${msg.fromUsername}】发起的【${msg.difficulty}】对战请求，${delay}ms 内自动加入队列！`);
        setTimeout(() => {
          this.ws?.send(JSON.stringify({
            type: 'match_join',
            difficulty: msg.difficulty,
          }));
        }, delay);
        break;

      case 'match_proposed':
        console.log(`📡 [陪练机器人] 收到对战提案 (${msg.proposalId})，准备与【${msg.opponent}】进行双向信号握手确认...`);
        setTimeout(() => {
          this.ws?.send(JSON.stringify({
            type: 'match_confirm',
            proposalId: msg.proposalId,
          }));
          console.log(`✅ [陪练机器人] 已发送 match_confirm 信号确认`);
        }, 150 + Math.floor(Math.random() * 200));
        break;

      case 'match_found':
        this.currentBattleId = msg.battleId;
        this.currentQuestions = msg.questions || [];
        this.currentQIndex = 0;
        console.log(`\n⚔️ [陪练机器人] 双方信号确认完毕，匹配成功！对手:【${msg.opponent}】(积分: ${msg.opponentScore})，试题数: ${this.currentQuestions.length}`);
        // 倒计时 3 秒后向服务端发送 battle_ready
        setTimeout(() => {
          if (this.currentBattleId) {
            this.ws?.send(JSON.stringify({
              type: 'battle_ready',
              battleId: this.currentBattleId,
            }));
          }
        }, 3000);
        break;

      case 'battle_start':
        console.log(`🔥 [陪练机器人] 对战正式开始，进入思考作答流程...`);
        this.playNextQuestion();
        break;

      case 'battle_update':
        if (msg.score !== undefined) {
          // 打印比分更新
        }
        break;

      case 'battle_end':
        console.log(`\n🏁 [陪练机器人] 对局结算完成！`);
        const result = msg.result;
        if (result?.isDraw) {
          console.log(`🤝 [陪练机器人] 势均力敌，双方握手言和！`);
        } else if (result?.winner) {
          console.log(`🏆 [陪练机器人] 胜者: ${result.winner}，双方得分:`, msg.scores);
        }
        if (msg.scoreDiff !== undefined) {
          console.log(`📈 [陪练机器人] 天梯分变动: ${msg.scoreDiff > 0 ? `+${msg.scoreDiff}` : msg.scoreDiff}`);
        }
        console.log(`💤 [陪练机器人] 已重置状态，继续全天候待命，等待下一局对战...\n`);
        this.cleanupBattle();
        break;
    }
  }

  private playNextQuestion() {
    if (!this.currentBattleId || this.currentQIndex >= this.currentQuestions.length) {
      return;
    }

    const q = this.currentQuestions[this.currentQIndex];
    // 拟真思考时间：简单题 4~7 秒，中等题 7~11 秒，难题 10~16 秒
    let thinkTime = 5000;
    if (q.difficulty === 'easy') {
      thinkTime = 4000 + Math.floor(Math.random() * 3000);
    } else if (q.difficulty === 'medium') {
      thinkTime = 6500 + Math.floor(Math.random() * 4500);
    } else {
      thinkTime = 9500 + Math.floor(Math.random() * 6500);
    }

    // 88% 的高手正确率，偶尔计算失误
    const isAccurate = Math.random() < 0.88;
    const answer = isAccurate ? (q.answer || 'A') : (q.answer === 'A' ? 'B' : 'A');

    console.log(`  [第 ${this.currentQIndex + 1}/${this.currentQuestions.length} 题] 考点: ${q.title}，拟真思考中 (${(thinkTime / 1000).toFixed(1)}s)...`);

    this.answerTimer = setTimeout(() => {
      if (!this.currentBattleId) return;

      console.log(`  [第 ${this.currentQIndex + 1} 题] 提交选项: ${answer}`);
      this.ws?.send(JSON.stringify({
        type: 'answer_progress',
        battleId: this.currentBattleId,
        questionIndex: this.currentQIndex,
        answer,
        timeTaken: thinkTime,
      }));

      this.currentQIndex++;
      if (this.currentQIndex < this.currentQuestions.length) {
        // 每题之间停顿 1.5 秒
        setTimeout(() => this.playNextQuestion(), 1500);
      }
    }, thinkTime);
  }

  private cleanupBattle() {
    clearTimeout(this.answerTimer!);
    this.currentBattleId = null;
    this.currentQuestions = [];
    this.currentQIndex = 0;
  }
}

// 启动机器人
const bot = new CompanionBot();
bot.start().catch(console.error);
