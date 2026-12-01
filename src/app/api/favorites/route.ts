import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const db = await getDatabaseAdapter();
    const favs = await db.favorites.listByUser(user.id);
    return NextResponse.json(favs);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { questionId } = await req.json();
    if (!questionId) {
      return NextResponse.json({ error: '缺少题目ID' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const isFav = await db.favorites.isFavorited(user.id, questionId);

    if (isFav) {
      await db.favorites.remove(user.id, questionId);
      return NextResponse.json({ success: true, favorited: false });
    } else {
      await db.favorites.add(user.id, questionId);
      return NextResponse.json({ success: true, favorited: true });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
