'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Shield, Sparkles, Database, Search, Trash2, ArrowLeft } from 'lucide-react';
import { ImageUploader } from '@/components/ImageUploader';
import { PromptShortcuts } from '@/components/PromptShortcuts';
import { QuestionForm } from '@/components/QuestionForm';
import { MathView } from '@/components/MathView';
import { useToast } from '@/components/Toast';
import { ParsedQuestionResult } from '@/lib/llm/provider';

export default function AdminPage() {
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [currentQuestion, setCurrentQuestion] = useState<ParsedQuestionResult | null>(null);
  const [currentImage, setCurrentImage] = useState<string | null>(null);

  // 题库管理状态
  const [questions, setQuestions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [difficulty, setDifficulty] = useState('all');

  const checkAdminAuth = async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      setCurrentUser(data.user || null);
    } catch {
      setCurrentUser(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const fetchQuestions = async () => {
    setLoadingQuestions(true);
    try {
      const params = new URLSearchParams();
      if (difficulty !== 'all') params.set('difficulty', difficulty);
      if (keyword.trim()) params.set('keyword', keyword.trim());
      params.set('limit', '20');

      const res = await fetch(`/api/questions?${params.toString()}`);
      const data = await res.json();
      setQuestions(data.items || []);
      setTotal(data.total || 0);
    } catch {
      showToast('获取题库列表失败', 'error');
    } finally {
      setLoadingQuestions(false);
    }
  };

  useEffect(() => {
    checkAdminAuth();
    fetchQuestions();
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('确定从数据库中删除该题目吗？')) return;
    try {
      const res = await fetch(`/api/questions/${id}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('题目已删除', 'success');
        fetchQuestions();
      }
    } catch {
      showToast('删除失败', 'error');
    }
  };

  if (authLoading) {
    return <div className="text-center py-20 text-xs text-gray-400">正在验证管理员权限...</div>;
  }

  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-lg border border-gray-200 text-center space-y-4">
        <div className="w-10 h-10 rounded-full bg-gray-100 text-gray-800 flex items-center justify-center mx-auto">
          <Shield className="w-5 h-5" />
        </div>
        <h2 className="text-base font-bold text-gray-900">需要管理员身份</h2>
        <p className="text-xs text-gray-500">AI 试题录入器与题库维护属于管理后台，请先登录管理员账号。</p>
        <Link
          href="/login?redirect=/admin"
          className="inline-block px-5 py-2 rounded bg-black hover:bg-gray-800 text-white text-xs font-medium transition"
        >
          前往登录
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* 顶部标题栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-black text-white text-[11px] font-mono">ADMIN</span>
            <h1 className="text-base font-bold text-gray-900">题库管理与 AI 录入工作台</h1>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">管理员：{currentUser.username} · 支持多模态公式 OCR 与直入 SQLite 数据库</p>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-black border border-gray-300 rounded px-3 py-1.5 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>返回对战端</span>
        </Link>
      </div>

      {/* 模块一：AI 试题录入工作区 */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-gray-900">一、AI 试题提取与生成</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ImageUploader onParsed={(q) => setCurrentQuestion(q)} onImageChange={setCurrentImage} />
          <PromptShortcuts
            currentQuestion={currentQuestion}
            imageBase64={currentImage}
            onQuestionUpdated={(q) => setCurrentQuestion(q)}
          />
        </div>

        <QuestionForm initialData={currentQuestion} onSaved={fetchQuestions} />
      </div>

      {/* 模块二：全量题库列表与数据维护 */}
      <div className="bg-white rounded-lg p-5 border border-gray-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-gray-900">二、数据库试题维护</h2>
            <p className="text-xs text-gray-500 mt-0.5">当前题库总收录 {total} 道试题</p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="搜索题目、考点..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchQuestions()}
              className="px-3 py-1 text-xs rounded border border-gray-300 focus:outline-none focus:border-black"
            />
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="px-2 py-1 rounded border border-gray-300 text-xs bg-white focus:outline-none"
            >
              <option value="all">所有难度</option>
              <option value="easy">简单</option>
              <option value="medium">中等</option>
              <option value="hard">困难</option>
            </select>
            <button
              onClick={fetchQuestions}
              className="px-3 py-1 bg-black text-white rounded text-xs hover:bg-gray-800 transition"
            >
              筛选
            </button>
          </div>
        </div>

        {loadingQuestions ? (
          <div className="text-center py-10 text-xs text-gray-400">加载题库中...</div>
        ) : questions.length === 0 ? (
          <div className="text-center py-8 text-xs text-gray-400">未找到相关试题</div>
        ) : (
          <div className="divide-y divide-gray-100">
            {questions.map((q) => (
              <div key={q.id} className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-mono text-gray-400 text-[10px]">ID:{q.id}</span>
                    <span className="px-1.5 py-0.2 rounded bg-gray-100 text-gray-700 text-[10px]">{q.difficulty}</span>
                    <span className="px-1.5 py-0.2 rounded bg-gray-100 text-gray-700 text-[10px]">{q.type}</span>
                    <span className="font-semibold text-gray-900">{q.title}</span>
                  </div>
                  <MathView content={q.content} className="text-xs text-gray-700 line-clamp-2" />
                  <div className="text-[11px] text-gray-500 font-mono">答案: {q.answer}</div>
                </div>

                <button
                  onClick={() => handleDelete(q.id)}
                  title="从数据库中删除"
                  className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
