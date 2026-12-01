import { WebSocketServer, WebSocket } from 'ws';
import type { Server, IncomingMessage } from 'node:http';
import { v4 as uuidv4 } from 'uuid';
import { getDatabaseAdapter } from '@/db';
import { Question, Battle, QuestionDifficulty } from '@/db/schema';
import { getUserFromToken } from '@/lib/auth';
import { censorEngine } from './audit/censor';

let globalWSServer: BrightlyWSServer | null = null;
export function getGlobalWSServer(): BrightlyWSServer | null {
  return globalWSServer;
}

export type UserStatus = 'idle' | 'matching' | 'confirming' | 'in_room' | 'in_battle';

export interface RoomPlayer {
  userId: string;
  username: string;
  isGuest: boolean;
  score?: number | string;
  isReady: boolean;
  isHost: boolean;
}

export interface CustomRoom {
  code: string; // 6 位数字，如 "839201"
  hostId: string;
  difficulty: QuestionDifficulty;
  isPublic: boolean;
  status: 'waiting' | 'starting' | 'in_battle';
  players: RoomPlayer[];
  createdAt: number;
}

export interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  username: string;
  isGuest: boolean;
  score?: number;
  status: UserStatus;
  statusUpdatedAt: number;
  battleId?: string;
  proposalId?: string;
  roomCode?: string;
  isCompanion?: boolean;
  lastPing: number;
}

export interface MatchProposal {
  id: string;
  difficulty: QuestionDifficulty;
  playerIds: string[];
  confirmed: Set<string>;
  createdAt: number;
  expireAt: number;
  timeoutTimer: NodeJS.Timeout;
  isBotMatch: boolean;
  botId?: string;
  botName?: string;
}

// 做题时限机制规范：简单题 3min (180s)、中等题 5min (300s)、难题 10min (600s)
export const DIFFICULTY_TIME_LIMITS: Record<QuestionDifficulty, number> = {
  easy: 180 * 1000,    // 3 分钟
  medium: 300 * 1000,  // 5 分钟
  hard: 600 * 1000,    // 10 分钟
};

export const NETWORK_BUFFER_MS = 2500; // 网络发包/排队容错 2.5 秒
export const RECONNECT_GRACE_MS = 30000; // 掉线重连宽限窗口 30 秒

export function sanitizeQuestion(q: Question) {
  return {
    id: q.id,
    title: q.title,
    content: q.content,
    type: q.type,
    difficulty: q.difficulty,
    options: q.options,
    // 严禁包含 answer 与 analysis，防止前端 DevTools 偷看答案
  };
}

export interface PlayerQuestionState {
  questionIndex: number;
  startedAt: number;
  deadline: number;
  answered: boolean;
  timeoutTimer?: NodeJS.Timeout;
}

interface ActiveBattle {
  id: string;
  difficulty: QuestionDifficulty;
  playerIds: string[];
  questions: Question[];
  scores: Record<string, number>;
  progress: Record<string, number>;
  answers: Record<string, { questionIndex: number; questionId: string; answer: string; correct: boolean; timeTaken: number }[]>;
  startTime: number;
  // 高质量防作弊与服务端权威状态管理
  playerQuestionStates: Record<string, PlayerQuestionState>;
  disconnectTimers: Record<string, NodeJS.Timeout>;
  isFinishing: boolean;
  forfeitedUserId?: string;
  roomCode?: string;
}

export class BrightlyWSServer {
  private wss: WebSocketServer;
  private clients = new Map<string, ConnectedClient>(); // userId -> client
  private matchQueues: Record<QuestionDifficulty, string[]> = {
    easy: [],
    medium: [],
    hard: [],
  };
  private matchProposals = new Map<string, MatchProposal>(); // proposalId -> proposal
  private activeBattles = new Map<string, ActiveBattle>();
  private rooms = new Map<string, CustomRoom>(); // roomCode -> CustomRoom
  private userRooms = new Map<string, string>(); // userId -> roomCode
  private heartbeatInterval?: NodeJS.Timeout;

