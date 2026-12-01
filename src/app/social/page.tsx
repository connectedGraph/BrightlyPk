'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Users,
  UserPlus,
  Send,
  MessageSquare,
  Globe,
  Check,
  X,
  Circle,
  ShieldCheck,
  ChevronRight,
  Swords,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useToast } from '@/components/Toast';

export default function SocialPage() {
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState<any>(null);

  // 好友与申请数据
  const [friends, setFriends] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<any | null>(null);
  const [friendMessages, setFriendMessages] = useState<any[]>([]);
  const [friendChatInput, setFriendChatInput] = useState('');
  const [isSendingFriend, setIsSendingFriend] = useState(false);
  const friendChatEndRef = useRef<HTMLDivElement | null>(null);

  // 添加好友表单
  const [targetUsername, setTargetUsername] = useState('');
  const [reqMessage, setReqMessage] = useState('');

  // PK 邀请相关状态
  const [incomingInvitation, setIncomingInvitation] = useState<{
    fromUsername: string;
    roomCode: string;
    difficultyLabel: string;
  } | null>(null);
  const [isPkModalOpen, setIsPkModalOpen] = useState(false);
  const [inviteDifficulty, setInviteDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);

  // WebSocket 实时连接
  const wsRef = useRef<WebSocket | null>(null);

  // 1. 获取当前登录用户
  const fetchCurrentUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      if (data.user) {
        setCurrentUser(data.user);
      }
    } catch {
      // not logged in
    }
  };

  // 2. 获取好友列表及申请
  const fetchSocialData = async () => {
    try {
      const [fRes, rRes] = await Promise.all([
        fetch('/api/friends'),
        fetch('/api/friends/requests'),
      ]);
      if (fRes.ok) {
        const fData = await fRes.json();
        setFriends(fData || []);
        if (fData.length > 0 && !selectedFriend) {
          setSelectedFriend(fData[0]);
        }
      }
      if (rRes.ok) {
        const rData = await rRes.json();
        setRequests(rData || []);
      }
    } catch {
      // not logged in
    }
  };

  // 3. 获取指定好友私聊历史
  const fetchFriendMessages = async (friendId: string) => {
    try {
      const res = await fetch(`/api/chat/${friendId}`);
      if (res.ok) {
        const data = await res.json();
        setFriendMessages(data || []);
      }
    } catch (err) {
      console.error('获取私聊消息失败', err);
    }
  };

  // 滚动到底部
  useEffect(() => {
    if (selectedFriend) {
      friendChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [friendMessages, selectedFriend]);

  // 当选择不同好友时加载私聊记录
  useEffect(() => {
    if (selectedFriend) {
      fetchFriendMessages(selectedFriend.id);
    }
  }, [selectedFriend]);

  // 初始化加载数据
  useEffect(() => {
    fetchCurrentUser();
    fetchSocialData();
  }, []);

  // 4. WebSocket 建立实时监听（个人私聊实时推送与房间邀请监听）
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      if (currentUser?.id) {
        ws.send(JSON.stringify({ type: 'auth', userId: currentUser.id }));
      } else {
        ws.send(JSON.stringify({ type: 'auth', anonymous: true }));
      }
    };

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'private_chat') {
          // 收到对方私聊
          setFriendMessages((prev) => {
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data];
          });
          // 若当前不在该好友聊天窗口，弹 toast 提示
          if (selectedFriend?.id !== data.fromUserId) {
            showToast(`收到来自 ${data.fromUsername || '好友'} 的新私信`, 'info');
          }
        } else if (data.type === 'private_chat_ack') {
          // 我发出的私聊确认
          setFriendMessages((prev) => {
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data];
          });
        } else if (data.type === 'room_invitation_received') {
          // 收到双人 PK 实时邀请
          setIncomingInvitation({
            fromUsername: data.fromUsername,
            roomCode: data.roomCode,
            difficultyLabel: data.difficultyLabel,
          });
        } else if (data.type === 'room_created') {
          // 我创建了房间，立即向当前选中的好友下发邀请并跳转
          if (selectedFriend) {
            ws.send(JSON.stringify({
              type: 'room_invite',
              toUserId: selectedFriend.id,
              roomCode: data.room.code,
            }));
            showToast(`房间创建成功（房号: ${data.room.code}），正在前往房间...`, 'success');
            setTimeout(() => {
              window.location.href = `/?room=${data.room.code}`;
            }, 300);
          }
        }
      } catch (err) {
        console.error('WS parse error', err);
      }
    };

    wsRef.current = ws;

    return () => {
      ws.close();
    };
  }, [currentUser, selectedFriend]);

  // 发送好友私聊消息
  const handleSendFriendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendChatInput.trim() || !selectedFriend || isSendingFriend) return;

    const text = friendChatInput.trim();
    setFriendChatInput('');
    setIsSendingFriend(true);

    try {
      // 优先通过 WebSocket 发送私聊
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'private_chat',
            toUserId: selectedFriend.id,
            message: text,
          })
        );
      } else {
        // Fallback HTTP API
        const res = await fetch(`/api/chat/${selectedFriend.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || '发送失败', 'error');
        } else {
          setFriendMessages((prev) => [...prev, data.message]);
        }
      }
    } catch {
      showToast('发送私聊失败', 'error');
    } finally {
      setIsSendingFriend(false);
    }
  };

  // 发送好友申请
  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUsername.trim()) return;

    try {
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUsername: targetUsername.trim(), message: reqMessage.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '发送好友申请失败', 'error');
        return;
      }
      showToast('好友申请已发送！', 'success');
      setTargetUsername('');
      setReqMessage('');
    } catch {
      showToast('发送失败', 'error');
    }
  };

  // 处理好友申请
  const handleRespondRequest = async (requestId: string, action: 'accept' | 'reject') => {
    try {
      const res = await fetch('/api/friends/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, action }),
      });
      if (res.ok) {
        showToast(action === 'accept' ? '已接受好友申请' : '已拒绝申请', 'info');
        fetchSocialData();
      }
    } catch {
      showToast('操作失败', 'error');
    }
  };

  // 发起双人 PK 邀请
  const handleConfirmPKInvite = () => {
    if (!selectedFriend) return;
    setIsCreatingRoom(true);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'room_create',
        difficulty: inviteDifficulty,
        isPublic: false,
      }));
    } else {
      showToast('网络连接中断，请刷新重试', 'error');
      setIsCreatingRoom(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      {/* 实时收到的双人 PK 邀请通知卡片 */}
      {incomingInvitation && (
        <div className="p-4 bg-black text-white rounded-xl shadow-lg border border-gray-800 flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-sm font-bold flex items-center gap-2">
                <span>收到双人 PK 挑战邀请</span>
                <span className="font-mono bg-white/20 px-2 py-0.5 rounded text-xs">
                  #{incomingInvitation.roomCode}
                </span>
              </div>
              <div className="text-xs text-gray-300 mt-0.5">
                好友 <span className="text-white font-medium">{incomingInvitation.fromUsername}</span> 邀请你切磋{' '}
                {incomingInvitation.difficultyLabel}难度试题！
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Link
              href={`/?room=${incomingInvitation.roomCode}`}
              className="flex-1 sm:flex-none text-center px-4 py-2 rounded-lg bg-white text-black hover:bg-gray-100 text-xs font-bold transition"
            >
              立即应战
            </Link>
            <button
              onClick={() => setIncomingInvitation(null)}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-gray-300 transition"
            >
              稍后
            </button>
          </div>
        </div>
      )}

      {/* 顶部标题栏与跳转世界聊天独立页提示 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200 pb-3 gap-3">
        <div>
          <h1 className="text-lg font-bold text-gray-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-black" />
            <span>好友社交与个人私聊</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            一对一即时私信交流，支持一键发起双人 PK 房间挑战与 Base64 敏感词脱敏
          </p>
        </div>

        <Link
          href="/world-chat"
          className="flex items-center gap-1.5 px-3.5 py-2 bg-black hover:bg-gray-800 text-white rounded-xl text-xs font-semibold shadow-xs transition"
        >
          <Globe className="w-3.5 h-3.5 text-blue-400" />
          <span>前往世界公共聊天大厅</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* 提示信息栏 */}
      <div className="bg-slate-100/80 border border-slate-200/80 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium text-slate-800">私聊安全防护:</span>
          <span>Base64 敏感词库与 DFA 审查算法实时保护中（自动掩码替换 ***）</span>
        </div>
        <div className="text-[11px] text-slate-500">
          <span>共 {friends.length} 位好友</span>
        </div>
      </div>

      {/* 个人私聊布局：左侧好友列表与申请，右侧私聊对话框 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 左侧：添加好友与好友列表 */}
        <div className="space-y-4 lg:col-span-1">
          {/* 添加好友卡片 */}
          <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-xs space-y-2.5">
            <h3 className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-black" />
              <span>添加好友</span>
            </h3>
            <form onSubmit={handleSendRequest} className="space-y-2">
              <input
                type="text"
                placeholder="对方用户名"
                value={targetUsername}
                onChange={(e) => setTargetUsername(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-300 focus:outline-none focus:border-black"
              />
              <input
                type="text"
                placeholder="留言附言 (选填)"
                value={reqMessage}
                onChange={(e) => setReqMessage(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-300 focus:outline-none focus:border-black"
              />
              <button
                type="submit"
                disabled={!targetUsername.trim()}
                className="w-full py-1.5 bg-black hover:bg-gray-800 text-white rounded-lg text-xs font-medium transition disabled:opacity-40"
              >
                发送申请
              </button>
            </form>
          </div>

          {/* 收到的待处理好友申请 */}
          {requests.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2">
              <h4 className="text-xs font-bold text-amber-900">
                待处理申请 ({requests.length})
              </h4>
              <div className="space-y-2">
                {requests.map((r) => (
                  <div
                    key={r.id}
                    className="bg-white p-3 rounded-xl border border-amber-200/60 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{r.fromUsername}</span>
                      {r.message && <p className="text-[11px] text-slate-500 mt-0.5">{r.message}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleRespondRequest(r.id, 'accept')}
                        className="p-1 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition"
                        title="同意"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRespondRequest(r.id, 'reject')}
                        className="p-1 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                        title="拒绝"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 好友列表 */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-2">
            <h3 className="text-xs font-bold text-slate-800">
              我的好友 ({friends.length})
            </h3>
            {friends.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center italic">
                暂无好友，快在上方输入对方用户名添加吧
              </p>
            ) : (
              <div className="space-y-1">
                {friends.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFriend(f)}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs transition ${
                      selectedFriend?.id === f.id
                        ? 'bg-black text-white font-bold'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          f.isOnline ? 'bg-green-500' : 'bg-gray-300'
                        }`}
                      />
                      <span>{f.username}</span>
                    </div>
                    <span
                      className={`text-[10px] ${
                        selectedFriend?.id === f.id ? 'text-gray-300' : 'text-slate-400'
                      }`}
                    >
                      天梯 {f.score}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 右侧：私聊对话框 */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col h-[650px] overflow-hidden">
          {selectedFriend ? (
            <>
              {/* 私聊 Header */}
              <div className="p-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      selectedFriend.isOnline ? 'bg-green-500' : 'bg-gray-300'
                    }`}
                  />
                  <span className="font-bold text-slate-800 text-sm">
                    与 {selectedFriend.username} 的即时私信
                  </span>
                  <span className="text-xs text-slate-400 ml-1">
                    (积分: {selectedFriend.score} · {selectedFriend.isOnline ? '在线' : '离线'})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {/* 发起双人 PK 邀请按钮 */}
                  <button
                    onClick={() => setIsPkModalOpen(true)}
                    className="px-3 py-1.5 bg-black hover:bg-gray-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>邀请双人 PK</span>
                  </button>
                </div>
              </div>

              {/* 消息历史 */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3">
                {friendMessages.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-24 italic">
                    暂无与 {selectedFriend.username} 的聊天记录，发条消息打个招呼吧！
                  </p>
                ) : (
                  friendMessages.map((m) => {
                    const isMe = m.fromUserId !== selectedFriend.id;
                    const match = m.message?.match(/\[(\d{6})\]/);
                    const isInvite = m.message?.includes('【双人PK邀请】') || m.message?.includes('【PK挑战邀请】');

                    return (
                      <div
                        key={m.id || m.timestamp}
                        className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-md px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                            isMe
                              ? 'bg-black text-white rounded-br-xs'
                              : 'bg-slate-100 text-slate-800 rounded-bl-xs border border-slate-200/50'
                          }`}
                        >
                          {isInvite && match ? (
                            <div className="space-y-2 py-1">
                              <div className="flex items-center gap-1.5 font-bold text-xs text-amber-400">
                                <Swords className="w-3.5 h-3.5" />
                                <span>双人 PK 挑战邀请</span>
                              </div>
                              <p className="text-xs opacity-90">{m.message}</p>
                              <Link
                                href={`/?room=${match[1]}`}
                                className="flex items-center justify-center gap-1.5 w-full py-2 px-3 bg-white text-black hover:bg-gray-100 rounded-lg text-xs font-bold transition shadow-sm"
                              >
                                <Play className="w-3 h-3 fill-black" />
                                <span>进入房间 #{match[1]} (2人PK)</span>
                              </Link>
                            </div>
                          ) : (
                            <p>{m.message}</p>
                          )}
                          <span
                            className={`block text-[10px] mt-1 text-right ${
                              isMe ? 'text-gray-400' : 'text-slate-400'
                            }`}
                          >
                            {new Date(m.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={friendChatEndRef} />
              </div>

              {/* 私聊输入框 */}
              <form
                onSubmit={handleSendFriendMessage}
                className="p-3 border-t border-slate-200 flex items-center gap-2 bg-white"
              >
                <input
                  type="text"
                  placeholder={`给 ${selectedFriend.username} 发送私信（支持敏感词脱敏）...`}
                  value={friendChatInput}
                  onChange={(e) => setFriendChatInput(e.target.value)}
                  className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-black"
                />
                <button
                  type="submit"
                  disabled={!friendChatInput.trim() || isSendingFriend}
                  className="p-2.5 bg-black hover:bg-gray-800 text-white rounded-xl disabled:opacity-40 transition"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400 space-y-2">
              <MessageSquare className="w-10 h-10 opacity-20" />
              <p className="text-xs">在左侧选择一位好友开启交流</p>
            </div>
          )}
        </div>
      </div>

      {/* 发起双人 PK 邀请对话框 */}
      {isPkModalOpen && selectedFriend && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-gray-200 max-w-sm w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <Swords className="w-4 h-4 text-black" />
                <span>邀请 {selectedFriend.username} 进行双人 PK</span>
              </h3>
              <button
                onClick={() => setIsPkModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-black transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-semibold text-gray-700">选择试题难度</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'easy', label: '简单', time: '3分钟' },
                  { id: 'medium', label: '中等', time: '5分钟' },
                  { id: 'hard', label: '困难', time: '10分钟' },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setInviteDifficulty(item.id as any)}
                    className={`py-2 px-2.5 rounded border text-center transition ${
                      inviteDifficulty === item.id
                        ? 'border-black bg-gray-50 text-black font-bold'
                        : 'border-gray-200 text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <div className="text-xs">{item.label}</div>
                    <div className="text-[10px] text-gray-400">{item.time}</div>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-gray-400">
                创建房间后系统将生成 6 位房间号并自动发送邀请给 {selectedFriend.username}。
              </p>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                onClick={() => setIsPkModalOpen(false)}
                className="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium rounded-lg transition"
              >
                取消
              </button>
              <button
                onClick={handleConfirmPKInvite}
                disabled={isCreatingRoom}
                className="flex-1 py-2 bg-black hover:bg-gray-800 text-white text-xs font-bold rounded-lg transition disabled:opacity-40"
              >
                {isCreatingRoom ? '正在创建...' : '立即发起邀请'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
