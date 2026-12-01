'use client';

import React, { useState, useEffect, useRef } from 'react';
import { UploadCloud, Image as ImageIcon, X, Loader2, Sparkles, Clipboard } from 'lucide-react';
import { useToast } from './Toast';
import { ParsedQuestionResult } from '@/lib/llm/provider';

interface ImageUploaderProps {
  onParsed: (question: ParsedQuestionResult) => void;
  onImageChange?: (base64: string | null) => void;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({ onParsed, onImageChange }) => {
  const { showToast } = useToast();
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('请选择有效的图片文件', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const b64 = e.target?.result as string;
      setImageBase64(b64);
      onImageChange?.(b64);
      showToast('截图已加载，点击下方按钮或直接识别', 'info');
    };
    reader.readAsDataURL(file);
  };

  // 支持全局剪贴板 Ctrl+V 截图粘贴！
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            processFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleClear = () => {
    setImageBase64(null);
    onImageChange?.(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleParse = async () => {
    if (!imageBase64) {
      showToast('请先选择或粘贴图片', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/llm/parse-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64 }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '识别失败', 'error');
        return;
      }

      showToast('✨ 题目与 LaTeX 公式识别提取成功！', 'success');
      onParsed(data.question);
    } catch {
      showToast('请求识别接口失败，请检查网络', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-lg p-5 border border-gray-200">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-gray-900">图片录入</h3>
        {imageBase64 && (
          <button
            onClick={handleClear}
            className="text-xs text-gray-400 hover:text-black transition"
          >
            清空
          </button>
        )}
      </div>

      {!imageBase64 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-gray-300 hover:border-black rounded p-8 text-center cursor-pointer transition bg-gray-50/50"
        >
          <p className="text-xs text-gray-600">点击上传 / 拖拽图片 / Ctrl+V 粘贴截图</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) processFile(file);
            }}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded border border-gray-200 bg-gray-50 max-h-60 flex items-center justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageBase64} alt="待录入数学题" className="max-h-56 object-contain" />
          </div>

          <button
            onClick={handleParse}
            disabled={loading}
            className="w-full py-2.5 rounded bg-black hover:bg-gray-800 text-white text-xs font-medium transition disabled:opacity-50"
          >
            {loading ? '识别解析中...' : '识别并提取题目'}
          </button>
        </div>
      )}
    </div>
  );
};
