import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import {
  IDatabaseAdapter,
  IUserRepository,
  IQuestionRepository,
  IBattleRepository,
  IErrorBankRepository,
  IFavoriteRepository,
  IFriendRepository,
  IChatRepository,
  QuestionListFilter,
} from '../adapter.interface';
import {
  User,
  Question,
  Battle,
  ErrorRecord,
  FavoriteRecord,
  FriendRequest,
  ChatMessage,
  WorldMessage,
  QuestionDifficulty,
  QuestionType,
} from '../schema';
import { loadSeedQuestions } from './seed';

export class SqliteAdapter implements IDatabaseAdapter {
  readonly name = 'sqlite';
  private db: DatabaseSync | null = null;
  private dbPath: string;

  constructor(customPath?: string) {
    if (customPath) {
      this.dbPath = customPath;
    } else {
      const dataDir = path.join(process.cwd(), 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dbPath = path.join(dataDir, 'brightly.db');
    }
  }

  async init(): Promise<void> {
    if (this.db) return;

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        email TEXT NOT NULL,
        score INTEGER NOT NULL DEFAULT 1000,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        type TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        options TEXT NOT NULL,
        answer TEXT NOT NULL,
        analysis TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty);
      CREATE INDEX IF NOT EXISTS idx_questions_type ON questions(type);

      CREATE TABLE IF NOT EXISTS battles (
        id TEXT PRIMARY KEY,
        difficulty TEXT NOT NULL,
        state TEXT NOT NULL,
        players TEXT NOT NULL,
        questions TEXT NOT NULL,
        start_time INTEGER NOT NULL,
        end_time INTEGER,
        result TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS error_bank (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        user_answer TEXT NOT NULL,
        correct_answer TEXT NOT NULL,
        error_reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_error_bank_user ON error_bank(user_id);

      CREATE TABLE IF NOT EXISTS favorites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(user_id, question_id)
      );

      CREATE TABLE IF NOT EXISTS friendships (
        id TEXT PRIMARY KEY,
        user_id_1 TEXT NOT NULL,
        user_id_2 TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(user_id_1, user_id_2)
      );

      CREATE TABLE IF NOT EXISTS friend_requests (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        message TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        message TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_chat_users ON chat_messages(from_user_id, to_user_id);

      CREATE TABLE IF NOT EXISTS world_messages (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        from_username TEXT NOT NULL,
        message TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_world_messages_time ON world_messages(timestamp);
    `);

    // 检查是否需要灌入初始题库与测试数据
    const qCountRow = this.db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number } | undefined;
    if (!qCountRow || qCountRow.c === 0) {
      console.log('📦 [SqliteAdapter] 正在向数据库初始化灌入题库种子数据...');
      const seedList = loadSeedQuestions();
      const insertStmt = this.db.prepare(`
        INSERT OR REPLACE INTO questions (id, title, content, type, difficulty, options, answer, analysis, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const q of seedList) {
        insertStmt.run(
          q.id,
          q.title,
          q.content,
          q.type,
          q.difficulty,
          JSON.stringify(q.options),
          q.answer,
          q.analysis,
          q.createdAt,
          q.updatedAt
        );
      }
      console.log(`✅ [SqliteAdapter] 题库数据灌入完毕，共 ${seedList.length} 道题目`);
    }

    // 检查是否需要初始化默认用户
    const uCountRow = this.db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number } | undefined;
    if (!uCountRow || uCountRow.c === 0) {
      const now = new Date().toISOString();
      const insertUser = this.db.prepare(`
        INSERT INTO users (id, username, password, email, score, wins, losses, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      // 演示账号统一密码：123456（scrypt 加盐哈希）
      const demoPassword = (() => {
        const salt = crypto.randomBytes(16).toString('hex');
        const key = crypto.scryptSync('123456', salt, 64, { N: 16384, r: 8, p: 1 });
        return `s1$${salt}$${key.toString('hex')}`;
      })();
      insertUser.run('user-demo-1', '极速挑战者', demoPassword, 'player1@brightly.test', 1250, 15, 3, now, now);
      insertUser.run('user-demo-2', '几何大师', demoPassword, 'player2@brightly.test', 1180, 11, 5, now, now);
      insertUser.run('user-demo-3', '函数开拓者', demoPassword, 'player3@brightly.test', 1050, 8, 8, now, now);
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  private getDB(): DatabaseSync {
    if (!this.db) {
      throw new Error('Database not initialized. Please call adapter.init() first.');
    }
    return this.db;
  }

  users: IUserRepository = {
    findById: async (id: string): Promise<User | null> => {
      const db = this.getDB();
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
      if (!row) return null;
      return {
        id: row.id,
        username: row.username,
        password: row.password,
        email: row.email,
        score: row.score,
        wins: row.wins,
        losses: row.losses,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    },

    findByUsername: async (username: string): Promise<User | null> => {
      const db = this.getDB();
      const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as any;
      if (!row) return null;
      return {
        id: row.id,
        username: row.username,
        password: row.password,
        email: row.email,
        score: row.score,
        wins: row.wins,
        losses: row.losses,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    },

    create: async (data): Promise<User> => {
      const db = this.getDB();
      const id = data.id || `user-${uuidv4()}`;
      const now = new Date().toISOString();
      const user: User = {
        id,
        username: data.username,
        password: data.password,
        email: data.email,
        score: data.score ?? 1000,
        wins: data.wins ?? 0,
        losses: data.losses ?? 0,
        createdAt: now,
        updatedAt: now,
      };

      db.prepare(`
        INSERT INTO users (id, username, password, email, score, wins, losses, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        user.id,
        user.username,
        user.password,
        user.email,
        user.score,
        user.wins,
        user.losses,
        user.createdAt,
        user.updatedAt
      );

      return user;
    },

    update: async (id: string, data: Partial<User>): Promise<User | null> => {
      const db = this.getDB();
      const existing = await this.users.findById(id);
      if (!existing) return null;

      const updated: User = {
        ...existing,
        ...data,
        updatedAt: new Date().toISOString(),
      };

      db.prepare(`
        UPDATE users SET
          username = ?, password = ?, email = ?, score = ?, wins = ?, losses = ?, updated_at = ?
        WHERE id = ?
      `).run(
        updated.username,
        updated.password,
        updated.email,
        updated.score,
        updated.wins,
        updated.losses,
        updated.updatedAt,
        id
      );

      return updated;
    },

    listLeaderboard: async (limit = 50): Promise<User[]> => {
      const db = this.getDB();
      const rows = db.prepare('SELECT * FROM users ORDER BY score DESC LIMIT ?').all(limit) as any[];
      return rows.map((row) => ({
        id: row.id,
        username: row.username,
        password: row.password,
        email: row.email,
        score: row.score,
        wins: row.wins,
        losses: row.losses,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },

    listAll: async (): Promise<User[]> => {
      const db = this.getDB();
      const rows = db.prepare('SELECT id, username, email, score, wins, losses, created_at, updated_at FROM users').all() as any[];
      return rows.map((row) => ({
        id: row.id,
        username: row.username,
        password: '',
        email: row.email,
        score: row.score,
        wins: row.wins,
        losses: row.losses,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },
  };

  questions: IQuestionRepository = {
    findById: async (id: string): Promise<Question | null> => {
      const db = this.getDB();
      const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as any;
      if (!row) return null;
      return {
        id: row.id,
        title: row.title,
        content: row.content,
        type: row.type as QuestionType,
        difficulty: row.difficulty as QuestionDifficulty,
        options: JSON.parse(row.options || '[]'),
        answer: row.answer,
        analysis: row.analysis,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    },

    list: async (filter?: QuestionListFilter): Promise<{ items: Question[]; total: number }> => {
      const db = this.getDB();
      const conditions: string[] = [];
      const params: any[] = [];

      if (filter?.difficulty && filter.difficulty !== 'all') {
        conditions.push('difficulty = ?');
        params.push(filter.difficulty);
      }
      if (filter?.type && filter.type !== 'all') {
        conditions.push('type = ?');
        params.push(filter.type);
      }
      if (filter?.keyword && filter.keyword.trim()) {
        conditions.push('(title LIKE ? OR content LIKE ?)');
        const kw = `%${filter.keyword.trim()}%`;
        params.push(kw, kw);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRow = db.prepare(`SELECT COUNT(*) as count FROM questions ${whereClause}`).get(...params) as any;
      const total = countRow?.count ?? 0;

      const limit = filter?.limit ?? 50;
      const offset = filter?.offset ?? 0;

      const querySql = `
        SELECT * FROM questions
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?
      `;

      const rows = db.prepare(querySql).all(...params, limit, offset) as any[];
      const items = rows.map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content,
        type: row.type as QuestionType,
        difficulty: row.difficulty as QuestionDifficulty,
        options: JSON.parse(row.options || '[]'),
        answer: row.answer,
        analysis: row.analysis,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      return { items, total };
    },

    getRandom: async (difficulty: string, count: number): Promise<Question[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT * FROM questions
        WHERE difficulty = ?
        ORDER BY RANDOM()
        LIMIT ?
      `).all(difficulty, count) as any[];

      // 如果当前难度不足，退化取任意题目
      if (rows.length < count) {
        const remaining = count - rows.length;
        const fallback = db.prepare(`
          SELECT * FROM questions
          ORDER BY RANDOM()
          LIMIT ?
        `).all(remaining) as any[];
        rows.push(...fallback);
      }

      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content,
        type: row.type as QuestionType,
        difficulty: row.difficulty as QuestionDifficulty,
        options: JSON.parse(row.options || '[]'),
        answer: row.answer,
        analysis: row.analysis,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },

    create: async (data): Promise<Question> => {
      const db = this.getDB();
      const id = data.id || `q_${uuidv4().slice(0, 8)}`;
      const now = new Date().toISOString();
      const q: Question = {
        id,
        title: data.title,
        content: data.content,
        type: data.type,
        difficulty: data.difficulty,
        options: data.options || [],
        answer: data.answer,
        analysis: data.analysis || '',
        createdAt: now,
        updatedAt: now,
      };

      db.prepare(`
        INSERT INTO questions (id, title, content, type, difficulty, options, answer, analysis, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        q.id,
        q.title,
        q.content,
        q.type,
        q.difficulty,
        JSON.stringify(q.options),
        q.answer,
        q.analysis,
        q.createdAt,
        q.updatedAt
      );

      return q;
    },

    update: async (id: string, data: Partial<Question>): Promise<Question | null> => {
      const db = this.getDB();
      const existing = await this.questions.findById(id);
      if (!existing) return null;

      const updated: Question = {
        ...existing,
        ...data,
        updatedAt: new Date().toISOString(),
      };

      db.prepare(`
        UPDATE questions SET
          title = ?, content = ?, type = ?, difficulty = ?, options = ?, answer = ?, analysis = ?, updated_at = ?
        WHERE id = ?
      `).run(
        updated.title,
        updated.content,
        updated.type,
        updated.difficulty,
        JSON.stringify(updated.options),
        updated.answer,
        updated.analysis,
        updated.updatedAt,
        id
      );

      return updated;
    },

    delete: async (id: string): Promise<boolean> => {
      const db = this.getDB();
      const res = db.prepare('DELETE FROM questions WHERE id = ?').run(id);
      return (res.changes || 0) > 0;
    },

    count: async (): Promise<number> => {
      const db = this.getDB();
      const row = db.prepare('SELECT COUNT(*) as c FROM questions').get() as any;
      return row?.c ?? 0;
    },
  };

  battles: IBattleRepository = {
    findById: async (id: string): Promise<Battle | null> => {
      const db = this.getDB();
      const row = db.prepare('SELECT * FROM battles WHERE id = ?').get(id) as any;
      if (!row) return null;
      return {
        id: row.id,
        difficulty: row.difficulty,
        state: row.state,
        players: JSON.parse(row.players || '[]'),
        questions: JSON.parse(row.questions || '[]'),
        startTime: row.start_time,
        endTime: row.end_time,
        result: row.result ? JSON.parse(row.result) : null,
        createdAt: row.created_at,
      };
    },

    create: async (data): Promise<Battle> => {
      const db = this.getDB();
      const id = data.id || `battle_${uuidv4()}`;
      const now = new Date().toISOString();
      const battle: Battle = {
        id,
        difficulty: data.difficulty,
        state: data.state,
        players: data.players || [],
        questions: data.questions || [],
        startTime: data.startTime,
        endTime: data.endTime,
        result: data.result || null,
        createdAt: now,
      };

      db.prepare(`
        INSERT INTO battles (id, difficulty, state, players, questions, start_time, end_time, result, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        battle.id,
        battle.difficulty,
        battle.state,
        JSON.stringify(battle.players),
        JSON.stringify(battle.questions),
        battle.startTime,
        battle.endTime,
        battle.result ? JSON.stringify(battle.result) : null,
        battle.createdAt
      );

      return battle;
    },

    update: async (id: string, data: Partial<Battle>): Promise<Battle | null> => {
      const db = this.getDB();
      const existing = await this.battles.findById(id);
      if (!existing) return null;

      const updated: Battle = {
        ...existing,
        ...data,
      };

      db.prepare(`
        UPDATE battles SET
          state = ?, players = ?, questions = ?, start_time = ?, end_time = ?, result = ?
        WHERE id = ?
      `).run(
        updated.state,
        JSON.stringify(updated.players),
        JSON.stringify(updated.questions),
        updated.startTime,
        updated.endTime,
        updated.result ? JSON.stringify(updated.result) : null,
        id
      );

      return updated;
    },

    listByUser: async (userId: string, limit = 20): Promise<Battle[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT * FROM battles
        WHERE players LIKE ?
        ORDER BY start_time DESC
        LIMIT ?
      `).all(`%${userId}%`, limit) as any[];

      return rows.map((row) => ({
        id: row.id,
        difficulty: row.difficulty,
        state: row.state,
        players: JSON.parse(row.players || '[]'),
        questions: JSON.parse(row.questions || '[]'),
        startTime: row.start_time,
        endTime: row.end_time,
        result: row.result ? JSON.parse(row.result) : null,
        createdAt: row.created_at,
      }));
    },
  };

  errorBank: IErrorBankRepository = {
    add: async (data): Promise<ErrorRecord> => {
      const db = this.getDB();
      const id = `err_${uuidv4()}`;
      const now = new Date().toISOString();
      const record: ErrorRecord = {
        id,
        userId: data.userId,
        questionId: data.questionId,
        userAnswer: data.userAnswer,
        correctAnswer: data.correctAnswer,
        errorReason: data.errorReason,
        createdAt: now,
      };

      db.prepare(`
        INSERT INTO error_bank (id, user_id, question_id, user_answer, correct_answer, error_reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        record.id,
        record.userId,
        record.questionId,
        record.userAnswer,
        record.correctAnswer,
        record.errorReason || '',
        record.createdAt
      );

      return record;
    },

    listByUser: async (userId: string): Promise<ErrorRecord[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT eb.*, q.title as q_title, q.content as q_content, q.type as q_type,
               q.difficulty as q_difficulty, q.options as q_options, q.answer as q_answer,
               q.analysis as q_analysis
        FROM error_bank eb
        LEFT JOIN questions q ON eb.question_id = q.id
        WHERE eb.user_id = ?
        ORDER BY eb.created_at DESC
      `).all(userId) as any[];

      return rows.map((r) => {
        let question: Question | undefined = undefined;
        if (r.q_title) {
          question = {
            id: r.question_id,
            title: r.q_title,
            content: r.q_content,
            type: r.q_type,
            difficulty: r.q_difficulty,
            options: JSON.parse(r.q_options || '[]'),
            answer: r.q_answer,
            analysis: r.q_analysis,
            createdAt: '',
            updatedAt: '',
          };
        }
        return {
          id: r.id,
          userId: r.user_id,
          questionId: r.question_id,
          userAnswer: r.user_answer,
          correctAnswer: r.correct_answer,
          errorReason: r.error_reason,
          createdAt: r.created_at,
          question,
        };
      });
    },

    clear: async (userId: string): Promise<boolean> => {
      const db = this.getDB();
      db.prepare('DELETE FROM error_bank WHERE user_id = ?').run(userId);
      return true;
    },

    remove: async (userId: string, errorId: string): Promise<boolean> => {
      const db = this.getDB();
      const res = db.prepare('DELETE FROM error_bank WHERE id = ? AND user_id = ?').run(errorId, userId);
      return (res.changes || 0) > 0;
    },
  };

  favorites: IFavoriteRepository = {
    add: async (userId: string, questionId: string): Promise<FavoriteRecord> => {
      const db = this.getDB();
      const id = `fav_${uuidv4()}`;
      const now = new Date().toISOString();
      const record: FavoriteRecord = {
        id,
        userId,
        questionId,
        createdAt: now,
      };

      db.prepare(`
        INSERT OR IGNORE INTO favorites (id, user_id, question_id, created_at)
        VALUES (?, ?, ?, ?)
      `).run(id, userId, questionId, now);

      return record;
    },

    remove: async (userId: string, questionId: string): Promise<boolean> => {
      const db = this.getDB();
      const res = db.prepare('DELETE FROM favorites WHERE user_id = ? AND question_id = ?').run(userId, questionId);
      return (res.changes || 0) > 0;
    },

    listByUser: async (userId: string): Promise<FavoriteRecord[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT f.*, q.title as q_title, q.content as q_content, q.type as q_type,
               q.difficulty as q_difficulty, q.options as q_options, q.answer as q_answer,
               q.analysis as q_analysis
        FROM favorites f
        LEFT JOIN questions q ON f.question_id = q.id
        WHERE f.user_id = ?
        ORDER BY f.created_at DESC
      `).all(userId) as any[];

      return rows.map((r) => {
        let question: Question | undefined = undefined;
        if (r.q_title) {
          question = {
            id: r.question_id,
            title: r.q_title,
            content: r.q_content,
            type: r.q_type,
            difficulty: r.q_difficulty,
            options: JSON.parse(r.q_options || '[]'),
            answer: r.q_answer,
            analysis: r.q_analysis,
            createdAt: '',
            updatedAt: '',
          };
        }
        return {
          id: r.id,
          userId: r.user_id,
          questionId: r.question_id,
          createdAt: r.created_at,
          question,
        };
      });
    },

    isFavorited: async (userId: string, questionId: string): Promise<boolean> => {
      const db = this.getDB();
      const row = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND question_id = ?').get(userId, questionId);
      return !!row;
    },

    clear: async (userId: string): Promise<boolean> => {
      const db = this.getDB();
      db.prepare('DELETE FROM favorites WHERE user_id = ?').run(userId);
      return true;
    },
  };

  friends: IFriendRepository = {
    list: async (userId: string): Promise<User[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT u.id, u.username, u.email, u.score, u.wins, u.losses, u.created_at, u.updated_at
        FROM users u
        INNER JOIN (
          SELECT user_id_2 as f_id FROM friendships WHERE user_id_1 = ?
          UNION
          SELECT user_id_1 as f_id FROM friendships WHERE user_id_2 = ?
        ) f ON u.id = f.f_id
      `).all(userId, userId) as any[];

      return rows.map((r) => ({
        id: r.id,
        username: r.username,
        password: '',
        email: r.email,
        score: r.score,
        wins: r.wins,
        losses: r.losses,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    },

    addFriendship: async (userId1: string, userId2: string): Promise<boolean> => {
      const db = this.getDB();
      const [u1, u2] = [userId1, userId2].sort();
      const id = `fs_${uuidv4()}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT OR IGNORE INTO friendships (id, user_id_1, user_id_2, created_at)
        VALUES (?, ?, ?, ?)
      `).run(id, u1, u2, now);
      return true;
    },

    isFriend: async (userId1: string, userId2: string): Promise<boolean> => {
      const db = this.getDB();
      const [u1, u2] = [userId1, userId2].sort();
      const row = db.prepare('SELECT 1 FROM friendships WHERE user_id_1 = ? AND user_id_2 = ?').get(u1, u2);
      return !!row;
    },

    sendRequest: async (fromUserId: string, toUserId: string, message = ''): Promise<FriendRequest> => {
      const db = this.getDB();
      const id = `freq_${uuidv4()}`;
      const now = new Date().toISOString();
      const req: FriendRequest = {
        id,
        fromUserId,
        toUserId,
        message,
        status: 'pending',
        createdAt: now,
      };

      db.prepare(`
        INSERT INTO friend_requests (id, from_user_id, to_user_id, message, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, fromUserId, toUserId, message, 'pending', now);

      return req;
    },

    listRequests: async (userId: string): Promise<FriendRequest[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT fr.*, u.username as from_username
        FROM friend_requests fr
        LEFT JOIN users u ON fr.from_user_id = u.id
        WHERE fr.to_user_id = ?
        ORDER BY fr.created_at DESC
      `).all(userId) as any[];

      return rows.map((r) => ({
        id: r.id,
        fromUserId: r.from_user_id,
        toUserId: r.to_user_id,
        message: r.message || '',
        status: r.status,
        createdAt: r.created_at,
        fromUsername: r.from_username || '未知用户',
      }));
    },

    findRequest: async (requestId: string): Promise<FriendRequest | null> => {
      const db = this.getDB();
      const row = db.prepare('SELECT * FROM friend_requests WHERE id = ?').get(requestId) as any;
      if (!row) return null;
      return {
        id: row.id,
        fromUserId: row.from_user_id,
        toUserId: row.to_user_id,
        message: row.message || '',
        status: row.status,
        createdAt: row.created_at,
      };
    },

    respondRequest: async (requestId: string, action: 'accept' | 'reject'): Promise<boolean> => {
      const db = this.getDB();
      const req = await this.friends.findRequest(requestId);
      if (!req) return false;

      const newStatus = action === 'accept' ? 'accepted' : 'rejected';
      db.prepare('UPDATE friend_requests SET status = ? WHERE id = ?').run(newStatus, requestId);

      if (action === 'accept') {
        await this.friends.addFriendship(req.fromUserId, req.toUserId);
      }
      return true;
    },
  };

  chat: IChatRepository = {
    saveMessage: async (fromUserId: string, toUserId: string, message: string): Promise<ChatMessage> => {
      const db = this.getDB();
      const id = `msg_${uuidv4()}`;
      const now = new Date().toISOString();
      const msg: ChatMessage = {
        id,
        fromUserId,
        toUserId,
        message,
        timestamp: now,
      };

      db.prepare(`
        INSERT INTO chat_messages (id, from_user_id, to_user_id, message, timestamp)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, fromUserId, toUserId, message, now);

      return msg;
    },

    getMessages: async (userId1: string, userId2: string, limit = 50): Promise<ChatMessage[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT * FROM chat_messages
        WHERE (from_user_id = ? AND to_user_id = ?)
           OR (from_user_id = ? AND to_user_id = ?)
        ORDER BY timestamp ASC
        LIMIT ?
      `).all(userId1, userId2, userId2, userId1, limit) as any[];

      return rows.map((r) => ({
        id: r.id,
        fromUserId: r.from_user_id,
        toUserId: r.to_user_id,
        message: r.message,
        timestamp: r.timestamp,
      }));
    },

    saveWorldMessage: async (fromUserId: string, fromUsername: string, message: string): Promise<WorldMessage> => {
      const db = this.getDB();
      const id = `wmsg_${uuidv4()}`;
      const now = new Date().toISOString();
      const wmsg: WorldMessage = {
        id,
        fromUserId,
        fromUsername,
        message,
        timestamp: now,
      };

      db.prepare(`
        INSERT INTO world_messages (id, from_user_id, from_username, message, timestamp)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, fromUserId, fromUsername, message, now);

      return wmsg;
    },

    getWorldMessages: async (limit = 50): Promise<WorldMessage[]> => {
      const db = this.getDB();
      const rows = db.prepare(`
        SELECT * FROM (
          SELECT * FROM world_messages
          ORDER BY timestamp DESC
          LIMIT ?
        ) AS sub ORDER BY sub.timestamp ASC
      `).all(limit) as any[];

      return rows.map((r) => ({
        id: r.id,
        fromUserId: r.from_user_id,
        fromUsername: r.from_username,
        message: r.message,
        timestamp: r.timestamp,
      }));
    },
  };
}
