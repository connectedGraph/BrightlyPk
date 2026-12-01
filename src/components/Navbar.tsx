'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Swords, Sparkles, BookOpen, NotebookPen, Trophy, Users, Globe, LogIn, LogOut, UserPlus } from 'lucide-react';
import { useToast } from './Toast';

interface UserInfo {
  id: string;
  username: string;
  score: number;
  wins: number;
  losses: number;
}

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { showToast } = useToast();
  const [user, setUser] = useState<UserInfo | null>(null);

  const fetchUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      setUser(data.user || null);
    } catch {
      setUser(null);
    }
  };

  useEffect(() => {
    fetchUser();
    window.addEventListener('auth_change', fetchUser);
    return () => window.removeEventListener('auth_change', fetchUser);
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      setUser(null);
      showToast('已安全退出登录', 'info');
      window.dispatchEvent(new Event('auth_change'));
    } catch {
      showToast('退出失败', 'error');
    }
  };

  const navItems = [
    { href: '/', label: '对战竞技', icon: Swords },
    { href: '/world-chat', label: '世界聊天', icon: Globe },
    { href: '/qbank', label: '题库中心', icon: BookOpen },
    { href: '/error-bank', label: '错题本', icon: NotebookPen },
    { href: '/leaderboard', label: '天梯榜', icon: Trophy },
    { href: '/social', label: '好友私聊', icon: Users },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-black"></span>
            <span className="font-bold text-gray-900 tracking-tight text-base">Brightly PK</span>
          </Link>

          {/* Nav Links */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-gray-100 text-gray-900 font-semibold'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <Icon className="w-4 h-4 text-gray-500" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* User Profile / Standalone Login & Register Links */}
          <div className="flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-2.5">
                <Link
                  href="/admin"
                  className={`text-xs px-2.5 py-1 rounded border transition ${
                    pathname === '/admin'
                      ? 'bg-black text-white border-black font-semibold'
                      : 'border-gray-200 text-gray-600 hover:text-black hover:bg-gray-50'
                  }`}
                >
                  管理后台
                </Link>
                <div className="text-right text-xs text-gray-600 hidden sm:block">
                  <span className="font-semibold text-gray-900">{user.username}</span>
                  <span className="mx-1 text-gray-300">|</span>
                  <span>积分 {user.score}</span>
                </div>
                <button
                  onClick={handleLogout}
                  title="退出登录"
                  className="p-1.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-gray-700 hover:text-black hover:bg-gray-100 transition"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>登录</span>
                </Link>
                <Link
                  href="/register"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-black hover:bg-gray-800 text-white text-xs font-medium transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>注册</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Nav */}
      <div className="md:hidden flex overflow-x-auto border-t border-gray-100 px-3 py-1.5 gap-1 bg-gray-50">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs whitespace-nowrap ${
                isActive ? 'bg-black text-white font-medium' : 'text-gray-600 hover:bg-gray-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </header>
  );
};
