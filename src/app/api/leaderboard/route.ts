import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';

export async function GET() {
  try {
    const db = await getDatabaseAdapter();
    const list = await db.users.listLeaderboard(50);
    const sanitized = list.map((u, index) => ({
      rank: index + 1,
      id: u.id,
      username: u.username,
      score: u.score,
      wins: u.wins,
      losses: u.losses,
      winRate: u.wins + u.losses > 0 ? Math.round((u.wins / (u.wins + u.losses)) * 100) : 0,
    }));
    return NextResponse.json(sanitized);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
