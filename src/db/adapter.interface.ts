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
} from './schema';

export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  create(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<User>;
  update(id: string, data: Partial<User>): Promise<User | null>;
  listLeaderboard(limit?: number): Promise<User[]>;
  listAll(): Promise<User[]>;
}

export interface QuestionListFilter {
  difficulty?: QuestionDifficulty | string;
  type?: QuestionType | string;
  keyword?: string;
  limit?: number;
  offset?: number;
}

export interface IQuestionRepository {
  findById(id: string): Promise<Question | null>;
  list(filter?: QuestionListFilter): Promise<{ items: Question[]; total: number }>;
  getRandom(difficulty: string, count: number): Promise<Question[]>;
  create(data: Omit<Question, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Question>;
  update(id: string, data: Partial<Question>): Promise<Question | null>;
  delete(id: string): Promise<boolean>;
  count(): Promise<number>;
}

export interface IBattleRepository {
  findById(id: string): Promise<Battle | null>;
  create(data: Omit<Battle, 'id' | 'createdAt'> & { id?: string }): Promise<Battle>;
  update(id: string, data: Partial<Battle>): Promise<Battle | null>;
  listByUser(userId: string, limit?: number): Promise<Battle[]>;
}

export interface IErrorBankRepository {
  add(data: Omit<ErrorRecord, 'id' | 'createdAt'>): Promise<ErrorRecord>;
  listByUser(userId: string): Promise<ErrorRecord[]>;
  clear(userId: string): Promise<boolean>;
  remove(userId: string, errorId: string): Promise<boolean>;
}

export interface IFavoriteRepository {
  add(userId: string, questionId: string): Promise<FavoriteRecord>;
  remove(userId: string, questionId: string): Promise<boolean>;
  listByUser(userId: string): Promise<FavoriteRecord[]>;
  isFavorited(userId: string, questionId: string): Promise<boolean>;
  clear(userId: string): Promise<boolean>;
}

export interface IFriendRepository {
  list(userId: string): Promise<User[]>;
  addFriendship(userId1: string, userId2: string): Promise<boolean>;
  isFriend(userId1: string, userId2: string): Promise<boolean>;
  sendRequest(fromUserId: string, toUserId: string, message?: string): Promise<FriendRequest>;
  listRequests(userId: string): Promise<FriendRequest[]>;
  findRequest(requestId: string): Promise<FriendRequest | null>;
  respondRequest(requestId: string, action: 'accept' | 'reject'): Promise<boolean>;
}

export interface IChatRepository {
  saveMessage(fromUserId: string, toUserId: string, message: string): Promise<ChatMessage>;
  getMessages(userId1: string, userId2: string, limit?: number): Promise<ChatMessage[]>;
  saveWorldMessage(fromUserId: string, fromUsername: string, message: string): Promise<WorldMessage>;
  getWorldMessages(limit?: number): Promise<WorldMessage[]>;
}

export interface IDatabaseAdapter {
  readonly name: string;
  init(): Promise<void>;
  close(): Promise<void>;
  users: IUserRepository;
  questions: IQuestionRepository;
  battles: IBattleRepository;
  errorBank: IErrorBankRepository;
  favorites: IFavoriteRepository;
  friends: IFriendRepository;
  chat: IChatRepository;
}
