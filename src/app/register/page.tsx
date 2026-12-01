'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/components/Toast';

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect') || '/';
  const { showToast } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim() || username.trim().length < 3) {
      showToast('用户名至少需要 3 个字符', 'error');
      return;
    }
    if (!password || password.length < 6) {
      showToast('密码长度至少需要 6 个字符', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('两次输入的密码不一致', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          email: email.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '注册失败', 'error');
        return;
      }

      showToast('注册成功，已自动登录', 'success');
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
        <h1 className="text-xl font-bold text-gray-900 tracking-tight">注册新账号</h1>
        <p className="text-xs text-gray-500 mt-1">创建账户参与数学答题对战与题目管理</p>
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
            placeholder="至少 3 位字符"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">密码</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="至少 6 位字符"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">确认密码</label>
          <input
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="再次输入密码"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">电子邮箱 (选填)</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3 py-2 text-sm rounded border border-gray-300 focus:outline-none focus:border-black"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded bg-black hover:bg-gray-800 text-white text-sm font-medium transition disabled:opacity-50"
        >
          {loading ? '正在注册...' : '注 册'}
        </button>
      </form>

      <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span>已有账号？</span>
        <Link href={`/login?redirect=${encodeURIComponent(redirectUrl)}`} className="text-gray-900 font-medium underline">
          去登录
        </Link>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <Suspense fallback={<div className="text-xs text-gray-400">加载中...</div>}>
        <RegisterForm />
      </Suspense>
    </div>
  );
}