  public upgradeHandler = (req: any, socket: any, head: any) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname.startsWith('/_next/')) {
        return;
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  };

  constructor(server: Server) {
    globalWSServer = this;
    this.wss = new WebSocketServer({ noServer: true });
    this.setupListeners();
    this.setupHeartbeatCheck();

    server.on('upgrade', this.upgradeHandler);

    console.log('⚡ [BrightlyWSServer] WebSocket 账号状态机、3s信号确认与对战服务初始化完成');
  }

  private setupHeartbeatCheck() {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      for (const [userId, client] of this.clients.entries()) {
        // 超过 60 秒无心跳，视为假死连接并主动清理
        if (now - client.lastPing > 60000) {
          console.log(`⚠️ [WS Server] 客户端 ${client.username} (${userId}) 心跳超时(>60s)，释放连接`);
          try {
            client.ws.terminate();
          } catch {}
          this.handleDisconnect(userId);
        }
      }
    }, 30000);
  }

  private setClientStatus(client: ConnectedClient, nextStatus: UserStatus) {
    const prevStatus = client.status;
    client.status = nextStatus;
    client.statusUpdatedAt = Date.now();
    console.log(`🔄 [状态流转] 用户 ${client.username} (${client.userId}): ${prevStatus} -> ${nextStatus}`);
    try {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({
          type: 'user_status_sync',
          status: nextStatus,
          timestamp: client.statusUpdatedAt,
        }));
      }
    } catch (err) {
      console.error('[WS Sync Status Error]', err);
    }
  }

  private setupListeners() {
    this.wss.on('connection', (ws, req) => {
      let currentUserId: string | null = null;
      console.log('⚡ [WS Server] 收到客户端连接, URL:', req.url);

      ws.on('message', async (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (currentUserId) {
            const client = this.clients.get(currentUserId);
            if (client) client.lastPing = Date.now();
          }

          switch (msg.type) {
            case 'auth':
              currentUserId = await this.handleAuth(ws, msg, req);
              break;
            case 'match_join':
              if (currentUserId) await this.handleMatchJoin(currentUserId, msg.difficulty || 'medium');
              break;
            case 'match_confirm':
              if (currentUserId && msg.proposalId) {
                await this.handleMatchConfirm(currentUserId, msg.proposalId);
              }
              break;
            case 'match_cancel':
              if (currentUserId) this.handleMatchCancel(currentUserId);
              break;
            case 'battle_ready':
              if (currentUserId && msg.battleId) this.handleBattleReady(currentUserId, msg.battleId);
              break;
            case 'submit_answer':
            case 'answer_progress':
              if (currentUserId && msg.battleId) await this.handleAnswerProgress(currentUserId, msg);
              break;
            case 'battle_reconnect':
              if (currentUserId && msg.battleId) this.handleBattleReconnect(currentUserId, msg.battleId);
              break;
            case 'chat_message':
            case 'private_chat':
              if (currentUserId) await this.handleChatMessage(currentUserId, msg);
              break;
            case 'world_chat':
              if (currentUserId) await this.handleWorldChat(currentUserId, msg);
              break;
            case 'room_create':
              if (currentUserId) await this.handleRoomCreate(currentUserId, msg);
              break;
            case 'room_join':
              if (currentUserId) await this.handleRoomJoin(currentUserId, msg.roomCode);
              break;
            case 'room_leave':
              if (currentUserId) this.handleRoomLeave(currentUserId);
              break;
            case 'room_ready':
              if (currentUserId) this.handleRoomToggleReady(currentUserId);
              break;
            case 'room_start':
              if (currentUserId) await this.handleRoomStart(currentUserId);
              break;
            case 'room_add_bot':
              if (currentUserId) await this.handleRoomAddBot(currentUserId);
              break;
            case 'room_invite':
              if (currentUserId && msg.toUserId) await this.handleRoomInvite(currentUserId, msg.toUserId, msg.roomCode);
              break;
            case 'room_list':
              if (currentUserId) this.handleRoomList(currentUserId);
              break;
            case 'room_quick_join':
              if (currentUserId) await this.handleRoomQuickJoin(currentUserId, msg.difficulty);
              break;
            case 'heartbeat':
              if (currentUserId) {
                const client = this.clients.get(currentUserId);
                if (client) client.lastPing = Date.now();
              }
              ws.send(JSON.stringify({ type: 'heartbeat_ack' }));
              break;
          }
        } catch (err) {
          console.error('[WS Message Error]', err);
        }
      });

      ws.on('close', (code, reason) => {
        console.log('⚡ [WS Server] 连接断开, code:', code, 'reason:', reason?.toString());
        if (currentUserId) {
          this.handleDisconnect(currentUserId);
        }
      });
    });
  }

  /**
   * AUTH 会话升级核心处理：
   * 1. 登录用户携带有效 Token 或 Cookie，识别为正式会话（享有天梯积分与排位结算）；
   * 2. 未登录用户归入受控的匿名会话（只能进行匿名对战，不结算天梯排位积分）。
   */
  private async handleAuth(
    ws: WebSocket,
    msg: { token?: string; userId?: string; anonymous?: boolean; isCompanion?: boolean },
    req?: IncomingMessage
  ): Promise<string> {
    const db = await getDatabaseAdapter();
    let user = null;

    // 1. 尝试从显式 Token 解析
    if (msg.token) {
      user = await getUserFromToken(msg.token);
    }

    // 2. 尝试从 WebSocket 握手 Cookie 中提取 brightly_token
    if (!user && req?.headers?.cookie) {
      const cookies = Object.fromEntries(
        req.headers.cookie.split(';').map((c) => {
          const [k, ...v] = c.trim().split('=');
          return [k, v.join('=')];
        })
      );
      if (cookies['brightly_token']) {
        user = await getUserFromToken(cookies['brightly_token']);
      }
    }

    // 3. 兼容已知注册用户 ID（排除 guest_）
    if (!user && msg.userId && !msg.userId.startsWith('guest_')) {
      user = await db.users.findById(msg.userId);
    }

    // 若通过身份鉴权，确立注册用户正式会话
    if (user) {
      const client: ConnectedClient = {
        ws,
        userId: user.id,
        username: user.username,
        isGuest: false,
        score: user.score,
        status: 'idle',
        statusUpdatedAt: Date.now(),
        isCompanion: !!msg.isCompanion,
        lastPing: Date.now(),
      };
      this.clients.set(user.id, client);

      ws.send(JSON.stringify({
        type: 'auth_success',
        isGuest: false,
        isCompanion: !!msg.isCompanion,
        status: 'idle',
        user: {
          id: user.id,
          username: user.username,
          score: user.score,
        },
      }));
      return user.id;
    }

    // 4. 未登录用户 -> 建立安全匿名会话（Guest Session）
    // 只能进行匿名匹配，不参与天梯排位分变动
    const guestId = msg.userId && msg.userId.startsWith('guest_')
      ? msg.userId
      : `guest_${uuidv4().slice(0, 6)}`;
    const guestUsername = `匿名玩家_${guestId.slice(-4)}`;

    const guestClient: ConnectedClient = {
      ws,
      userId: guestId,
      username: guestUsername,
      isGuest: true,
      score: 1000,
      status: 'idle',
      statusUpdatedAt: Date.now(),
      lastPing: Date.now(),
    };
    this.clients.set(guestId, guestClient);

    ws.send(JSON.stringify({
      type: 'auth_success',
      isGuest: true,
      status: 'idle',
      user: {
        id: guestId,
        username: guestUsername,
        score: null,
      },
    }));

    return guestId;
  }

  private async handleMatchJoin(userId: string, difficulty: QuestionDifficulty) {
    const client = this.clients.get(userId);
    if (!client) return;

    // 状态防重入校验：如果在对战或确认中，不允许加入匹配
    if (client.status === 'in_battle' || client.status === 'confirming') {
      client.ws.send(JSON.stringify({
        type: 'match_status',
        message: '当前正处于对战或确认流程中，无法重复发起匹配',
      }));
      return;
    }

    this.handleMatchCancel(userId, false);
    this.setClientStatus(client, 'matching');

    const queue = this.matchQueues[difficulty];
    queue.push(userId);

    client.ws.send(JSON.stringify({
      type: 'match_status',
      message: client.isGuest
        ? `正在进行【匿名对战匹配 (${this.getDiffLabel(difficulty)})】，不计排位积分...`
        : `正在加入【天梯排位匹配 (${this.getDiffLabel(difficulty)})】...`,
    }));

    // 若有在线待命的伴侣机器人且当前不是伴侣在自排，立刻通知伴侣机器人快速接招
    if (!client.isCompanion) {
      for (const [cid, c] of this.clients.entries()) {
        if (cid !== userId && c.isCompanion && c.status === 'idle') {
          c.ws.send(JSON.stringify({
            type: 'companion_match_request',
            difficulty,
            fromUserId: userId,
            fromUsername: client.username,
          }));
        }
      }
    }

    // 队列中有 2 名有效在线玩家时生成撮合提案进行双向信号确认
    if (queue.length >= 2) {
      const p1 = queue.shift()!;
      const p2 = queue.shift()!;
      this.proposeMatch(p1, p2, difficulty);
      return;
    }

    // 超时 2.5 秒未匹配到同段位真人，自动生成陪练 Bot 撮合提案
    setTimeout(() => {
      const idx = queue.indexOf(userId);
      if (idx !== -1 && client.status === 'matching') {
        queue.splice(idx, 1);
        this.proposeMatchWithBot(userId, difficulty);
      }
    }, 2500);
  }

  private handleMatchCancel(userId: string, notify = true) {
    for (const diff of Object.keys(this.matchQueues) as QuestionDifficulty[]) {
      this.matchQueues[diff] = this.matchQueues[diff].filter((id) => id !== userId);
    }
    const client = this.clients.get(userId);
    if (client) {
      if (client.status === 'matching') {
        this.setClientStatus(client, 'idle');
      }
      if (notify) {
        client.ws.send(JSON.stringify({
          type: 'match_status',
          message: '已取消匹配',
        }));
      }
    }
  }

  /**
   * 生成真人对战的 3 秒信号确认提案
   */
  private proposeMatch(p1Id: string, p2Id: string, difficulty: QuestionDifficulty) {
    const c1 = this.clients.get(p1Id);
    const c2 = this.clients.get(p2Id);

    // 双重在线与状态校验
    if (!c1 || !c2 || c1.status !== 'matching' || c2.status !== 'matching') {
      if (c1 && c1.status === 'matching') this.matchQueues[difficulty].unshift(p1Id);
      if (c2 && c2.status === 'matching') this.matchQueues[difficulty].unshift(p2Id);
      return;
    }

    const proposalId = `prop_${uuidv4().slice(0, 8)}`;
    const timeoutMs = 3000; // 3 秒确认倒计时窗口

    const timer = setTimeout(() => {
      this.handleProposalTimeout(proposalId);
    }, timeoutMs);

    const proposal: MatchProposal = {
      id: proposalId,
      difficulty,
      playerIds: [p1Id, p2Id],
      confirmed: new Set<string>(),
      createdAt: Date.now(),
      expireAt: Date.now() + timeoutMs,
      timeoutTimer: timer,
      isBotMatch: false,
    };

    this.matchProposals.set(proposalId, proposal);

    // 转换玩家状态为 confirming
    c1.proposalId = proposalId;
    c2.proposalId = proposalId;
    this.setClientStatus(c1, 'confirming');
    this.setClientStatus(c2, 'confirming');

    // 下发 3 秒双向信号确认请求
    c1.ws.send(JSON.stringify({
      type: 'match_proposed',
      proposalId,
      timeoutMs,
      opponent: c2.username,
      opponentScore: c2.isGuest ? '--' : (c2.score || 1000),
      difficulty,
      isGuestMatch: c1.isGuest || c2.isGuest,
    }));

    c2.ws.send(JSON.stringify({
      type: 'match_proposed',
      proposalId,
      timeoutMs,
      opponent: c1.username,
      opponentScore: c1.isGuest ? '--' : (c1.score || 1000),
      difficulty,
      isGuestMatch: c1.isGuest || c2.isGuest,
    }));
  }

  /**
   * 生成人机对战的 3 秒信号确认提案
   */
  private proposeMatchWithBot(userId: string, difficulty: QuestionDifficulty) {
    const client = this.clients.get(userId);
    if (!client || client.status !== 'matching') return;

    const botId = `bot_${uuidv4().slice(0, 6)}`;
    const botNames = ['数学直觉大师', '函数极值挑战者', '几何推导专家', '代数精算师'];
    const botName = botNames[Math.floor(Math.random() * botNames.length)];

    const proposalId = `prop_${uuidv4().slice(0, 8)}`;
    const timeoutMs = 3000;

    const timer = setTimeout(() => {
      this.handleProposalTimeout(proposalId);
    }, timeoutMs);

    const proposal: MatchProposal = {
      id: proposalId,
      difficulty,
      playerIds: [userId, botId],
      confirmed: new Set<string>(),
      createdAt: Date.now(),
      expireAt: Date.now() + timeoutMs,
      timeoutTimer: timer,
      isBotMatch: true,
      botId,
      botName,
    };

    this.matchProposals.set(proposalId, proposal);

    client.proposalId = proposalId;
    this.setClientStatus(client, 'confirming');

    client.ws.send(JSON.stringify({
      type: 'match_proposed',
      proposalId,
      timeoutMs,
      opponent: `${botName} (AI)`,
      opponentScore: client.isGuest ? '--' : 1150,
      difficulty,
      isGuestMatch: client.isGuest,
    }));

    // AI 拟真网络信号确认：350ms 后模拟发出 ACK 确认
    setTimeout(() => {
      this.handleMatchConfirm(botId, proposalId);
    }, 350);
  }

  /**
   * 客户端发送信号确认 ACK
   */
  private async handleMatchConfirm(userId: string, proposalId: string) {
    const proposal = this.matchProposals.get(proposalId);
    if (!proposal) return;

    if (!proposal.playerIds.includes(userId)) return;

    proposal.confirmed.add(userId);

    const confirmedCount = proposal.confirmed.size;
    const totalCount = proposal.playerIds.length;

    // 广播确认进度
    for (const pid of proposal.playerIds) {
      const c = this.clients.get(pid);
      if (c && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(JSON.stringify({
          type: 'match_confirm_progress',
          proposalId,
          confirmedCount,
          totalCount,
        }));
      }
    }

    // 双方均已确认信号，正式进入对战！
    if (confirmedCount >= totalCount) {
      clearTimeout(proposal.timeoutTimer);
      this.matchProposals.delete(proposalId);

      for (const pid of proposal.playerIds) {
        const c = this.clients.get(pid);
        if (c) c.proposalId = undefined;
      }

      if (proposal.isBotMatch) {
        const humanId = proposal.playerIds.find((id) => !id.startsWith('bot_'))!;
        await this.createBattleWithBot(humanId, proposal.difficulty, proposal.botId!, proposal.botName!);
      } else {
        const [p1, p2] = proposal.playerIds;
        await this.createBattle(p1, p2, proposal.difficulty);
      }
    }
  }

  /**
   * 3 秒信号确认超时熔断处理：
   * 未确认或网络中断者退出匹配；已确认的守约方优先重新排队。
   */
  private handleProposalTimeout(proposalId: string) {
    const proposal = this.matchProposals.get(proposalId);
    if (!proposal) return;

    this.matchProposals.delete(proposalId);
    clearTimeout(proposal.timeoutTimer);

    for (const pid of proposal.playerIds) {
      if (pid.startsWith('bot_')) continue;
      const client = this.clients.get(pid);
      if (!client) continue;

      client.proposalId = undefined;

      if (proposal.confirmed.has(pid)) {
        // 守约已确认方：对手网络中断或超时，保护其体验，放回队列头部优先匹配
        this.setClientStatus(client, 'matching');
        this.matchQueues[proposal.difficulty].unshift(pid);
        client.ws.send(JSON.stringify({
          type: 'match_proposal_failed',
          message: '对方网络信号中断或未在 3 秒内确认，已为您恢复优先排队...',
          retryQueue: true,
        }));
      } else {
        // 超时/网络假死未确认方：判定网络中断或放弃，重置为空闲并踢出队列
        this.setClientStatus(client, 'idle');
        client.ws.send(JSON.stringify({
          type: 'match_timeout',
          message: '信号确认超时（超过 3 秒未响应），已退出匹配。',
        }));
      }
    }
  }

  private async createBattle(
    p1Id: string,
    p2Id: string,
    difficulty: QuestionDifficulty,
    roomCode?: string
  ) {
    const db = await getDatabaseAdapter();
    const questions = await db.questions.getRandom(difficulty, 5);

    const c1 = this.clients.get(p1Id);
    const c2 = this.clients.get(p2Id);

    const isBot = p2Id.startsWith('bot_');
    let u2Name = c2?.username;
    let u2Score: number | string = c2?.isGuest ? '--' : (c2?.score || 1000);
    if (isBot) {
      if (roomCode) {
        const room = this.rooms.get(roomCode);
        const botP = room?.players.find((p) => p.userId === p2Id);
        u2Name = botP ? botP.username : 'AI 陪练小助手';
      } else {
        u2Name = 'AI 陪练小助手';
      }
      u2Score = 1150;
    } else if (!u2Name) {
      u2Name = '玩家2';
    }

    const u1Name = c1?.username || '玩家1';
    const u1Score: number | string = c1?.isGuest ? '--' : (c1?.score || 1000);

    const battleId = `battle_${uuidv4().slice(0, 8)}`;
    await db.battles.create({
      id: battleId,
      difficulty,
      state: 'playing',
      players: [
        { userId: p1Id, username: u1Name, score: 0, answers: [] },
        { userId: p2Id, username: u2Name, score: 0, answers: [] },
      ],
      questions,
      startTime: Date.now(),
      endTime: null,
      result: null,
    });

    const active: ActiveBattle = {
      id: battleId,
      difficulty,
      playerIds: [p1Id, p2Id],
      questions,
      scores: { [p1Id]: 0, [p2Id]: 0 },
      progress: { [p1Id]: 0, [p2Id]: 0 },
      answers: { [p1Id]: [], [p2Id]: [] },
      startTime: Date.now(),
      playerQuestionStates: {},
      disconnectTimers: {},
      isFinishing: false,
      roomCode,
    };
    this.activeBattles.set(battleId, active);

    const timeLimitMs = DIFFICULTY_TIME_LIMITS[difficulty];
    const sanitizedQuestions = questions.map(sanitizeQuestion);

    if (c1) {
      c1.battleId = battleId;
      this.setClientStatus(c1, 'in_battle');
      c1.ws.send(JSON.stringify({
        type: 'match_found',
        battleId,
        opponent: u2Name,
        opponentScore: u2Score,
        questions: sanitizedQuestions,
        timeLimitMs,
        isGuestMatch: c1.isGuest || (c2 ? c2.isGuest : false),
        roomCode,
      }));
    }
    if (c2) {
      c2.battleId = battleId;
      this.setClientStatus(c2, 'in_battle');
      c2.ws.send(JSON.stringify({
        type: 'match_found',
        battleId,
        opponent: u1Name,
        opponentScore: u1Score,
        questions: sanitizedQuestions,
        timeLimitMs,
        isGuestMatch: c1?.isGuest || c2.isGuest,
        roomCode,
      }));
    }

    if (isBot) {
      this.simulateBotPlay(battleId, p2Id, questions);
    }
  }

  private async createBattleWithBot(
    userId: string,
    difficulty: QuestionDifficulty,
    botId: string,
    botName: string
  ) {
    const db = await getDatabaseAdapter();
    const questions = await db.questions.getRandom(difficulty, 5);
    const c1 = this.clients.get(userId);

    const battleId = `battle_${uuidv4().slice(0, 8)}`;
    await db.battles.create({
      id: battleId,
      difficulty,
      state: 'playing',
      players: [
        { userId, username: c1?.username || '玩家', score: 0, answers: [] },
        { userId: botId, username: botName, score: 0, answers: [] },
      ],
      questions,
      startTime: Date.now(),
      endTime: null,
      result: null,
    });

    const active: ActiveBattle = {
      id: battleId,
      difficulty,
      playerIds: [userId, botId],
      questions,
      scores: { [userId]: 0, [botId]: 0 },
      progress: { [userId]: 0, [botId]: 0 },
      answers: { [userId]: [], [botId]: [] },
      startTime: Date.now(),
      playerQuestionStates: {},
      disconnectTimers: {},
      isFinishing: false,
    };
    this.activeBattles.set(battleId, active);

    const timeLimitMs = DIFFICULTY_TIME_LIMITS[difficulty];
    const sanitizedQuestions = questions.map(sanitizeQuestion);

    if (c1) {
      c1.battleId = battleId;
      this.setClientStatus(c1, 'in_battle');
      c1.ws.send(JSON.stringify({
        type: 'match_found',
        battleId,
        opponent: `${botName} (AI)`,
        opponentScore: c1.isGuest ? '--' : 1150,
        questions: sanitizedQuestions,
        timeLimitMs,
        isGuestMatch: c1.isGuest,
      }));
    }

    this.simulateBotPlay(battleId, botId, questions);
  }

  private simulateBotPlay(battleId: string, botId: string, questions: Question[]) {
    let qIdx = 0;
    const playNext = () => {
      const active = this.activeBattles.get(battleId);
      if (!active || active.isFinishing || (active.progress[botId] || 0) >= questions.length) return;

      const q = questions[qIdx];
      // 拟真高中数学作答耗时（简单 25~50s，中等 45~90s，困难 90~180s）
      let minDelay = 25000;
      let maxDelay = 50000;
      if (active.difficulty === 'medium') {
        minDelay = 45000;
        maxDelay = 90000;
      } else if (active.difficulty === 'hard') {
        minDelay = 90000;
        maxDelay = 180000;
      }

      const answerDelay = minDelay + Math.random() * (maxDelay - minDelay);

      setTimeout(async () => {
        const curActive = this.activeBattles.get(battleId);
        if (!curActive || curActive.isFinishing) return;

        const isCorrect = Math.random() < 0.78;
        const answer = isCorrect ? q.answer : (q.options?.length ? 'B' : '1');
        await this.handleAnswerProgress(botId, {
          battleId,
          questionIndex: qIdx,
          answer,
        });

        qIdx++;
        if (qIdx < questions.length) {
          playNext();
        }
      }, answerDelay);
    };

    setTimeout(playNext, 4000);
  }

  private handleBattleReady(userId: string, battleId: string) {
    const battle = this.activeBattles.get(battleId);
    if (!battle || battle.isFinishing) return;

    const c = this.clients.get(userId);
    if (c) {
      c.ws.send(JSON.stringify({
        type: 'battle_start',
        battleId,
        timeLimitMs: DIFFICULTY_TIME_LIMITS[battle.difficulty],
      }));
      // 服务端权威开启该玩家的第 1 道题
      this.startPlayerQuestion(battle, userId, 0);
    }
  }

  /**
   * 服务端权威下发单题并启动服务端单题倒计时定时器
   */
  private startPlayerQuestion(battle: ActiveBattle, userId: string, questionIndex: number) {
    if (battle.isFinishing) return;
    if (questionIndex >= battle.questions.length) return;

    const prevState = battle.playerQuestionStates[userId];
    if (prevState?.timeoutTimer) {
      clearTimeout(prevState.timeoutTimer);
    }

    const durationMs = DIFFICULTY_TIME_LIMITS[battle.difficulty];
    const now = Date.now();
    const deadline = now + durationMs;

    // 服务端权威自驱定时器：超时即自动判 0 分，杜绝客户端挂起或断线死等
    const timer = setTimeout(() => {
      this.handleServerQuestionTimeout(battle.id, userId, questionIndex);
    }, durationMs + NETWORK_BUFFER_MS);

    battle.playerQuestionStates[userId] = {
      questionIndex,
      startedAt: now,
      deadline,
      answered: false,
      timeoutTimer: timer,
    };

    const client = this.clients.get(userId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({
        type: 'question_start',
        battleId: battle.id,
        questionIndex,
        startedAt: now,
        deadline,
        timeLimitMs: durationMs,
      }));
    }
  }

  /**
   * 服务端超时自主触发（当用户未在规定时限内提交时）
   */
  private async handleServerQuestionTimeout(battleId: string, userId: string, questionIndex: number) {
    const battle = this.activeBattles.get(battleId);
    if (!battle || battle.isFinishing) return;

    const state = battle.playerQuestionStates[userId];
    if (!state || state.questionIndex !== questionIndex || state.answered) return;

    state.answered = true;
    if (state.timeoutTimer) clearTimeout(state.timeoutTimer);

    const q = battle.questions[questionIndex];
    if (!q) return;

    const durationMs = DIFFICULTY_TIME_LIMITS[battle.difficulty];
    battle.answers[userId].push({
      questionIndex,
      questionId: q.id,
      answer: 'TIMEOUT',
      correct: false,
      timeTaken: durationMs,
    });
    battle.progress[userId] = questionIndex + 1;

    console.log(`⏱️ [服务端权威时钟] 玩家 ${userId} 第 ${questionIndex + 1} 题已超时（达到时限 ${durationMs / 1000}s），权威判 0 分`);

    const client = this.clients.get(userId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({
        type: 'answer_result',
        battleId,
        questionIndex,
        status: 'timeout',
        message: '做题已超时，本题作答无效',
        isCorrect: false,
        scoreAwarded: 0,
        timeTaken: durationMs,
        bonus: 0,
        correctAnswer: q.answer,
        analysis: q.analysis,
        totalScore: battle.scores[userId] || 0,
      }));
    }

    // 广播对手进度
    for (const pid of battle.playerIds) {
      if (pid !== userId) {
        const opp = this.clients.get(pid);
        if (opp && opp.ws.readyState === WebSocket.OPEN) {
          opp.ws.send(JSON.stringify({
            type: 'battle_update',
            playerId: userId,
            questionIndex,
            score: battle.scores[userId] || 0,
            isCorrect: false,
            isTimeout: true,
          }));
        }
      }
    }

    if (questionIndex + 1 < battle.questions.length) {
      this.startPlayerQuestion(battle, userId, questionIndex + 1);
    } else {
      this.checkBattleEnd(battle);
    }
  }

  /**
   * 服务端权威作答校验：
   * 1. 乱序/跨题提交拦截
   * 2. 幂等性与防重放拦截（防止快速多次发包刷分）
   * 3. 过期发包（Expired Late Packet）拦截：完全依据服务器时钟，超时发包一律作废
   * 4. 科学防脚本算分：耗时由服务端真实计算，耗时<1.5s不给速度分；速度分根据 3/5/10min 线性衰减
   * 5. 提交后才揭晓真实答案与解析，杜绝提前偷题作弊
   */
  private async handleAnswerProgress(
    userId: string,
    data: { battleId: string; questionIndex: number; answer: string; timeTaken?: number }
  ) {
    const battle = this.activeBattles.get(data.battleId);
    if (!battle || battle.isFinishing) return;

    const state = battle.playerQuestionStates[userId];
    const q = battle.questions[data.questionIndex];
    if (!q) return;

    const client = this.clients.get(userId);

    // 1. 序号乱序校验
    if (!state || state.questionIndex !== data.questionIndex) {
      console.warn(`⚠️ [防作弊] 玩家 ${userId} 题目索引不匹配: 当前第 ${state?.questionIndex} 题，上报第 ${data.questionIndex} 题`);
      if (client && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({
          type: 'answer_result',
          battleId: data.battleId,
          questionIndex: data.questionIndex,
          status: 'invalid_index',
          message: '题目序号异常，发包已作废',
        }));
      }
      return;
    }

    // 2. 幂等防重放校验
    if (state.answered) {
      console.warn(`⚠️ [防作弊] 玩家 ${userId} 重复提交题目 ${data.questionIndex}，已拦截`);
      return;
    }

    // 3. 过期发包（Late / Expired Packet）拦截
    const serverNow = Date.now();
    if (serverNow > state.deadline + NETWORK_BUFFER_MS) {
      console.warn(`⚠️ [防作弊] 玩家 ${userId} 题目 ${data.questionIndex} 提交严重超时（过期发包），已拒绝`);
      state.answered = true;
      if (state.timeoutTimer) clearTimeout(state.timeoutTimer);

      const durationMs = DIFFICULTY_TIME_LIMITS[battle.difficulty];
      battle.answers[userId].push({
        questionIndex: data.questionIndex,
        questionId: q.id,
        answer: data.answer || 'TIMEOUT',
        correct: false,
        timeTaken: durationMs,
      });
      battle.progress[userId] = data.questionIndex + 1;

      if (client && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({
          type: 'answer_result',
          battleId: data.battleId,
          questionIndex: data.questionIndex,
          status: 'expired',
          message: '提交超时，发包作废，本题不得分',
          isCorrect: false,
          scoreAwarded: 0,
          bonus: 0,
          correctAnswer: q.answer,
          analysis: q.analysis,
          totalScore: battle.scores[userId] || 0,
        }));
      }

      if (data.questionIndex + 1 < battle.questions.length) {
        this.startPlayerQuestion(battle, userId, data.questionIndex + 1);
      } else {
        this.checkBattleEnd(battle);
      }
      return;
    }

    // 4. 合法提交：由服务端绝对时间戳权威计算耗时
    state.answered = true;
    if (state.timeoutTimer) clearTimeout(state.timeoutTimer);

    const serverTimeTaken = Math.max(0, serverNow - state.startedAt);
    const timeLimit = DIFFICULTY_TIME_LIMITS[battle.difficulty];

    const isCorrect = (data.answer || '').trim().toUpperCase() === (q.answer || '').trim().toUpperCase();

    // 5. 高质量竞技算分公式升级（基准分 + 速度平滑衰减，防脚本秒答）
    const baseScore = battle.difficulty === 'hard' ? 200 : battle.difficulty === 'medium' ? 150 : 100;
    let bonus = 0;
    if (isCorrect) {
      // 若解题耗时低于 1.5 秒，视为脚本挂机/秒选，不给速度加分
      if (serverTimeTaken >= 1500) {
        const remainingRatio = Math.max(0, (timeLimit - serverTimeTaken) / timeLimit);
        bonus = Math.floor(50 * remainingRatio);
      }
    }

    const scoreAwarded = isCorrect ? (baseScore + bonus) : 0;
    battle.scores[userId] = (battle.scores[userId] || 0) + scoreAwarded;
    battle.progress[userId] = data.questionIndex + 1;
    battle.answers[userId].push({
      questionIndex: data.questionIndex,
      questionId: q.id,
      answer: data.answer,
      correct: isCorrect,
      timeTaken: serverTimeTaken,
    });

    // 6. 权威返回当前题的结算与解析（此时才向前端揭晓答案，杜绝提前抓包作弊）
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({
        type: 'answer_result',
        battleId: data.battleId,
        questionIndex: data.questionIndex,
        status: 'ok',
        isCorrect,
        scoreAwarded,
        bonus,
        timeTaken: serverTimeTaken,
        correctAnswer: q.answer,
        analysis: q.analysis,
        totalScore: battle.scores[userId],
      }));
    }

    // 7. 广播对手状态更新（仅同步比分，不暴露答案）
    for (const pid of battle.playerIds) {
      if (pid !== userId) {
        const opp = this.clients.get(pid);
        if (opp && opp.ws.readyState === WebSocket.OPEN) {
          opp.ws.send(JSON.stringify({
            type: 'battle_update',
            playerId: userId,
            questionIndex: data.questionIndex,
            score: battle.scores[userId],
            isCorrect,
          }));
        }
      }
    }

    // 8. 推进下一题或结算
    if (data.questionIndex + 1 < battle.questions.length) {
      this.startPlayerQuestion(battle, userId, data.questionIndex + 1);
    } else {
      this.checkBattleEnd(battle);
    }
  }

  private checkBattleEnd(battle: ActiveBattle) {
    const totalQ = battle.questions.length;
    const allFinished = battle.playerIds.every((pid) => (battle.progress[pid] || 0) >= totalQ);
    if (allFinished && !battle.isFinishing) {
      this.finishBattle(battle);
    }
  }

  /**
   * 断线重连恢复逻辑
   */
  private handleBattleReconnect(userId: string, battleId: string) {
    const battle = this.activeBattles.get(battleId);
    const client = this.clients.get(userId);
    if (!battle || !client || battle.isFinishing) return;

    if (battle.disconnectTimers[userId]) {
      clearTimeout(battle.disconnectTimers[userId]);
      delete battle.disconnectTimers[userId];
    }

    client.battleId = battleId;
    this.setClientStatus(client, 'in_battle');

    // 广播对手：对方已恢复连接
    for (const pid of battle.playerIds) {
      if (pid !== userId) {
        const opp = this.clients.get(pid);
        if (opp && opp.ws.readyState === WebSocket.OPEN) {
          opp.ws.send(JSON.stringify({
            type: 'opponent_reconnected',
            userId,
            message: '对手已重新连接！',
          }));
        }
      }
    }

    const state = battle.playerQuestionStates[userId];
    const qIdx = state ? state.questionIndex : 0;
    const now = Date.now();
    const remainingMs = state ? Math.max(0, state.deadline - now) : DIFFICULTY_TIME_LIMITS[battle.difficulty];

    client.ws.send(JSON.stringify({
      type: 'battle_reconnected',
      battleId,
      difficulty: battle.difficulty,
      questions: battle.questions.map(sanitizeQuestion),
      currentQIndex: qIdx,
      remainingMs,
      deadline: state?.deadline || (now + remainingMs),
      scores: battle.scores,
      progress: battle.progress,
    }));
  }

  /**
   * 掉线超过 30s 弃权判负
   */
  private async handleBattleForfeit(battleId: string, forfeitedUserId: string) {
    const battle = this.activeBattles.get(battleId);
    if (!battle || battle.isFinishing) return;

    console.log(`🚩 [弃权判负] 玩家 ${forfeitedUserId} 超过 30 秒未重连，判定弃权，对手直接获胜！`);
    battle.forfeitedUserId = forfeitedUserId;
    await this.finishBattle(battle);
  }

  /**
   * 结算对局：防重复结算并发原子锁、支持弃权判定与天梯积分安全流转
   */
  private async finishBattle(battle: ActiveBattle) {
    if (battle.isFinishing) return;
    battle.isFinishing = true;

    // 清理所有定时器
    for (const pid of battle.playerIds) {
      const s = battle.playerQuestionStates[pid];
      if (s?.timeoutTimer) clearTimeout(s.timeoutTimer);
      if (battle.disconnectTimers[pid]) clearTimeout(battle.disconnectTimers[pid]);
    }

    this.activeBattles.delete(battle.id);
    const db = await getDatabaseAdapter();

    const [p1, p2] = battle.playerIds;
    const s1 = battle.scores[p1] || 0;
    const s2 = battle.scores[p2] || 0;

    let winner: string | null = null;
    let loser: string | null = null;
    let isDraw = false;

    if (battle.forfeitedUserId) {
      // 存在断线弃权方：断线者判负，守约者直接判胜
      loser = battle.forfeitedUserId;
      winner = battle.playerIds.find((id) => id !== battle.forfeitedUserId) || null;
    } else {
      if (s1 > s2) {
        winner = p1;
        loser = p2;
      } else if (s2 > s1) {
        winner = p2;
        loser = p1;
      } else {
        isDraw = true;
      }
    }

    // 仅针对真实登录用户（非 guest、非 bot）结算天梯积分
    for (const pid of [p1, p2]) {
      const client = this.clients.get(pid);
      if (client && !client.isGuest && !pid.startsWith('bot_')) {
        const u = await db.users.findById(pid);
        if (u) {
          const isWin = winner === pid;
          const delta = isWin ? 25 : isDraw ? 0 : -15;
          const nextScore = Math.max(0, u.score + delta);
          await db.users.update(pid, {
            score: nextScore,
            wins: isWin ? u.wins + 1 : u.wins,
            losses: !isWin && !isDraw ? u.losses + 1 : u.losses,
          });
        }
      }
    }

    // 保存对战记录
    await db.battles.update(battle.id, {
      state: 'finished',
      endTime: Date.now(),
      result: {
        winner,
        loser,
        isDraw,
        scores: battle.scores,
      },
    }).catch(console.error);

    // 广播对战结束给各个客户端，并重置账号状态为 idle 或 in_room
    for (const pid of battle.playerIds) {
      const c = this.clients.get(pid);
      if (c) {
        c.battleId = undefined;
        if (battle.roomCode && this.rooms.has(battle.roomCode)) {
          this.setClientStatus(c, 'in_room');
        } else {
          this.setClientStatus(c, 'idle');
        }
        const isWin = winner === pid;
        c.ws.send(JSON.stringify({
          type: 'battle_end',
          result: {
            winner,
            loser,
            isDraw,
            forfeited: battle.forfeitedUserId === pid,
          },
          scores: battle.scores,
          isGuest: c.isGuest,
          scoreDiff: c.isGuest ? 0 : (isWin ? 25 : isDraw ? 0 : -15),
          roomCode: battle.roomCode,
        }));
      }
    }

    if (battle.roomCode) {
      const room = this.rooms.get(battle.roomCode);
      if (room) {
        room.status = 'waiting';
        for (const p of room.players) {
          if (!p.isHost) {
            p.isReady = false;
          }
        }
        this.broadcastRoomUpdate(room);
        this.broadcastPublicRooms();
      }
    }
  }

  public broadcastWorldMessage(payload: {
    id: string;
    fromUserId: string;
    fromUsername: string;
    message: string;
    timestamp: string;
    censored?: boolean;
  }) {
    const raw = JSON.stringify({
      type: 'world_chat',
      ...payload,
    });
    for (const [, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(raw);
        } catch {}
      }
    }
  }

  public sendPrivateMessageTo(
    fromUserId: string,
    fromUsername: string,
    toUserId: string,
    message: string,
    msgId: string,
    timestamp: string,
    censored: boolean = false
  ) {
    const target = this.clients.get(toUserId);
    if (target && target.ws.readyState === WebSocket.OPEN) {
      try {
        target.ws.send(JSON.stringify({
          type: 'private_chat',
          id: msgId,
          fromUserId,
          fromUsername,
          toUserId,
          message,
          timestamp,
          censored,
        }));
      } catch {}
    }

    const sender = this.clients.get(fromUserId);
    if (sender && sender.ws.readyState === WebSocket.OPEN) {
      try {
        sender.ws.send(JSON.stringify({
          type: 'private_chat_ack',
          id: msgId,
          fromUserId,
          fromUsername,
          toUserId,
          message,
          timestamp,
          censored,
        }));
      } catch {}
    }
  }

  private async handleChatMessage(userId: string, msg: { toUserId: string; message: string }) {
    const client = this.clients.get(userId);
    if (!client || client.isGuest) {
      client?.ws.send(JSON.stringify({
        type: 'error',
        message: '请登录后再发送私聊消息',
      }));
      return;
    }

    if (!msg.message || !msg.message.trim()) return;

    // 运行 Base64 敏感词库与 DFA 审查脱敏机制
    const auditResult = censorEngine.check(msg.message.trim());
    const sanitizedText = auditResult.filteredText;

    const db = await getDatabaseAdapter();
    const chatMsg = await db.chat.saveMessage(userId, msg.toUserId, sanitizedText);

    this.sendPrivateMessageTo(
      userId,
      client.username,
      msg.toUserId,
      sanitizedText,
      chatMsg.id,
      chatMsg.timestamp,
      !auditResult.passed
    );
  }

  private async handleWorldChat(userId: string, msg: { message: string }) {
    const client = this.clients.get(userId);
    if (!client || client.isGuest) {
      client?.ws.send(JSON.stringify({
        type: 'error',
        message: '请登录后参与世界频道畅聊',
      }));
      return;
    }

    if (!msg.message || !msg.message.trim()) return;

    // 运行 Base64 敏感词库与 DFA 审查脱敏机制
    const auditResult = censorEngine.check(msg.message.trim());
    const sanitizedText = auditResult.filteredText;

    const db = await getDatabaseAdapter();
    const wmsg = await db.chat.saveWorldMessage(userId, client.username, sanitizedText);

    this.broadcastWorldMessage({
      id: wmsg.id,
      fromUserId: userId,
      fromUsername: client.username,
      message: sanitizedText,
      timestamp: wmsg.timestamp,
      censored: !auditResult.passed,
    });
  }

  /**
   * 网络中断快速熔断与断开连接处理：
   * 1. confirming 确认阶段断网，立即熔断提案并通知对手优先恢复排队；
   * 2. matching 排队中断开，移出队列；
   * 3. in_battle 对战中断开：启动 30 秒重连保护期，通知对手等待，30 秒未连回才判定弃权！
   */
  private handleDisconnect(userId: string) {
    const client = this.clients.get(userId);
    if (!client) return;

    // 1. confirming 确认阶段熔断
    if (client.proposalId) {
      const proposal = this.matchProposals.get(client.proposalId);
      if (proposal) {
        clearTimeout(proposal.timeoutTimer);
        this.matchProposals.delete(client.proposalId);

        for (const pid of proposal.playerIds) {
          if (pid !== userId && !pid.startsWith('bot_')) {
            const oppClient = this.clients.get(pid);
            if (oppClient) {
              oppClient.proposalId = undefined;
              this.setClientStatus(oppClient, 'matching');
              this.matchQueues[proposal.difficulty].unshift(pid);
              oppClient.ws.send(JSON.stringify({
                type: 'match_proposal_failed',
                message: '对手网络中断断开连接，已自动为您重新优先匹配！',
                retryQueue: true,
              }));
            }
          }
        }
      }
    }

    // 2. 移出匹配队列
    this.handleMatchCancel(userId, false);

    // 3. 房间中离开（若处于 waiting 状态）
    if (client.roomCode && (!client.battleId || client.status !== 'in_battle')) {
      this.handleRoomLeave(userId, false);
    }

    // 4. 对战中断开：启动 30 秒重连宽限窗口，而不是立刻误判！
    if (client.battleId) {
      const battle = this.activeBattles.get(client.battleId);
      if (battle && !battle.isFinishing) {
        console.log(`⚠️ [WS Server] 对战中玩家 ${client.username} (${userId}) 掉线，启动 30s 重连宽限期...`);

        for (const pid of battle.playerIds) {
          if (pid !== userId && !pid.startsWith('bot_')) {
            const opp = this.clients.get(pid);
            if (opp && opp.ws.readyState === WebSocket.OPEN) {
              opp.ws.send(JSON.stringify({
                type: 'opponent_disconnected',
                disconnectedUserId: userId,
                reconnectGraceMs: RECONNECT_GRACE_MS,
                message: '对手网络连接断开，正在等待其重连（30 秒）...',
              }));
            }
          }
        }

        battle.disconnectTimers[userId] = setTimeout(() => {
          this.handleBattleForfeit(battle.id, userId);
        }, RECONNECT_GRACE_MS);
      }
    }

    this.clients.delete(userId);
  }

  public isUserOnline(userId: string): boolean {
    const client = this.clients.get(userId);
    return !!client && client.ws.readyState === WebSocket.OPEN;
  }

  private generateRoomCode(): string {
    let code = '';
    let attempts = 0;
    do {
      code = Math.floor(100000 + Math.random() * 900000).toString();
      attempts++;
      if (attempts > 1000) break;
    } while (this.rooms.has(code));
    return code;
  }

  private sanitizeRoom(room: CustomRoom) {
    return {
      code: room.code,
      hostId: room.hostId,
      difficulty: room.difficulty,
      difficultyLabel: this.getDiffLabel(room.difficulty),
      isPublic: room.isPublic,
      status: room.status,
      players: room.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        isGuest: p.isGuest,
        score: p.score,
        isReady: p.isReady,
        isHost: p.isHost,
      })),
      createdAt: room.createdAt,
    };
  }

  private broadcastRoomUpdate(room: CustomRoom) {
    const sanitized = this.sanitizeRoom(room);
    const payload = JSON.stringify({
      type: 'room_update',
      room: sanitized,
    });
    for (const p of room.players) {
      const c = this.clients.get(p.userId);
      if (c && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(payload);
        } catch {}
      }
    }
  }

  public getPublicRoomList() {
    const list: any[] = [];
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.status === 'waiting') {
        const host = room.players.find((p) => p.isHost) || room.players[0];
        list.push({
          code: room.code,
          hostName: host?.username || '未知玩家',
          hostScore: host?.score ?? '--',
          difficulty: room.difficulty,
          difficultyLabel: this.getDiffLabel(room.difficulty),
          playerCount: room.players.length,
          maxPlayers: 2,
          createdAt: room.createdAt,
        });
      }
    }
    return list;
  }

  public broadcastPublicRooms() {
    const list = this.getPublicRoomList();
    const payload = JSON.stringify({
      type: 'public_rooms_update',
      rooms: list,
    });
    for (const c of this.clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN && (c.status === 'idle' || c.status === 'in_room')) {
        try {
          c.ws.send(payload);
        } catch {}
      }
    }
  }

  private async handleRoomCreate(
    userId: string,
    options: { difficulty?: QuestionDifficulty; isPublic?: boolean }
  ) {
    const client = this.clients.get(userId);
    if (!client) return;

    // 如果已经在某个房间，先安全离开
    this.handleRoomLeave(userId, false);

    const difficulty = options.difficulty || 'medium';
    const isPublic = options.isPublic !== undefined ? options.isPublic : true;
    const code = this.generateRoomCode();

    const room: CustomRoom = {
      code,
      hostId: userId,
      difficulty,
      isPublic,
      status: 'waiting',
      players: [
        {
          userId,
          username: client.username,
          isGuest: client.isGuest,
          score: client.isGuest ? '--' : (client.score || 1000),
          isReady: true,
          isHost: true,
        },
      ],
      createdAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.userRooms.set(userId, code);
    client.roomCode = code;
    this.setClientStatus(client, 'in_room');

    client.ws.send(JSON.stringify({
      type: 'room_created',
      room: this.sanitizeRoom(room),
    }));

    this.broadcastPublicRooms();
  }

  private async handleRoomJoin(userId: string, rawCode: string) {
    const client = this.clients.get(userId);
    if (!client) return;

    const code = (rawCode || '').trim();
    if (!/^\d{6}$/.test(code)) {
      client.ws.send(JSON.stringify({
        type: 'room_error',
        message: '房间号必须为 6 位纯数字',
      }));
      return;
    }

    const room = this.rooms.get(code);
    if (!room) {
      client.ws.send(JSON.stringify({
        type: 'room_error',
        message: `未找到房间号为 [${code}] 的房间，请核对后重试`,
      }));
      return;
    }

    if (room.status !== 'waiting') {
      client.ws.send(JSON.stringify({
        type: 'room_error',
        message: '该房间正在对战中，暂时无法加入',
      }));
      return;
    }

    // 检查是否已经在该房间中
    const existingPlayer = room.players.find((p) => p.userId === userId);
    if (existingPlayer) {
      client.roomCode = code;
      this.userRooms.set(userId, code);
      this.setClientStatus(client, 'in_room');
      client.ws.send(JSON.stringify({
        type: 'room_joined',
        room: this.sanitizeRoom(room),
      }));
      return;
    }

    // 满员检查（2人PK）
    if (room.players.length >= 2) {
      client.ws.send(JSON.stringify({
        type: 'room_error',
        message: '房间人数已满（上限 2 人），无法加入',
      }));
      return;
    }

    // 离开之前的其他房间
    this.handleRoomLeave(userId, false);

    // 加入新房间
    const newPlayer: RoomPlayer = {
      userId,
      username: client.username,
      isGuest: client.isGuest,
      score: client.isGuest ? '--' : (client.score || 1000),
      isReady: false,
      isHost: false,
    };

    room.players.push(newPlayer);
    this.userRooms.set(userId, code);
    client.roomCode = code;
    this.setClientStatus(client, 'in_room');

    client.ws.send(JSON.stringify({
      type: 'room_joined',
      room: this.sanitizeRoom(room),
    }));

    // 广播给房间内所有玩家（包括房主）
    this.broadcastRoomUpdate(room);
    this.broadcastPublicRooms();
  }

  private handleRoomLeave(userId: string, notify = true) {
    const client = this.clients.get(userId);
    const roomCode = this.userRooms.get(userId) || client?.roomCode;
    if (!roomCode) return;

    this.userRooms.delete(userId);
    if (client) {
      client.roomCode = undefined;
      if (client.status === 'in_room') {
        this.setClientStatus(client, 'idle');
      }
      if (notify && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({
          type: 'room_left',
          message: '已离开房间',
        }));
      }
    }

    const room = this.rooms.get(roomCode);
    if (!room) return;

    const wasHost = room.hostId === userId;
    room.players = room.players.filter((p) => p.userId !== userId);

    if (room.players.length === 0) {
      // 房间无人，销毁房间
      this.rooms.delete(roomCode);
      this.broadcastPublicRooms();
      return;
    }

    // 还有其他玩家
    if (wasHost) {
      // 房主离开，自动将房主转移给剩余玩家
      const newHost = room.players[0];
      room.hostId = newHost.userId;
      newHost.isHost = true;
      newHost.isReady = true;

      const remainingClient = this.clients.get(newHost.userId);
      if (remainingClient && remainingClient.ws.readyState === WebSocket.OPEN) {
        remainingClient.ws.send(JSON.stringify({
          type: 'room_notice',
          message: '原房主已离开，你已成为新房主',
        }));
      }
    } else {
      // 普通玩家离开，通知房主
      const hostClient = this.clients.get(room.hostId);
      if (hostClient && hostClient.ws.readyState === WebSocket.OPEN) {
        hostClient.ws.send(JSON.stringify({
          type: 'room_notice',
          message: '对手已离开房间，正在等待新对手加入...',
        }));
      }
    }

    this.broadcastRoomUpdate(room);
    this.broadcastPublicRooms();
  }

  private handleRoomToggleReady(userId: string) {
    const roomCode = this.userRooms.get(userId);
    if (!roomCode) return;
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const player = room.players.find((p) => p.userId === userId);
    if (!player) return;

    if (player.isHost) {
      // 房主无需准备，直接开始
      return;
    }

    player.isReady = !player.isReady;
    this.broadcastRoomUpdate(room);
  }

  private async handleRoomStart(userId: string) {
    const client = this.clients.get(userId);
    if (!client) return;

    const roomCode = this.userRooms.get(userId);
    if (!roomCode) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '你当前不在任何房间中' }));
      return;
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '房间不存在或已关闭' }));
      return;
    }

    if (room.hostId !== userId) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '只有房主可以开始对战' }));
      return;
    }

    if (room.players.length < 2) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '房间人数不足 2 人，请等待对手加入或邀请好友' }));
      return;
    }

    const [p1, p2] = room.players;
    const c1 = this.clients.get(p1.userId);
    const c2 = this.clients.get(p2.userId);

    // p2 可以是真实玩家也可以是 bot
    if (!c1 || c1.ws.readyState !== WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '房主网络连接异常，无法开启对战' }));
      return;
    }
    if (!p2.userId.startsWith('bot_') && (!c2 || c2.ws.readyState !== WebSocket.OPEN)) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '对手网络连接断开，无法开启对战' }));
      return;
    }

    room.status = 'in_battle';
    this.broadcastPublicRooms();

    // 开启 2 人对战！
    await this.createBattle(p1.userId, p2.userId, room.difficulty, room.code);
  }

  private async handleRoomAddBot(userId: string) {
    const client = this.clients.get(userId);
    if (!client) return;
    const roomCode = this.userRooms.get(userId);
    if (!roomCode) return;
    const room = this.rooms.get(roomCode);
    if (!room || room.hostId !== userId || room.players.length >= 2) return;

    const botId = `bot_${uuidv4().slice(0, 6)}`;
    const botNames = ['数学直觉大师', '几何开拓者', '函数挑战者', 'AI演算姬'];
    const botName = botNames[Math.floor(Math.random() * botNames.length)];

    room.players.push({
      userId: botId,
      username: `${botName} (AI)`,
      isGuest: false,
      score: 1150,
      isReady: true,
      isHost: false,
    });

    this.broadcastRoomUpdate(room);
  }

  private async handleRoomInvite(userId: string, toUserId: string, rawCode?: string) {
    const client = this.clients.get(userId);
    if (!client) return;

    const roomCode = rawCode || this.userRooms.get(userId);
    if (!roomCode) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '未找到待邀请的房间' }));
      return;
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      client.ws.send(JSON.stringify({ type: 'room_error', message: '房间不存在或已关闭' }));
      return;
    }

    // 1. WebSocket 实时推送给目标玩家
    const targetClient = this.clients.get(toUserId);
    const isOnline = !!targetClient && targetClient.ws.readyState === WebSocket.OPEN;

    if (isOnline) {
      targetClient.ws.send(JSON.stringify({
        type: 'room_invitation_received',
        fromUserId: userId,
        fromUsername: client.username,
        roomCode: room.code,
        difficulty: room.difficulty,
        difficultyLabel: this.getDiffLabel(room.difficulty),
        timestamp: Date.now(),
      }));
    }

    // 2. 写入数据库私聊记录，确保对方查看聊天或刷新后仍可看到带交互卡片的邀请
    try {
      const db = await getDatabaseAdapter();
      const inviteText = `【双人PK邀请】我创建了对局房间（难度：${this.getDiffLabel(room.difficulty)}），房间号是 [${room.code}]，点击进入或在首页输入房间号即可与我切磋！`;
      const chatMsg = await db.chat.saveMessage(userId, toUserId, inviteText);
      this.sendPrivateMessageTo(userId, client.username, toUserId, inviteText, chatMsg.id, chatMsg.timestamp);
    } catch (err) {
      console.error('保存邀请私聊消息失败', err);
    }

    client.ws.send(JSON.stringify({
      type: 'room_invite_sent',
      toUserId,
      roomCode: room.code,
      isOnline,
      message: isOnline ? '已成功向好友发送对战邀请！' : '好友当前离线，已将邀请发送至私聊消息中',
    }));
  }

  private handleRoomList(userId: string) {
    const client = this.clients.get(userId);
    if (!client) return;

    client.ws.send(JSON.stringify({
      type: 'public_rooms_update',
      rooms: this.getPublicRoomList(),
    }));
  }

  private async handleRoomQuickJoin(userId: string, difficulty?: QuestionDifficulty) {
    const client = this.clients.get(userId);
    if (!client) return;

    // 寻找已有的、等待中的公共房间（有1人）
    let targetRoom: CustomRoom | null = null;
    for (const r of this.rooms.values()) {
      if (r.isPublic && r.status === 'waiting' && r.players.length === 1) {
        if (!difficulty || r.difficulty === difficulty) {
          targetRoom = r;
          break;
        }
      }
    }

    if (targetRoom) {
      // 加入该房间
      await this.handleRoomJoin(userId, targetRoom.code);
    } else {
      // 没有合适公共房间，自动为该用户创建一个公共房间
      await this.handleRoomCreate(userId, { difficulty: difficulty || 'medium', isPublic: true });
      client.ws.send(JSON.stringify({
        type: 'room_notice',
        message: '暂无空闲公共房间，已为您自动创建公共房间，等待其他玩家加入...',
      }));
    }
  }

  private getDiffLabel(d: QuestionDifficulty): string {
    switch (d) {
      case 'easy': return '简单';
      case 'medium': return '中等';
      case 'hard': return '困难';
      default: return '默认';
    }
  }
}
