'use client';

import React, { useState, useEffect } from 'react';
import { Trophy, Medal, Award, Flame } from 'lucide-react';

export default function LeaderboardPage() {
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/leaderboard')
      .then((r) => r.json())
      .then((data) => setLeaderboard(data || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center justify-between border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-base font-bold text-gray-900">天梯排名</h1>
          <p className="text-xs text-gray-500 mt-0.5">综合胜率与天梯积分排行</p>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="text-center py-16 text-gray-400 text-xs">加载中...</div>
        ) : (
          <div className="divide-y divide-gray-100">
            <div className="grid grid-cols-12 px-4 py-2.5 bg-gray-50 text-[11px] font-semibold text-gray-500">
              <div className="col-span-2 text-center">排名</div>
              <div className="col-span-4">用户名</div>
              <div className="col-span-2 text-center">积分</div>
              <div className="col-span-2 text-center">胜 / 负</div>
              <div className="col-span-2 text-center">胜率</div>
            </div>

            {leaderboard.map((item, idx) => (
              <div
                key={item.id}
                className="grid grid-cols-12 items-center px-4 py-3 hover:bg-gray-50 transition text-xs"
              >
                <div className="col-span-2 text-center font-mono font-bold text-gray-700">
                  {idx + 1}
                </div>
                <div className="col-span-4 font-semibold text-gray-900">
                  {item.username}
                </div>
                <div className="col-span-2 text-center font-mono font-bold text-gray-900">
                  {item.score}
                </div>
                <div className="col-span-2 text-center font-mono text-gray-500">
                  {item.wins} / {item.losses}
                </div>
                <div className="col-span-2 text-center font-mono font-semibold text-gray-800">
                  {item.winRate}%
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
