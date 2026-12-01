import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';

export async function GET() {
  try {
    const db = await getDatabaseAdapter();
    const users = await db.users.listAll();
    const userArray = users.map((u) => ({
      id: u.id,
      username: u.username,
      score: u.score,
    }));
    return NextResponse.json(userArray);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
