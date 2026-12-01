'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Globe,
  Send,
  ShieldCheck,
  RotateCcw,
  Sparkles,
  Users,
  AlertCircle,
  LogIn,
  Info,
  Swords,
} from 'lucide-react';
import { useToast } from '@/components/Toast';

export default function WorldChatPage() {
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [censorStats, setCensorStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // 1. 获取当前登录用户信息
  const fetchUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      setCurrentUser(data.user || null);
    } catch {
      setCurrentUser(null);
    }
  };

  // 2. 获取审查引擎统计数据
  const fetchCensorStats = async () => {
    try {
      const res = await fetch('/api/audit/stats');
      if (res.ok) {
        const data = await res.json();
        setCensorStats(data);
      }
    } catch {
      // ignore
    }
  };

  // 3. 获取世界频道历史消息
  const fetchMessages = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/chat/world');
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } catch (err) {
      console.error('获取世界聊天失败', err);
    } finally {
      setLoading(false);
    }
  };

  // 滚动到底部
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    fetchUser();
    fetchCensorStats();
    fetchMessages();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // 4. WebSocket 建立实时双向监听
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
        if (data.type === 'world_chat') {
          setMessages((prev) => {
            // 防止重复消息
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data];
          });
        } else if (data.type === 'room_invitation_received') {
          showToast(`收到来自 ${data.fromUsername} 的 PK 对战邀请（房号: ${data.roomCode}）！前往首页加入`, 'info');
        }
      } catch (err) {
        console.error('WS 解析失败', err);
      }
    };

    wsRef.current = ws;

    return () => {
      ws.close();
    };
  }, [currentUser]);

  // 发送消息
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isSending) return;

    if (!currentUser) {
      showToast('请先登录后再参与世界聊天', 'error');
      return;
    }

    const text = input.trim();
    setInput('');
    setIsSending(true);

    try {
      // 优先通过 WebSocket 发送
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'world_chat',
            message: text,
          })
        );
      } else {
        // Fallback HTTP REST API
        const res = await fetch('/api/chat/world', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || '发送失败', 'error');
        } else {
          setMessages((prev) => [...prev, data.message]);
          if (data.audit && !data.audit.passed) {
            showToast('🛡️ 系统提示：消息包含敏感词汇，已自动进行安全脱敏', 'info');
          }
        }
      }
    } catch {
      showToast('发送失败，请稍后重试', 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      {/* 顶部标题栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200 pb-3 gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-black text-white flex items-center justify-center shadow-xs">
            <Globe className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 tracking-tight flex items-center gap-2">
              <span>世界聊天大厅</span>
              <span className="flex items-center gap-1 text-[11px] font-normal text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                全服实时广播
              </span>
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              与全站学者实时探讨题目、交流战术，内置 Base64 开源敏感词库与 DFA 审查脱敏机制
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/social"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:text-black hover:border-gray-300 bg-white transition"
          >
            <Users className="w-3.5 h-3.5" />
            <span>切换至好友私聊</span>
          </Link>
          <button
            onClick={fetchMessages}
            title="刷新聊天记录"
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:text-black hover:bg-gray-50 transition bg-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>刷新</span>
          </button>
        </div>
      </div>

      {/* 主体区域：左侧聊天卡片 + 右侧安全审查说明栏 */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* 聊天消息卡片（占 3 列） */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[680px] overflow-hidden">
          {/* 卡片头部信息栏 */}
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800">公共频道</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500">共 {messages.length} 条发言</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Base64 敏感词实时审查已启用</span>
            </div>
          </div>

          {/* 消息滚动流 */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3.5">
            {loading ? (
              <div className="flex items-center justify-center py-32 text-slate-400 text-xs">
                正在加载世界消息...
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-32 text-slate-400 space-y-2">
                <Globe className="w-12 h-12 opacity-20 text-slate-500" />
                <p className="text-xs">世界频道暂无发言，说出第一句话点亮世界吧！</p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = currentUser && msg.fromUserId === currentUser.id;
                return (
                  <div
                    key={msg.id || msg.timestamp}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    {/* 发言人信息 */}
                    <div className="flex items-center gap-1.5 mb-1 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {msg.fromUsername || '学者'}
                      </span>
                      {isMe && (
                        <span className="bg-blue-100 text-blue-700 font-bold text-[9px] px-1 rounded">
                          我
                        </span>
                      )}
                      <span className="text-slate-400 text-[10px]">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {/* 消息气泡 */}
                    <div
                      className={`max-w-xl px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
                        isMe
                          ? 'bg-black text-white rounded-br-xs'
                          : 'bg-slate-100 text-slate-800 rounded-bl-xs border border-slate-200/60'
                      }`}
                    >
                      <p>{msg.message}</p>
                      {(() => {
                        const match = msg.message?.match(/\[(\d{6})\]|(?:房间号|房号)\s*[:：]?\s*(\d{6})/);
                        const code = match ? (match[1] || match[2]) : null;
                        if (code) {
                          return (
                            <div className="mt-2 pt-1.5 border-t border-current/20">
                              <Link
                                href={`/?room=${code}`}
                                className={`inline-flex items-center gap-1 text-xs font-bold underline transition hover:opacity-80 ${
                                  isMe ? 'text-amber-300' : 'text-blue-600'
                                }`}
                              >
                                <Swords className="w-3.5 h-3.5" />
                                <span>加入 PK 房间 #{code}</span>
                              </Link>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* 底部输入框区域 */}
          <div className="p-3 border-t border-slate-200 bg-white">
            {currentUser ? (
              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="在世界频道发言（支持即时广播，自动进行 Base64 审查脱敏）..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={isSending}
                  className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-black disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isSending}
                  className="px-5 py-2.5 bg-black hover:bg-gray-800 text-white rounded-xl disabled:opacity-40 transition flex items-center gap-1.5 text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>发送</span>
                </button>
              </form>
            ) : (
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <LogIn className="w-4 h-4 text-slate-500" />
                  <span>您当前处于未登录状态，登录后即可参与世界频道畅聊互动</span>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/login"
                    className="px-3 py-1 bg-black text-white rounded-md text-xs font-medium hover:bg-gray-800 transition"
                  >
                    立即登录
                  </Link>
                  <Link
                    href="/register"
                    className="px-3 py-1 border border-gray-300 text-gray-700 rounded-md text-xs font-medium hover:bg-gray-100 transition"
                  >
                    注册账号
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 右侧：安全审查引擎与频道守则（占 1 列） */}
        <div className="space-y-4 lg:col-span-1">
          {/* 安全审查状态卡片 */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>内容安全审查机制</span>
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              为了维护干净、文明的学习竞技生态，BrightlyPK 部署了双重审查脱敏机制：
            </p>
            <div className="space-y-2 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/70 space-y-1">
                <span className="font-semibold text-slate-700 block">1. Base64 编码词库</span>
                <p className="text-[11px] text-slate-500">
                  采用 Base64 加密存储开源违禁词库（已收录 {censorStats?.wordCount || 237} 核心词汇），防止明文泄露与误杀。
                </p>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/70 space-y-1">
                <span className="font-semibold text-slate-700 block">2. 高性能 DFA 算法</span>
                <p className="text-[11px] text-slate-500">
                  前缀树状态机过滤，毫秒级响应，支持智能跳过空格与标点干扰符号防绕过。
                </p>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/70 space-y-1">
                <span className="font-semibold text-slate-700 block">3. 自动脱敏放行</span>
                <p className="text-[11px] text-slate-500">
                  检出的违规字词自动替换为等长星号（***），不中断正常学术交流与探讨。
                </p>
              </div>
            </div>
          </div>

          {/* 社区公约卡片 */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              <span>频道交流公约</span>
            </h3>
            <ul className="text-xs text-slate-500 space-y-1.5 list-disc pl-4 leading-relaxed">
              <li>欢迎探讨高考数学真题与解题技巧</li>
              <li>严禁发布兼职刷单、博彩及引流广告</li>
              <li>文明发言，请勿发表辱骂人身攻击言论</li>
              <li>如需私密交流，可前往好友列表发起一对一私聊</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
