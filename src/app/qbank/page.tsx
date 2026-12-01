'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Search, Filter, Star, Trash2, ChevronDown, ChevronUp, BookOpen, Sparkles } from 'lucide-react';
import { MathView } from '@/components/MathView';
import { useToast } from '@/components/Toast';

export default function QBankPage() {
  const { showToast } = useToast();
  const [questions, setQuestions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [difficulty, setDifficulty] = useState('all');
  const [type, setType] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  const fetchQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (difficulty !== 'all') params.set('difficulty', difficulty);
      if (type !== 'all') params.set('type', type);
      if (keyword.trim()) params.set('keyword', keyword.trim());
      params.set('limit', '50');

      const res = await fetch(`/api/questions?${params.toString()}`);
      const data = await res.json();
      setQuestions(data.items || []);
      setTotal(data.total || 0);
    } catch {
      showToast('获取题库列表失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [difficulty, type, keyword, showToast]);

  const fetchFavorites = useCallback(async () => {
    try {
      const res = await fetch('/api/favorites');
      if (res.ok) {
        const data = await res.json();
        const set = new Set<string>(data.map((f: any) => f.questionId));
        setFavorites(set);
      }
    } catch {
      // not logged in
    }
  }, []);

  useEffect(() => {
    fetchQuestions();
    fetchFavorites();
  }, [fetchQuestions, fetchFavorites]);

  const toggleFavorite = async (questionId: string) => {
    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId }),
      });
      if (res.status === 401) {
        showToast('请先在右上角登录后再收藏题目', 'info');
        return;
      }
      const data = await res.json();
      setFavorites((prev) => {
        const next = new Set(prev);
        if (data.favorited) next.add(questionId);
        else next.delete(questionId);
        return next;
      });
      showToast(data.favorited ? '已加入收藏题库' : '已取消收藏', 'success');
    } catch {
      showToast('操作收藏失败', 'error');
    }
  };

  const handleDelete = async (questionId: string) => {
    if (!confirm('确定要从数据库中删除这道题目吗？')) return;
    try {
      const res = await fetch(`/api/questions/${questionId}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('题目已从数据库中删除', 'success');
        fetchQuestions();
      }
    } catch {
      showToast('删除失败', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-base font-bold text-gray-900">题库管理</h1>
          <p className="text-xs text-gray-500 mt-0.5">当前收录 {total} 道题目</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-lg border border-gray-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="搜索题目、考点关键字..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchQuestions()}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-gray-300 focus:outline-none focus:border-black"
            />
          </div>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="px-2.5 py-1.5 rounded border border-gray-300 text-xs focus:outline-none focus:border-black bg-white"
          >
            <option value="all">所有难度</option>
            <option value="easy">简单</option>
            <option value="medium">中等</option>
            <option value="hard">困难</option>
          </select>

          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="px-2.5 py-1.5 rounded border border-gray-300 text-xs focus:outline-none focus:border-black bg-white"
          >
            <option value="all">所有题型</option>
            <option value="choice">单选题</option>
            <option value="multi">多选题</option>
            <option value="fill">填空题</option>
          </select>

          <button
            onClick={fetchQuestions}
            className="px-3 py-1.5 rounded bg-black text-white text-xs font-medium hover:bg-gray-800 transition"
          >
            查询
          </button>
        </div>
      </div>

      {/* Question Cards Grid */}
      {loading ? (
        <div className="text-center py-20 text-slate-400 text-sm">正在从 SQLite 数据库加载题目...</div>
      ) : questions.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
          <p className="text-slate-500 text-sm">未找到符合条件的题目</p>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, idx) => {
            const isFav = favorites.has(q.id);
            const isExpanded = expandedId === q.id;

            return (
              <div
                key={q.id}
                className="bg-white rounded-lg border border-gray-200 transition overflow-hidden"
              >
                <div className="p-4">
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        {q.difficulty === 'easy' ? '简单' : q.difficulty === 'medium' ? '中等' : '困难'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-600">
                        {q.type === 'choice' ? '单选' : q.type === 'multi' ? '多选' : '填空'}
                      </span>
                      <h3 className="font-bold text-slate-800 text-base">{q.title}</h3>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleFavorite(q.id)}
                        className={`p-2 rounded-lg transition ${
                          isFav ? 'text-amber-500 hover:bg-amber-50' : 'text-slate-400 hover:bg-slate-100'
                        }`}
                        title={isFav ? '已收藏' : '收藏题目'}
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500' : ''}`} />
                      </button>
                      <button
                        onClick={() => handleDelete(q.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition"
                        title="删除题目"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Question Content */}
                  <div className="text-slate-900 font-medium text-base mb-4 leading-relaxed">
                    <MathView content={q.content} />
                  </div>

                  {/* Options */}
                  {q.type !== 'fill' && q.options && q.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                      {q.options.map((opt: string, oIdx: number) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const isCorrect = q.answer.toUpperCase().includes(letter);

                        return (
                          <div
                            key={oIdx}
                            className={`p-2.5 rounded-xl border text-sm flex items-start gap-2 ${
                              isCorrect && isExpanded
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold'
                                : 'border-slate-200 bg-slate-50/50 text-slate-700'
                            }`}
                          >
                            <span className="w-5 h-5 rounded-full bg-white border border-slate-300 flex items-center justify-center text-xs font-bold shrink-0">
                              {letter}
                            </span>
                            <MathView content={opt} className="flex-1" />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Footer / Toggle Analysis */}
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-500">
                    <div>
                      {isExpanded && (
                        <span className="font-semibold text-emerald-700 mr-3">
                          正确答案：<span className="px-2 py-0.5 rounded bg-emerald-100">{q.answer}</span>
                        </span>
                      )}
                      <span>ID: {q.id}</span>
                    </div>

                    <button
                      onClick={() => setExpandedId(isExpanded ? null : q.id)}
                      className="flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
                    >
                      <span>{isExpanded ? '收起解析' : '查看答案与完整解析'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Analysis Box */}
                {isExpanded && q.analysis && (
                  <div className="bg-amber-50/60 p-5 border-t border-amber-200/50 space-y-2">
                    <div className="text-xs font-bold text-amber-900 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>【题目深度推导与解析】</span>
                    </div>
                    <MathView content={q.analysis} className="text-sm text-slate-800 leading-relaxed" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
