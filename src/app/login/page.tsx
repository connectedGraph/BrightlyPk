'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/components/Toast';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect') || '/';
  const { showToast } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      showToast('请输入用户名和密码', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '登录失败', 'error');
        return;
      }

      showToast('登录成功', 'success');
      window.dispatchEvent(new Event('auth_change'));
      router.push(redirectUrl);
      router.refresh();
    } catch {
      showToast('网络请求异常', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm bg-white p-8 rounded-lg border border-gray-200 shadow-sm space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900 tracking-tight">登录账号</h1>
        <p className="text-xs text-gray-500 mt-1">输入用户名与密码进入系统</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">用户名</label>
          <input
            type="text"
            required
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-gray-700">密码</label>
          </div>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="密码"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded bg-black hover:bg-gray-800 text-white text-sm font-medium transition disabled:opacity-50"
        >
          {loading ? '正在登录...' : '登 录'}
        </button>
      </form>

      <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span>还没有账号？</span>
        <Link href={`/register?redirect=${encodeURIComponent(redirectUrl)}`} className="text-gray-900 font-medium underline">
          去注册
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <Suspense fallback={<div className="text-xs text-gray-400">加载中...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
