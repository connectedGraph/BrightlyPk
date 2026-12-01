'use client';

import React, { useState, useEffect } from 'react';
import { NotebookPen, Download, Trash2, BookOpen, AlertCircle } from 'lucide-react';
import { MathView } from '@/components/MathView';
import { useToast } from '@/components/Toast';

export default function ErrorBankPage() {
  const { showToast } = useToast();
  const [errors, setErrors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchErrors = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/error-bank');
      if (res.status === 401) {
        setErrors([]);
        return;
      }
      const data = await res.json();
      setErrors(data || []);
    } catch {
      showToast('获取错题记录失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchErrors();
  }, []);

  const handleClear = async () => {
    if (!confirm('确定要清空错题本吗？此操作无法撤销。')) return;
    try {
      const res = await fetch('/api/error-bank', { method: 'DELETE' });
      if (res.ok) {
        showToast('错题本已清空', 'success');
        fetchErrors();
      }
    } catch {
      showToast('清空失败', 'error');
    }
  };

  const handleExportMarkdown = () => {
    window.open('/api/error-bank/export', '_blank');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-base font-bold text-gray-900">错题本</h1>
          <p className="text-xs text-gray-500 mt-0.5">自动记录对局与自测中的错题</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportMarkdown}
            disabled={errors.length === 0}
            className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-medium transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出 Markdown</span>
          </button>
          <button
            onClick={handleClear}
            disabled={errors.length === 0}
            className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-200 hover:border-red-500 text-gray-500 hover:text-red-600 text-xs font-medium transition disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-400 text-xs">加载中...</div>
      ) : errors.length === 0 ? (
        <div className="bg-white rounded-lg p-10 text-center border border-gray-200 max-w-sm mx-auto space-y-1">
          <div className="text-sm font-semibold text-gray-900">暂无错题记录</div>
          <div className="text-xs text-gray-400">作答错误的题目将在此沉淀</div>
        </div>
      ) : (
        <div className="space-y-4">
          {errors.map((err, idx) => {
            const q = err.question;
            return (
              <div
                key={err.id}
                className="bg-white rounded-2xl border-l-4 border-l-rose-500 border border-slate-200 shadow-xs p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-800">{q?.title || '高中数学错题'}</span>
                  </div>
                  <span className="text-xs text-slate-400">记录时间: {new Date(err.createdAt).toLocaleDateString()}</span>
                </div>

                {q?.content && (
                  <div className="text-slate-900 font-medium text-base">
                    <MathView content={q.content} />
                  </div>
                )}

                {/* Answer Contrast */}
                <div className="flex flex-wrap gap-4 p-3 rounded-xl bg-slate-50 text-xs font-semibold">
                  <div>
                    <span className="text-slate-500">你的作答：</span>
                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                      {err.userAnswer || '未作答/超时'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">正确答案：</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                      {err.correctAnswer || q?.answer}
                    </span>
                  </div>
                  {err.errorReason && (
                    <div className="text-slate-400">
                      <span>说明：{err.errorReason}</span>
                    </div>
                  )}
                </div>

                {/* Analysis */}
                {q?.analysis && (
                  <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200/60 text-xs sm:text-sm text-slate-800 space-y-1.5">
                    <div className="font-bold text-amber-900">【解题思路与解析】</div>
                    <MathView content={q.analysis} />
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
