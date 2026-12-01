'use client';

import React, { useState } from 'react';
import { Send, Zap, Sparkles, Loader2, Command } from 'lucide-react';
import { useToast } from './Toast';
import { PROMPT_PRESETS } from '@/lib/llm/prompts';
import { ParsedQuestionResult } from '@/lib/llm/provider';

interface PromptShortcutsProps {
  currentQuestion?: any;
  imageBase64?: string | null;
  onQuestionUpdated: (question: ParsedQuestionResult) => void;
}

export const PromptShortcuts: React.FC<PromptShortcutsProps> = ({
  currentQuestion,
  imageBase64,
  onQuestionUpdated,
}) => {
  const { showToast } = useToast();
  const [customPrompt, setCustomPrompt] = useState('');
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

  const executeAction = async (actionId?: string, promptText?: string) => {
    const activePrompt = promptText || customPrompt;
    if (!actionId && (!activePrompt || !activePrompt.trim())) {
      showToast('请输入提示词或选择快捷键', 'info');
      return;
    }

    setLoadingAction(actionId || 'custom');

    try {
      const res = await fetch('/api/llm/prompt-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionId,
          customPrompt: activePrompt,
          currentQuestion,
          imageBase64: imageBase64 || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '执行提示词失败', 'error');
        return;
      }

      showToast('✨ 题目已由内置 LLM 处理并更新！', 'success');
      onQuestionUpdated(data.question);
      if (!actionId) setCustomPrompt('');
    } catch {
      showToast('调用 LLM 接口失败', 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      executeAction(undefined, customPrompt);
    }
  };

  return (
    <div className="bg-white rounded-lg p-5 border border-gray-200 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-gray-900">快捷操作与指令</h3>
      </div>

      {/* Preset Pills */}
      <div className="flex flex-wrap gap-1.5">
        {PROMPT_PRESETS.map((preset) => {
          const isLoading = loadingAction === preset.id;
          return (
            <button
              key={preset.id}
              onClick={() => executeAction(preset.id)}
              disabled={!!loadingAction}
              className="px-2.5 py-1.5 rounded border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-medium transition disabled:opacity-50"
            >
              {isLoading ? '处理中...' : preset.name.replace(/^[^\s]+\s*/, '')}
            </button>
          );
        })}
      </div>

      {/* Custom Prompt Input Box */}
      <div className="relative">
        <textarea
          rows={2}
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="自定义提示词（如：改为考导数几何意义，按 Ctrl+Enter 发送）"
          className="w-full px-3 py-2 pr-12 text-xs rounded border border-gray-300 focus:outline-none focus:border-black resize-none"
        />
        <div className="absolute right-2 bottom-2.5">
          <button
            onClick={() => executeAction(undefined, customPrompt)}
            disabled={!customPrompt.trim() || !!loadingAction}
            className="p-1.5 rounded bg-black text-white hover:bg-gray-800 disabled:opacity-40 transition text-xs"
          >
            {loadingAction === 'custom' ? '...' : <Send className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
