'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Swords,
  UserCheck,
  ShieldAlert,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  LogIn,
  Copy,
  Users,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Bot,
  Play,
  X,
  Check,
  Share2,
} from 'lucide-react';
import { MathView } from '@/components/MathView';
import { useToast } from '@/components/Toast';

type BattleState = 'idle' | 'matching' | 'confirming' | 'in_room' | 'countdown' | 'playing' | 'finished';
type Difficulty = 'easy' | 'medium' | 'hard';
type Mode = 'pk' | 'room' | 'solo';

// 时限规范：简单 3 分钟 (180s)，中等 5 分钟 (300s)，困难 10 分钟 (600s)
const TIME_LIMIT_SECONDS: Record<Difficulty, number> = {
  easy: 180,
  medium: 300,
  hard: 600,
};

function formatTimer(sec: number) {
  const m = Math.floor(Math.max(0, sec) / 60).toString().padStart(2, '0');
  const s = (Math.max(0, sec) % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function HomePage() {
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isGuestSession, setIsGuestSession] = useState(true);
  const [mode, setMode] = useState<Mode>('pk');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [battleState, setBattleState] = useState<BattleState>('idle');
  const [matchStatusText, setMatchStatusText] = useState('');

  // 房间对战相关状态
  const [inputRoomCode, setInputRoomCode] = useState('');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [currentRoom, setCurrentRoom] = useState<any | null>(null);
  const [publicRooms, setPublicRooms] = useState<any[]>([]);
  const [isLoadingPublicRooms, setIsLoadingPublicRooms] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [friendsList, setFriendsList] = useState<any[]>([]);
  const [invitedFriendIds, setInvitedFriendIds] = useState<string[]>([]);
  const [incomingInvitation, setIncomingInvitation] = useState<{
    fromUserId?: string;
    fromUsername: string;
    roomCode: string;
    difficultyLabel: string;
  } | null>(null);
  const [lastBattleRoomCode, setLastBattleRoomCode] = useState<string | null>(null);

  // 3 秒双向信号握手确认数据
  const [confirmCountdown, setConfirmCountdown] = useState(3);
  const [confirmProgress, setConfirmProgress] = useState({ confirmedCount: 1, totalCount: 2 });
  const confirmTimerRef = useRef<any>(null);
  const battleStateRef = useRef<BattleState>('idle');

  // 对战数据
  const [battleId, setBattleId] = useState<string | null>(null);
  const [opponentName, setOpponentName] = useState('对手');
  const [opponentScore, setOpponentScore] = useState<number | string>(0);
  const [myScore, setMyScore] = useState(0);
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [countdown, setCountdown] = useState(3);
  const [timeLeft, setTimeLeft] = useState(300);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [qResult, setQResult] = useState<{
    correctAnswer?: string;
    analysis?: string;
    isCorrect?: boolean;
    scoreAwarded?: number;
    bonus?: number;
    status?: string;
    message?: string;
  } | null>(null);
  const [battleResult, setBattleResult] = useState<any>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const timerIntervalRef = useRef<any>(null);
  const deadlineRef = useRef<number | null>(null);

  useEffect(() => {
    battleStateRef.current = battleState;
  }, [battleState]);

  const initWS = (userIdParam?: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      const uid = userIdParam || currentUser?.id;
      if (uid) {
        ws.send(JSON.stringify({ type: 'auth', userId: uid }));
      } else {
        ws.send(JSON.stringify({ type: 'auth', anonymous: true }));
      }
      // 请求一次公共房间列表
      ws.send(JSON.stringify({ type: 'room_list' }));
    };

    ws.onclose = () => {
      console.log('⚡ [WS] 连接断开');
      if (battleStateRef.current === 'matching' || battleStateRef.current === 'confirming') {
        showToast('网络连接断开，已安全退出匹配', 'error');
        clearInterval(confirmTimerRef.current);
        setBattleState('idle');
      }
    };

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        handleWSMessage(data);
      } catch (err) {
        console.error('WS Error', err);
      }
    };

    wsRef.current = ws;
  };

  const checkUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      if (data.user) {
        setCurrentUser(data.user);
        setIsGuestSession(false);
        initWS(data.user.id);
      } else {
        setCurrentUser(null);
        setIsGuestSession(true);
        initWS();
      }
    } catch {
      setCurrentUser(null);
      setIsGuestSession(true);
      initWS();
    }
  };

  useEffect(() => {
    checkUser();
    window.addEventListener('auth_change', checkUser);

    // 检查 URL 是否包含房间号参数 ?room=123456
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam && /^\d{6}$/.test(roomParam)) {
        setMode('room');
        setInputRoomCode(roomParam);
        const autoJoin = () => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'room_join', roomCode: roomParam }));
          } else {
            setTimeout(autoJoin, 250);
          }
        };
        autoJoin();
      }
    }

    // 浏览器断网侦测：断网时若在匹配或确认中，3 秒内安全退出
    const handleOffline = () => {
      showToast('本地网络连接断开，已安全退出匹配', 'error');
      if (battleStateRef.current === 'matching' || battleStateRef.current === 'confirming') {
        clearInterval(confirmTimerRef.current);
        setBattleState('idle');
      }
    };
    window.addEventListener('offline', handleOffline);

    // 定时心跳保活检测
    const heartbeatTimer = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'heartbeat' }));
      }
    }, 10000);

    return () => {
      window.removeEventListener('auth_change', checkUser);
      window.removeEventListener('offline', handleOffline);
      clearInterval(heartbeatTimer);
      clearInterval(confirmTimerRef.current);
    };
  }, []);

  const startConfirmCountdown = () => {
    clearInterval(confirmTimerRef.current);
    let c = 3;
    setConfirmCountdown(c);
    confirmTimerRef.current = setInterval(() => {
      c--;
      setConfirmCountdown(c);
      if (c <= 0) {
        clearInterval(confirmTimerRef.current);
      }
    }, 1000);
  };

  const handleWSMessage = (data: any) => {
    switch (data.type) {
      case 'auth_success':
        setIsGuestSession(!!data.isGuest);
        break;
      case 'user_status_sync':
        break;
      case 'match_status':
        setMatchStatusText(data.message);
        break;
      case 'match_proposed':
        setOpponentName(data.opponent);
        setOpponentScore(data.opponentScore !== undefined ? data.opponentScore : 1000);
        setBattleState('confirming');
        setConfirmProgress({ confirmedCount: 1, totalCount: 2 });
        startConfirmCountdown();
        wsRef.current?.send(JSON.stringify({
          type: 'match_confirm',
          proposalId: data.proposalId,
        }));
        break;
      case 'match_confirm_progress':
        setConfirmProgress({
          confirmedCount: data.confirmedCount,
          totalCount: data.totalCount,
        });
        break;
      case 'match_proposal_failed':
        clearInterval(confirmTimerRef.current);
        showToast(data.message || '对方网络中断或未在 3 秒内确认，已为您恢复优先排队...', 'warning');
        setBattleState('matching');
        setMatchStatusText('正在为您优先重新匹配对手...');
        break;
      case 'match_timeout':
        clearInterval(confirmTimerRef.current);
        showToast(data.message || '信号确认超时，已退出匹配', 'error');
        setBattleState('idle');
        break;
      case 'room_created':
        setCurrentRoom(data.room);
        setDifficulty(data.room.difficulty);
        setBattleState('in_room');
        setLastBattleRoomCode(data.room.code);
        showToast(`房间创建成功！房间号：${data.room.code}`, 'success');
        break;
      case 'room_joined':
        setCurrentRoom(data.room);
        setDifficulty(data.room.difficulty);
        setBattleState('in_room');
        setLastBattleRoomCode(data.room.code);
        showToast(`成功进入房间 ${data.room.code}`, 'success');
        break;
      case 'room_update':
        setCurrentRoom(data.room);
        setDifficulty(data.room.difficulty);
        break;
      case 'room_left':
        setCurrentRoom(null);
        if (battleStateRef.current === 'in_room') {
          setBattleState('idle');
        }
        showToast(data.message || '已离开房间', 'info');
        break;
      case 'room_error':
        showToast(data.message || '房间操作失败', 'error');
        break;
      case 'room_notice':
        showToast(data.message || '房间提示', 'info');
        break;
      case 'public_rooms_update':
        setPublicRooms(data.rooms || []);
        setIsLoadingPublicRooms(false);
        break;
      case 'room_invitation_received':
        setIncomingInvitation({
          fromUserId: data.fromUserId,
          fromUsername: data.fromUsername,
          roomCode: data.roomCode,
          difficultyLabel: data.difficultyLabel,
        });
        break;
      case 'room_invite_sent':
        showToast(data.message || '邀请已送出', 'success');
        break;
      case 'match_found':
        clearInterval(confirmTimerRef.current);
        setBattleId(data.battleId);
        setOpponentName(data.opponent);
        setOpponentScore(data.opponentScore !== undefined ? data.opponentScore : 1000);
        setQuestions(data.questions || []);
        setMyScore(0);
        setCurrentQIndex(0);
        if (data.roomCode) {
          setLastBattleRoomCode(data.roomCode);
        }
        setBattleState('countdown');
        startPreBattleCountdown(data.battleId);
        break;
      case 'battle_start':
        setBattleState('playing');
        break;
      case 'question_start':
        if (data.deadline) {
          deadlineRef.current = data.deadline;
          setupQuestionTimer(data.deadline);
        }
        break;
      case 'answer_result':
        setIsVerifying(false);
        setQResult(data);
        if (data.totalScore !== undefined) {
          setMyScore(data.totalScore);
        }
        if (data.status === 'expired' || data.status === 'timeout') {
          showToast(data.message || '答题超时，本题作答无效', 'error');
        } else if (data.isCorrect) {
          showToast(`回答正确！+${data.scoreAwarded}分${data.bonus ? ` (速度奖励+${data.bonus}分)` : ''}`, 'success');
        } else {
          showToast('回答错误', 'warning');
        }
        if (currentUser && !isGuestSession && !data.isCorrect) {
          const curQ = questions[data.questionIndex];
          if (curQ) {
            fetch('/api/error-bank', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                questionId: curQ.id,
                userAnswer: selectedAnswer || 'TIMEOUT',
              }),
            }).catch(() => {});
          }
        }
        setTimeout(() => {
          if (data.questionIndex + 1 < questions.length) {
            setCurrentQIndex(data.questionIndex + 1);
            setSelectedAnswer(null);
            setIsAnswerSubmitted(false);
            setQResult(null);
          }
        }, 2000);
        break;
      case 'battle_update':
        if (data.playerId !== (currentUser?.id || 'me')) {
          setOpponentScore(data.score);
        }
        break;
      case 'opponent_disconnected':
        showToast(data.message || '对手网络中断，等待重连中（30s）...', 'warning');
        break;
      case 'opponent_reconnected':
        showToast(data.message || '对手已恢复连接！', 'success');
        break;
      case 'battle_reconnected':
        showToast('已恢复对战状态！', 'success');
        setBattleId(data.battleId);
        setDifficulty(data.difficulty);
        setQuestions(data.questions);
        setCurrentQIndex(data.currentQIndex);
        if (data.scores) {
          setMyScore(data.scores[currentUser?.id || 'me'] || 0);
          const oppId = Object.keys(data.scores).find((id) => id !== (currentUser?.id || 'me'));
          if (oppId) setOpponentScore(data.scores[oppId]);
        }
        setBattleState('playing');
        setupQuestionTimer(data.deadline);
        break;
      case 'battle_end':
        clearInterval(timerIntervalRef.current);
        setBattleResult(data);
        if (data.roomCode) {
          setLastBattleRoomCode(data.roomCode);
        }
        setBattleState('finished');
        break;
    }
  };

  const startPreBattleCountdown = (bId: string) => {
    let c = 3;
    setCountdown(c);
    const interval = setInterval(() => {
      c--;
      setCountdown(c);
      if (c <= 0) {
        clearInterval(interval);
        wsRef.current?.send(JSON.stringify({ type: 'battle_ready', battleId: bId }));
      }
    }, 1000);
  };

  const setupQuestionTimer = (deadlineMs?: number) => {
    clearInterval(timerIntervalRef.current);
    const totalSec = TIME_LIMIT_SECONDS[difficulty];
    setSelectedAnswer(null);
    setIsAnswerSubmitted(false);
    setIsVerifying(false);
    setQResult(null);

    if (deadlineMs) {
      const initialLeft = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setTimeLeft(initialLeft);
      timerIntervalRef.current = setInterval(() => {
        const nowLeft = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
        setTimeLeft(nowLeft);
        if (nowLeft <= 0) {
          clearInterval(timerIntervalRef.current);
          handleTimeout();
        }
      }, 500);
    } else {
      setTimeLeft(totalSec);
      let left = totalSec;
      timerIntervalRef.current = setInterval(() => {
        left--;
        setTimeLeft(left);
        if (left <= 0) {
          clearInterval(timerIntervalRef.current);
          handleTimeout();
        }
      }, 1000);
    }
  };

  const handleTimeout = () => {
    if (!isAnswerSubmitted) {
      submitAnswer('TIMEOUT');
    }
  };

  const handleStartMatch = () => {
    initWS();
    setBattleState('matching');
    setMatchStatusText(isGuestSession ? '正在加入匿名匹配队列...' : '正在加入排位匹配队列...');

    setTimeout(() => {
      wsRef.current?.send(JSON.stringify({ type: 'match_join', difficulty }));
    }, 300);
  };

  const handleCancelMatch = () => {
    wsRef.current?.send(JSON.stringify({ type: 'match_cancel' }));
    setBattleState('idle');
  };

  // 房间操作方法
  const handleCreateRoom = (diff = difficulty, isPub = createIsPublic) => {
    initWS();
    wsRef.current?.send(JSON.stringify({
      type: 'room_create',
      difficulty: diff,
      isPublic: isPub,
    }));
  };

  const handleJoinRoom = (code: string) => {
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      showToast('请输入 6 位纯数字房间号', 'error');
      return;
    }
    initWS();
    wsRef.current?.send(JSON.stringify({
      type: 'room_join',
      roomCode: cleanCode,
    }));
  };

  const handleLeaveRoom = () => {
    wsRef.current?.send(JSON.stringify({ type: 'room_leave' }));
    setCurrentRoom(null);
    setBattleState('idle');
  };

  const handleToggleReady = () => {
    wsRef.current?.send(JSON.stringify({ type: 'room_ready' }));
  };

  const handleStartRoomBattle = () => {
    if (!currentRoom || currentRoom.players.length < 2) {
      showToast('房间人数不足 2 人，请等待对手加入', 'warning');
      return;
    }
    wsRef.current?.send(JSON.stringify({ type: 'room_start' }));
  };

  const handleAddBotToRoom = () => {
    wsRef.current?.send(JSON.stringify({ type: 'room_add_bot' }));
    showToast('已召唤 AI 陪练加入房间', 'info');
  };

  const handleQuickJoinPublic = () => {
    initWS();
    wsRef.current?.send(JSON.stringify({
      type: 'room_quick_join',
      difficulty,
    }));
  };

  const handleRefreshPublicRooms = () => {
    setIsLoadingPublicRooms(true);
    initWS();
    wsRef.current?.send(JSON.stringify({ type: 'room_list' }));
  };

  const handleOpenInviteModal = async () => {
    setIsInviteModalOpen(true);
    try {
      const res = await fetch('/api/friends');
      if (res.ok) {
        const data = await res.json();
        setFriendsList(data || []);
      }
    } catch {
      showToast('获取好友列表失败', 'error');
    }
  };

  const handleSendInviteToFriend = (friendId: string) => {
    if (!currentRoom) return;
    wsRef.current?.send(JSON.stringify({
      type: 'room_invite',
      toUserId: friendId,
      roomCode: currentRoom.code,
    }));
    setInvitedFriendIds((prev) => [...prev, friendId]);
  };

  const handleAcceptInvitation = (roomCode: string) => {
    setIncomingInvitation(null);
    setMode('room');
    handleJoinRoom(roomCode);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    showToast(`房间号 ${code} 已复制到剪贴板`, 'success');
  };

  const handleCopyInviteLink = (code: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/?room=${code}`;
    navigator.clipboard.writeText(link);
    showToast('双人 PK 邀请链接已复制！发送给好友即可直接进入房间', 'success');
  };

  const handleStartSolo = async () => {
    try {
      const res = await fetch(`/api/questions?difficulty=${difficulty}&limit=5`);
      const data = await res.json();
      if (!data.items || data.items.length === 0) {
        showToast('题库暂无该难度题目', 'error');
        return;
      }
      setQuestions(data.items);
      setBattleId(`solo_${Date.now()}`);
      setOpponentName('标准参考');
      setMyScore(0);
      setOpponentScore('--');
      setCurrentQIndex(0);
      setBattleState('playing');
      setupQuestionTimer();
    } catch {
      showToast('获取练习题失败', 'error');
    }
  };

  const submitAnswer = async (ans: string) => {
    if (isAnswerSubmitted) return;
    setIsAnswerSubmitted(true);
    setSelectedAnswer(ans);
    clearInterval(timerIntervalRef.current);

    const currentQ = questions[currentQIndex];

    if (mode === 'pk' || mode === 'room') {
      setIsVerifying(true);
      wsRef.current?.send(JSON.stringify({
        type: 'submit_answer',
        battleId,
        questionIndex: currentQIndex,
        answer: ans,
      }));
    } else {
      // 单人练习模式
      const isCorrect = ans.trim().toUpperCase() === (currentQ?.answer || '').trim().toUpperCase();
      const base = difficulty === 'hard' ? 200 : difficulty === 'medium' ? 150 : 100;
      const award = isCorrect ? base : 0;
      setMyScore((prev) => prev + award);
      setQResult({
        correctAnswer: currentQ?.answer,
        analysis: currentQ?.analysis,
        isCorrect,
        scoreAwarded: award,
        status: 'ok',
      });

      if (currentUser && !isGuestSession && !isCorrect) {
        try {
          await fetch('/api/error-bank', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              questionId: currentQ?.id,
              userAnswer: ans,
            }),
          });
        } catch {}
      }

      setTimeout(() => {
        if (currentQIndex + 1 < questions.length) {
          setCurrentQIndex((prev) => prev + 1);
          setupQuestionTimer();
        } else {
          setBattleResult({
            result: {
              winner: currentUser?.id || 'me',
              scores: { [currentUser?.id || 'me']: myScore + award },
            },
            isGuest: isGuestSession,
            scoreDiff: 0,
          });
          setBattleState('finished');
        }
      }, 2000);
    }
  };

  const currentQ = questions[currentQIndex];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      {/* 实时收到的好友邀请弹窗通知 */}
      {incomingInvitation && (
        <div className="p-4 bg-black text-white rounded-xl shadow-lg border border-gray-800 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <span>收到双人 PK 对战邀请</span>
                <span className="px-2 py-0.5 bg-white/20 text-xs rounded font-mono">
                  房号: {incomingInvitation.roomCode}
                </span>
              </div>
              <div className="text-xs text-gray-300 mt-0.5">
                玩家 <span className="text-white font-medium">{incomingInvitation.fromUsername}</span> 邀请你进行{' '}
                {incomingInvitation.difficultyLabel}难度 2 人对决！
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => handleAcceptInvitation(incomingInvitation.roomCode)}
              className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-white text-black hover:bg-gray-100 text-xs font-semibold transition"
            >
              立即应战
            </button>
            <button
              onClick={() => setIncomingInvitation(null)}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-gray-300 transition"
            >
              稍后
            </button>
          </div>
        </div>
      )}

      {/* 状态 1: 空闲主面板 */}
      {battleState === 'idle' && (
        <div className="space-y-4">
          {/* 会话状态提示条 */}
          {isGuestSession ? (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  当前为<strong>匿名会话</strong>：可直接输入 6 位房间号进入 2 人 PK，或进入公共房间畅玩。登录后还可开启全服天梯积分与错题本。
                </span>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1 font-semibold text-black underline shrink-0 hover:opacity-80"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>去登录开启排位</span>
              </Link>
            </div>
          ) : (
            <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg flex items-center justify-between text-xs text-gray-700">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-green-600 shrink-0" />
                <span>
                  已登录账号：<strong>{currentUser.username}</strong> · 天梯积分 <strong>{currentUser.score}</strong> · 支持一键邀请好友 PK
                </span>
              </div>
            </div>
          )}

          {/* 模式选择主卡片 */}
          <div className="bg-white p-6 rounded-lg border border-gray-200 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <h1 className="text-lg font-bold text-gray-900">
                  {mode === 'pk' ? '天梯排位匹配' : mode === 'room' ? '房间对战 (好友/公共)' : '单人做题练习'}
                </h1>
                <p className="text-xs text-gray-500 mt-0.5">
                  {mode === 'pk'
                    ? '全服随机匹配实力相当的对手进行 2 人即时抢答'
                    : mode === 'room'
                    ? '输入 6 位房间号快速进入 2 人 PK，也可进入公共房间或邀请好友'
                    : '针对薄弱题型与知识点进行个人计时练习'}
                </p>
              </div>

              {/* 模式切换 3 大 Tabs */}
              <div className="inline-flex p-1 bg-gray-100 rounded-lg shrink-0">
                <button
                  onClick={() => setMode('pk')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                    mode === 'pk' ? 'bg-white text-gray-900 shadow-sm font-semibold' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {isGuestSession ? '匿名 PK 匹配' : '排位对战'}
                </button>
                <button
                  onClick={() => {
                    setMode('room');
                    handleRefreshPublicRooms();
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 ${
                    mode === 'room' ? 'bg-white text-gray-900 shadow-sm font-semibold' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 text-black" />
                  <span>房间对战 (2人PK)</span>
                </button>
                <button
                  onClick={() => setMode('solo')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                    mode === 'solo' ? 'bg-white text-gray-900 shadow-sm font-semibold' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  单人练习
                </button>
              </div>
            </div>

            {/* TAB 1: 房间对战专区 (输入 6 位房间号 / 公共房间 / 创建房间) */}
            {mode === 'room' && (
              <div className="space-y-6">
                {/* 1. 输入 6 位房间号进入对战 */}
                <div className="bg-gradient-to-br from-gray-50 to-white p-5 rounded-lg border border-gray-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-gray-700" />
                      <span>通过 6 位房间号直接加入 2 人 PK</span>
                    </label>
                    <span className="text-[11px] text-gray-400">输入好友分享的 6 位数字</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={inputRoomCode}
                      onChange={(e) => setInputRoomCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="输入 6 位房间号 (如 839201)"
                      className="flex-1 px-4 py-2.5 rounded-md border border-gray-300 text-sm font-mono tracking-widest text-center font-bold focus:outline-none focus:border-black transition"
                    />
                    <button
                      onClick={() => handleJoinRoom(inputRoomCode)}
                      disabled={inputRoomCode.length !== 6}
                      className="px-6 py-2.5 bg-black hover:bg-gray-800 disabled:opacity-40 text-white rounded-md text-xs font-semibold transition shrink-0"
                    >
                      进入房间
                    </button>
                  </div>
                </div>

                {/* 2. 进入公共房间大厅 */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-600" />
                      <span className="text-xs font-bold text-gray-900">公共房间大厅 (开放对决)</span>
                      <span className="text-[11px] text-gray-400">({publicRooms.length} 个房间等待中)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleRefreshPublicRooms}
                        disabled={isLoadingPublicRooms}
                        className="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-black py-1 px-2 rounded hover:bg-gray-100 transition"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingPublicRooms ? 'animate-spin' : ''}`} />
                        <span>刷新列表</span>
                      </button>
                      <button
                        onClick={handleQuickJoinPublic}
                        className="px-3 py-1 bg-black hover:bg-gray-800 text-white text-xs font-semibold rounded transition"
                      >
                        一键快速进入公共房间
                      </button>
                    </div>
                  </div>

                  {/* 公共房间列表卡片 */}
                  {publicRooms.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {publicRooms.map((r) => (
                        <div
                          key={r.code}
                          className="p-3.5 rounded-lg border border-gray-200 bg-white hover:border-black transition flex items-center justify-between"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm text-gray-900">#{r.code}</span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-gray-100 font-medium text-gray-700">
                                {r.difficultyLabel}
                              </span>
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              房主：<span className="text-gray-900 font-medium">{r.hostName}</span>
                              <span className="mx-1 text-gray-300">·</span>
                              <span>人数 {r.playerCount}/2</span>
                            </div>
                          </div>
                          <button
                            onClick={() => handleJoinRoom(r.code)}
                            className="px-3 py-1.5 bg-black hover:bg-gray-800 text-white rounded text-xs font-semibold transition"
                          >
                            加入对战
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 bg-gray-50 border border-dashed border-gray-200 rounded-lg text-center space-y-2">
                      <div className="text-xs text-gray-500">当前暂无空闲公共房间，点击上方【一键快速进入】或下方【创建房间】即可等待对手！</div>
                    </div>
                  )}
                </div>

                {/* 3. 创建全新房间 */}
                <div className="pt-4 border-t border-gray-100 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-black" />
                      <span>创建全新的 2 人对局房间</span>
                    </h3>
                    {/* 公开/私密切换 */}
                    <div className="flex items-center gap-3 text-xs">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="roomVisibility"
                          checked={createIsPublic}
                          onChange={() => setCreateIsPublic(true)}
                          className="accent-black"
                        />
                        <span>🌐 公开房间 (公共大厅可见)</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="roomVisibility"
                          checked={!createIsPublic}
                          onChange={() => setCreateIsPublic(false)}
                          className="accent-black"
                        />
                        <span>🔒 私密房间 (仅限邀请/房号)</span>
                      </label>
                    </div>
                  </div>

                  {/* 难度选择 */}
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: 'easy', label: '简单', time: '3分钟/题' },
                      { id: 'medium', label: '中等', time: '5分钟/题' },
                      { id: 'hard', label: '困难', time: '10分钟/题' },
                    ].map((item) => {
                      const isSelected = difficulty === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => setDifficulty(item.id as Difficulty)}
                          className={`py-2.5 px-3 rounded border text-left transition ${
                            isSelected
                              ? 'border-black bg-gray-50 text-gray-900 font-semibold'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{item.label}</div>
                          <div className="text-[11px] text-gray-400 mt-0.5">{item.time}</div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    onClick={() => handleCreateRoom(difficulty, createIsPublic)}
                    className="w-full py-3 rounded-lg bg-black hover:bg-gray-800 text-white font-medium text-xs transition flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>立即创建房间并获取 6 位房间号</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2 & 3: 标准排位匹配或单人练习 */}
            {mode !== 'room' && (
              <div className="space-y-6">
                {/* 难度梯度选择 */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-gray-700">试题难度梯度</label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: 'easy', label: '简单', time: '3分钟/题' },
                      { id: 'medium', label: '中等', time: '5分钟/题' },
                      { id: 'hard', label: '困难', time: '10分钟/题' },
                    ].map((item) => {
                      const isSelected = difficulty === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => setDifficulty(item.id as Difficulty)}
                          className={`py-3 px-4 rounded border text-left transition ${
                            isSelected
                              ? 'border-black bg-gray-50 text-gray-900 font-semibold'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          <div className="text-sm">{item.label}</div>
                          <div className="text-xs text-gray-400 mt-0.5">{item.time}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 开始动作按钮 */}
                <div>
                  <button
                    onClick={mode === 'pk' ? handleStartMatch : handleStartSolo}
                    className="w-full py-3 rounded bg-black hover:bg-gray-800 text-white font-medium text-sm transition"
                  >
                    {mode === 'pk'
                      ? isGuestSession ? '开始匿名对战匹配' : '开始天梯排位匹配'
                      : '开始单人做题练习'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 状态 1.5: 房间等待大厅 (2 人 PK 席位与邀请控制台) */}
      {battleState === 'in_room' && currentRoom && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 sm:p-8 space-y-6 shadow-sm">
          {/* 房间顶部状态栏 */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800">
                  {currentRoom.difficultyLabel}难度
                </span>
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700">
                  {currentRoom.isPublic ? '🌐 公开房间' : '🔒 私密房间'}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div className="text-xs text-gray-500">6 位房间号：</div>
                <div className="font-mono text-2xl font-bold tracking-widest text-black">
                  {currentRoom.code}
                </div>
                <button
                  onClick={() => handleCopyCode(currentRoom.code)}
                  title="复制房间号"
                  className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-black transition"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleCopyInviteLink(currentRoom.code)}
                  title="复制邀请链接"
                  className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-black transition"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleLeaveRoom}
                className="px-3.5 py-1.5 rounded border border-gray-300 hover:bg-gray-50 text-xs font-medium text-gray-700 transition"
              >
                离开房间
              </button>
            </div>
          </div>

          {/* 2 人 PK 席位展示 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 席位 1: 房主 */}
            {(() => {
              const hostPlayer = currentRoom.players.find((p: any) => p.isHost) || currentRoom.players[0];
              const isMe = hostPlayer?.userId === (currentUser?.id || 'guest');
              return (
                <div className="p-5 rounded-lg border-2 border-black bg-gray-50/50 space-y-3 relative">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-black text-white">
                      👑 房主席位
                    </span>
                    <span className="text-xs text-green-700 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>已就绪</span>
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-bold text-gray-900">
                      {hostPlayer?.username || '房主'}
                      {isMe && <span className="text-xs text-gray-500 font-normal ml-1.5">(你)</span>}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      天梯积分: {hostPlayer?.score ?? '--'}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 席位 2: 对手/挑战者 */}
            {(() => {
              const guestPlayer = currentRoom.players.find((p: any) => !p.isHost);
              const isHost = currentRoom.hostId === currentUser?.id;
              const isGuestMe = guestPlayer?.userId === (currentUser?.id || 'guest');

              if (guestPlayer) {
                return (
                  <div className="p-5 rounded-lg border-2 border-black bg-gray-50/50 space-y-3 relative">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-gray-200 text-gray-800">
                        ⚔️ 挑战者席位
                      </span>
                      <span className={`text-xs font-semibold flex items-center gap-1 ${guestPlayer.isReady ? 'text-green-700' : 'text-amber-600'}`}>
                        {guestPlayer.isReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                        <span>{guestPlayer.isReady ? '已准备' : '准备中'}</span>
                      </span>
                    </div>
                    <div>
                      <div className="text-base font-bold text-gray-900">
                        {guestPlayer.username}
                        {isGuestMe && <span className="text-xs text-gray-500 font-normal ml-1.5">(你)</span>}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        天梯积分: {guestPlayer.score ?? '--'}
                      </div>
                    </div>
                  </div>
                );
              }

              // 对手席位空闲
              return (
                <div className="p-5 rounded-lg border-2 border-dashed border-gray-300 bg-white flex flex-col items-center justify-center text-center space-y-3 min-h-[140px]">
                  <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-400">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-gray-700">等待对手加入...</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">好友输入房间号 {currentRoom.code} 即可进入</div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={handleOpenInviteModal}
                      className="px-3 py-1.5 rounded bg-black hover:bg-gray-800 text-white text-xs font-medium transition flex items-center gap-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>邀请好友 PK</span>
                    </button>
                    {isHost && (
                      <button
                        onClick={handleAddBotToRoom}
                        className="px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-medium transition flex items-center gap-1"
                      >
                        <Bot className="w-3.5 h-3.5 text-gray-600" />
                        <span>召唤 AI 陪练</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 房主与对手动作控制栏 */}
          <div className="pt-2">
            {currentRoom.hostId === (currentUser?.id || currentRoom.players[0]?.userId) ? (
              <button
                onClick={handleStartRoomBattle}
                disabled={currentRoom.players.length < 2}
                className="w-full py-3.5 rounded-lg bg-black hover:bg-gray-800 disabled:opacity-40 text-white font-bold text-sm transition flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>
                  {currentRoom.players.length >= 2 ? '开始 2 人对战 (PK)' : '等待第 2 位玩家加入即可开战'}
                </span>
              </button>
            ) : (
              <button
                onClick={handleToggleReady}
                className="w-full py-3.5 rounded-lg bg-black hover:bg-gray-800 text-white font-bold text-sm transition"
              >
                {currentRoom.players.find((p: any) => p.userId === currentUser?.id)?.isReady ? '取消准备' : '立即准备'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 好友邀请弹窗组件 */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-gray-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-black" />
                <span>邀请在线好友进行 2 人 PK</span>
              </h3>
              <button
                onClick={() => setIsInviteModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-black transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2">
              {friendsList.length > 0 ? (
                friendsList.map((f) => {
                  const isInvited = invitedFriendIds.includes(f.id);
                  return (
                    <div
                      key={f.id}
                      className="p-3 rounded-lg border border-gray-200 flex items-center justify-between hover:border-gray-300 transition"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-gray-900">{f.username}</span>
                          <span className={`inline-block w-2 h-2 rounded-full ${f.isOnline ? 'bg-green-500' : 'bg-gray-300'}`} />
                          <span className="text-[11px] text-gray-400">{f.isOnline ? '在线' : '离线'}</span>
                        </div>
                        <div className="text-[11px] text-gray-500 mt-0.5">积分: {f.score}</div>
                      </div>
                      <button
                        onClick={() => handleSendInviteToFriend(f.id)}
                        disabled={isInvited}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition ${
                          isInvited
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-black text-white hover:bg-gray-800'
                        }`}
                      >
                        {isInvited ? '已发送邀请' : '邀请对战'}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-xs text-gray-400 space-y-2">
                  <p>暂无好友数据。你可以前往【好友私聊】页面结识好友，或直接复制 6 位房间号分享！</p>
                  <Link href="/social" className="text-black font-semibold underline inline-block">
                    去好友中心添加好友
                  </Link>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-gray-100 flex justify-end">
              <button
                onClick={() => setIsInviteModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium rounded transition"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 状态 2: 正在排位匹配中 */}
      {battleState === 'matching' && (
        <div className="bg-white rounded-lg p-10 text-center border border-gray-200 max-w-sm mx-auto space-y-4">
          <div className="w-8 h-8 border-2 border-black border-t-transparent rounded-full animate-spin mx-auto" />
          <div>
            <div className="text-sm font-semibold text-gray-900">{matchStatusText || '正在寻找对手...'}</div>
            <div className="text-xs text-gray-400 mt-1">
              {isGuestSession ? '当前为匿名队列，不扣除/增加天梯积分' : '若无同段位玩家将自动接入陪练系统'}
            </div>
          </div>
          <button
            onClick={handleCancelMatch}
            className="px-4 py-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs transition"
          >
            取消
          </button>
        </div>
      )}

      {/* 状态 2.5: 撮合成功，3 秒双向信号确认 */}
      {battleState === 'confirming' && (
        <div className="bg-white rounded-lg p-8 text-center border border-gray-200 max-w-sm mx-auto space-y-5 shadow-sm">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-green-50 text-green-700 text-xs font-semibold rounded-full border border-green-200">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span>匹配成功 · 握手确认中</span>
          </div>

          <div>
            <div className="text-xs text-gray-400">对手信息</div>
            <div className="text-base font-bold text-gray-900 mt-0.5">{opponentName}</div>
            <div className="text-xs text-gray-500 mt-0.5">积分: {opponentScore}</div>
          </div>

          <div className="py-2">
            <div className="text-4xl font-mono font-bold text-gray-900">{confirmCountdown}s</div>
            <div className="text-xs text-gray-400 mt-1">双向信号同步检测倒计时</div>
          </div>

          {/* 确认进度指示器 */}
          <div className="bg-gray-50 p-3 rounded-md border border-gray-100 text-xs text-gray-600 space-y-1.5">
            <div className="flex justify-between items-center font-medium">
              <span>网络信号握手</span>
              <span className="font-mono text-black font-semibold">
                {confirmProgress.confirmedCount} / {confirmProgress.totalCount} 已确认
              </span>
            </div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-black h-full transition-all duration-300"
                style={{ width: `${(confirmProgress.confirmedCount / confirmProgress.totalCount) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-gray-400 pt-0.5">
              任一方网络中断或 3 秒内未响应将自动熔断退出
            </div>
          </div>
        </div>
      )}

      {/* 状态 3: 准备倒计时 */}
      {battleState === 'countdown' && (
        <div className="bg-white rounded-lg p-10 text-center border border-gray-200 max-w-sm mx-auto space-y-4">
          <div className="text-xs text-gray-500 uppercase tracking-widest">
            {mode === 'room' ? 'ROOM 2-PLAYER PK' : isGuestSession ? 'ANONYMOUS MATCH' : 'RANKED MATCH'}
          </div>
          <div className="text-sm font-semibold text-gray-900">
            {currentUser?.username || '你 (匿名)'} VS {opponentName}
          </div>
          <div className="text-5xl font-mono font-bold text-gray-900">{countdown}</div>
        </div>
      )}

      {/* 状态 4: 作答卡片组件 */}
      {battleState === 'playing' && currentQ && (
        <div className="space-y-4">
          {/* 顶部计分与进度组件 */}
          <div className="bg-white p-4 rounded-lg border border-gray-200 flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-gray-900">
                {currentUser?.username || '你 (匿名)'}:
              </span>
              <span className="font-mono font-bold text-gray-900">{myScore}分</span>
            </div>

            <div className="text-xs text-gray-500 font-medium">
              第 {currentQIndex + 1} / {questions.length} 题
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">倒计时:</span>
              <span className={`font-mono font-bold ${timeLeft <= 30 ? 'text-red-600 animate-pulse' : 'text-gray-900'}`}>
                {formatTimer(timeLeft)}
              </span>
            </div>

            {(mode === 'pk' || mode === 'room') && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">{opponentName}:</span>
                <span className="font-mono font-bold text-gray-900">{opponentScore}分</span>
              </div>
            )}
          </div>

          {/* 试题核心卡片 */}
          <div className="bg-white p-6 sm:p-8 rounded-lg border border-gray-200 space-y-6">
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                {currentQ.difficulty === 'easy' ? '简单 (3min)' : currentQ.difficulty === 'medium' ? '中等 (5min)' : '困难 (10min)'}
              </span>
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                {currentQ.type === 'choice' ? '单选题' : currentQ.type === 'multi' ? '多选题' : '填空题'}
              </span>
              <span className="text-gray-500 font-medium">{currentQ.title}</span>
            </div>

            <div className="text-gray-900 text-base leading-relaxed">
              <MathView content={currentQ.content} />
            </div>

            {/* 选项组 */}
            {currentQ.options && currentQ.options.length > 0 && (
              <div className="space-y-2 pt-2">
                {currentQ.options.map((opt: string, idx: number) => {
                  const letter = String.fromCharCode(65 + idx);
                  const isSelected = selectedAnswer === letter;
                  const correctLetter = qResult?.correctAnswer?.toUpperCase();
                  const isOptionCorrect = correctLetter ? letter === correctLetter : false;

                  let borderClass = 'border-gray-200 hover:border-gray-400 bg-white';
                  if (isAnswerSubmitted) {
                    if (isVerifying) {
                      borderClass = isSelected
                        ? 'border-black bg-gray-50 font-medium'
                        : 'border-gray-200 bg-white opacity-60';
                    } else if (qResult) {
                      if (isOptionCorrect) {
                        borderClass = 'border-green-600 bg-green-50 text-green-900 font-semibold';
                      } else if (isSelected && !isOptionCorrect) {
                        borderClass = 'border-red-500 bg-red-50 text-red-900';
                      } else {
                        borderClass = 'border-gray-200 bg-white opacity-40';
                      }
                    }
                  }

                  return (
                    <button
                      key={idx}
                      disabled={isAnswerSubmitted}
                      onClick={() => submitAnswer(letter)}
                      className={`w-full p-3.5 rounded border text-left flex items-start gap-3 transition ${borderClass}`}
                    >
                      <span className="w-6 h-6 rounded bg-gray-100 text-gray-800 text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                        {letter}
                      </span>
                      <MathView content={opt} className="flex-1 text-sm pt-0.5" />
                    </button>
                  );
                })}
              </div>
            )}

            {/* 正在进行服务端权威防作弊校验 */}
            {isAnswerSubmitted && isVerifying && (
              <div className="p-3 rounded bg-gray-50 border border-gray-200 text-xs text-gray-600 flex items-center justify-center gap-2">
                <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                <span>正在进行服务端权威时钟与作答安全校验...</span>
              </div>
            )}

            {/* 提交后由服务端返回的权威解析推导 */}
            {isAnswerSubmitted && !isVerifying && qResult?.analysis && (
              <div className="p-4 rounded bg-gray-50 border border-gray-200 text-xs text-gray-700 space-y-2">
                <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                  <div className="font-semibold text-gray-900 flex items-center gap-2">
                    <span>权威参考答案：</span>
                    <span className="font-mono text-green-700 font-bold text-sm">{qResult.correctAnswer}</span>
                  </div>
                  {qResult.status === 'expired' && (
                    <span className="text-red-600 font-semibold">⚠️ 答题超时，本题作答无效</span>
                  )}
                  {qResult.bonus !== undefined && qResult.bonus > 0 && (
                    <span className="text-amber-700 font-medium">⚡ 速度加成 +{qResult.bonus}分</span>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="font-medium text-gray-800">解题步骤与公式推导：</div>
                  <MathView content={qResult.analysis} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 状态 5: 结算组件 */}
      {battleState === 'finished' && (
        <div className="bg-white rounded-lg p-8 border border-gray-200 max-w-md mx-auto space-y-6 text-center">
          <div>
            <h2 className="text-xl font-bold text-gray-900">作答结束</h2>
            <p className="text-xs text-gray-500 mt-1">
              {mode === 'room'
                ? '双人房间 PK 战绩公布'
                : isGuestSession
                ? '匿名对战统计（不计天梯排位分）'
                : '天梯排位结算已完成'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 p-4 bg-gray-50 rounded border border-gray-200 text-left">
            <div>
              <div className="text-xs text-gray-500">你的总得分</div>
              <div className="text-2xl font-mono font-bold text-gray-900">{myScore}</div>
            </div>
            {mode === 'pk' || mode === 'room' ? (
              <div>
                <div className="text-xs text-gray-500">对手得分 ({opponentName})</div>
                <div className="text-2xl font-mono font-bold text-gray-900">{opponentScore}</div>
              </div>
            ) : (
              <div>
                <div className="text-xs text-gray-500">模式</div>
                <div className="text-sm font-medium text-gray-900 mt-1">单人自测练习</div>
              </div>
            )}
          </div>

          {/* 匿名模式下引导登录 */}
          {isGuestSession ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 text-left">
              登录账号可正式开启天梯积分排位、自动记录做错题目并保存到个人错题本。
            </div>
          ) : (
            battleResult?.scoreDiff !== undefined && mode === 'pk' && (
              <div className="text-xs text-gray-600">
                天梯积分变动：
                <span className={`font-bold font-mono ml-1 ${battleResult.scoreDiff > 0 ? 'text-green-600' : battleResult.scoreDiff < 0 ? 'text-red-600' : 'text-gray-800'}`}>
                  {battleResult.scoreDiff > 0 ? `+${battleResult.scoreDiff}` : battleResult.scoreDiff}
                </span>
              </div>
            )
          )}

          <div className="flex gap-2">
            {lastBattleRoomCode && (
              <button
                onClick={() => {
                  setBattleState('in_room');
                  checkUser();
                }}
                className="flex-1 py-2.5 rounded bg-black hover:bg-gray-800 text-white text-xs font-semibold transition"
              >
                返回房间再战
              </button>
            )}
            <button
              onClick={() => {
                setBattleState('idle');
                checkUser();
              }}
              className="flex-1 py-2.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-medium transition"
            >
              退出大厅
            </button>
            {isGuestSession ? (
              <Link
                href="/login"
                className="flex-1 py-2.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-medium transition text-center"
              >
                去登录账号
              </Link>
            ) : (
              <Link
                href="/error-bank"
                className="flex-1 py-2.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-medium transition text-center"
              >
                查看错题本
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
