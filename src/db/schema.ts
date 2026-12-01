export type QuestionType = 'choice' | 'multi' | 'fill';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export interface User {
  id: string;
  username: string;
  password: string;
  email: string;
  score: number;
  wins: number;
  losses: number;
  createdAt: string;
  updatedAt: string;
}

export interface Question {
  id: string;
  title: string;
  content: string;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  options: string[];
  answer: string;
  analysis: string;
  createdAt: string;
  updatedAt: string;
}

export interface BattlePlayer {
  userId: string;
  username: string;
  score: number;
  answers: {
    questionIndex: number;
    questionId: string;
    answer: string;
    correct: boolean;
    timeTaken: number;
  }[];
}

export type BattleState = 'waiting' | 'playing' | 'finished';

export interface Battle {
  id: string;
  difficulty: QuestionDifficulty;
  state: BattleState;
  players: BattlePlayer[];
  questions: Question[];
  startTime: number;
  endTime: number | null;
  result: {
    winner?: string | null;
    loser?: string | null;
    isDraw?: boolean;
    scores?: Record<string, number>;
  } | null;
  createdAt: string;
}

export interface ErrorRecord {
  id: string;
  userId: string;
  questionId: string;
  userAnswer: string;
  correctAnswer: string;
  errorReason?: string;
  createdAt: string;
  question?: Question;
}

export interface FavoriteRecord {
  id: string;
  userId: string;
  questionId: string;
  createdAt: string;
  question?: Question;
}

export interface Friendship {
  id: string;
  userId1: string;
  userId2: string;
  createdAt: string;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected';

export interface FriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  message: string;
  status: FriendRequestStatus;
  createdAt: string;
  fromUsername?: string;
}

export interface ChatMessage {
  id: string;
  fromUserId: string;
  toUserId: string;
  message: string;
  timestamp: string;
  fromUsername?: string;
  toUsername?: string;
}

export interface WorldMessage {
  id: string;
  fromUserId: string;
  fromUsername: string;
  message: string;
  timestamp: string;
}

