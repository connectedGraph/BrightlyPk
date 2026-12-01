'use client';

import React, { useState, useEffect } from 'react';
import { Database, Eye, Plus, Trash2, CheckCircle2, RotateCcw, Loader2 } from 'lucide-react';
import { MathView } from './MathView';
import { useToast } from './Toast';
import { ParsedQuestionResult } from '@/lib/llm/provider';

interface QuestionFormProps {
  initialData?: ParsedQuestionResult | null;
  onSaved?: () => void;
}

export const QuestionForm: React.FC<QuestionFormProps> = ({ initialData, onSaved }) => {
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [type, setType] = useState<'choice' | 'multi' | 'fill'>('choice');
  const [content, setContent] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [answer, setAnswer] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialData) {
      setTitle(initialData.title || '');
      setDifficulty(initialData.difficulty || 'medium');
      setType(initialData.type || 'choice');
      setContent(initialData.content || '');
      setOptions(
        initialData.options && initialData.options.length > 0
          ? initialData.options
          : initialData.type === 'fill'
          ? []
          : ['', '', '', '']
      );
      setAnswer(initialData.answer || '');
      setAnalysis(initialData.analysis || '');
    }
  }, [initialData]);

  const handleOptionChange = (idx: number, val: string) => {
    const next = [...options];
    next[idx] = val;
    setOptions(next);
  };

  const addOption = () => {
    setOptions([...options, '']);
  };

  const removeOption = (idx: number) => {
    setOptions(options.filter((_, i) => i !== idx));
  };

  const handleReset = () => {
    setTitle('');
    setContent('');
    setOptions(['', '', '', '']);
    setAnswer('');
    setAnalysis('');
  };

  const handleSaveToDB = async () => {
    if (!content.trim()) {
      showToast('题干内容不能为空', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          difficulty,
          type,
          content,
          options: type === 'fill' ? [] : options,
          answer,
          analysis,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '录入失败', 'error');
        return;
      }

      showToast(`🎉 题目已直接入库！(ID: ${data.question.id})`, 'success');
      handleReset();
      onSaved?.();
    } catch {
      showToast('录入数据库请求异常', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div className="p-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-gray-900">试题编辑与预览</h3>

        <div className="flex items-center gap-2">
          <button
            onClick={handleReset}
            className="px-3 py-1.5 rounded border border-gray-300 text-xs text-gray-600 hover:text-black hover:bg-gray-50 transition"
          >
            清空
          </button>
          <button
            onClick={handleSaveToDB}
            disabled={saving || !content.trim()}
            className="px-4 py-1.5 rounded bg-black hover:bg-gray-800 text-white text-xs font-medium transition disabled:opacity-50"
          >
            {saving ? '入库中...' : '录入数据库'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Input Form */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">题目难度</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="easy">简单 (Easy)</option>
                <option value="medium">中等 (Medium)</option>
                <option value="hard">困难 (Hard)</option>
              </select>
            </div>

            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">题型</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="choice">单选题</option>
                <option value="multi">多选题</option>
                <option value="fill">填空题</option>
              </select>
            </div>

            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">参考答案</label>
              <input
                type="text"
                placeholder="例如: A 或 1/2"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">知识点 / 题目标题</label>
            <input
              type="text"
              placeholder="例如：双曲线的离心率求解"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              题干内容 (支持 LaTeX：行内 \( \)，独立 \[ \])
            </label>
            <textarea
              rows={4}
              placeholder="输入完整题干内容..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {type !== 'fill' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">选项列表</label>
                <button
                  type="button"
                  onClick={addOption}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>添加选项</span>
                </button>
              </div>

              {options.map((opt, idx) => {
                const label = String.fromCharCode(65 + idx);
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 text-center font-bold text-sm text-slate-500">{label}.</span>
                    <input
                      type="text"
                      placeholder={`选项 ${label} 内容 (支持 LaTeX)`}
                      value={opt}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(idx)}
                        className="text-slate-400 hover:text-rose-500 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">详细解析与解题步骤</label>
            <textarea
              rows={4}
              placeholder="输入题目的完整推导与解析步骤..."
              value={analysis}
              onChange={(e) => setAnalysis(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Right: Real-time Live KaTeX Math Preview */}
        <div className="p-6 bg-slate-50/50 flex flex-col">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-4">
            <Eye className="w-4 h-4 text-blue-600" />
            <span>实时渲染预览 (WYSIWYG)</span>
          </div>

          <div className="flex-1 bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  {difficulty === 'easy' ? '简单' : difficulty === 'medium' ? '中等' : '困难'}
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-600">
                  {type === 'choice' ? '单选题' : type === 'multi' ? '多选题' : '填空题'}
                </span>
                <h4 className="font-bold text-slate-800 text-base">{title || '（未命名题目）'}</h4>
              </div>

              {content ? (
                <MathView content={content} className="text-slate-900 font-medium text-base leading-relaxed" />
              ) : (
                <p className="text-sm text-slate-400 italic">在左侧输入题干或上传截图，在此处即时预览数学排版效果...</p>
              )}
            </div>

            {type !== 'fill' && options.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                {options.map((opt, idx) => {
                  const label = String.fromCharCode(65 + idx);
                  const isCorrect = answer.toUpperCase().includes(label);
                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border text-sm flex items-start gap-2.5 transition ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-50/60 text-emerald-950 font-medium'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {label}
                      </span>
                      <MathView content={opt || '—'} className="flex-1" />
                    </div>
                  );
                })}
              </div>
            )}

            {answer && (
              <div className="pt-2 text-xs text-slate-600 flex items-center gap-1.5 font-semibold">
                <span>标准答案：</span>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">{answer}</span>
              </div>
            )}

            {analysis && (
              <div className="mt-4 pt-4 border-t border-slate-100 bg-amber-50/40 p-3.5 rounded-xl border border-amber-200/50">
                <div className="text-xs font-bold text-amber-800 mb-1.5">【详细解析】</div>
                <MathView content={analysis} className="text-xs sm:text-sm text-slate-700 leading-relaxed" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
