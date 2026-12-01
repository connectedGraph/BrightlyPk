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
    const errors = await db.errorBank.listByUser(user.id);
    return NextResponse.json(errors);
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

    const { questionId, userAnswer, correctAnswer, errorReason } = await req.json();
    if (!questionId) {
      return NextResponse.json({ error: '缺少题目ID' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const record = await db.errorBank.add({
      userId: user.id,
      questionId,
      userAnswer: userAnswer || '',
      correctAnswer: correctAnswer || '',
      errorReason: errorReason || '',
    });

    return NextResponse.json({ success: true, record });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const errorId = searchParams.get('id');

    const db = await getDatabaseAdapter();
    if (errorId) {
      await db.errorBank.remove(user.id, errorId);
    } else {
      await db.errorBank.clear(user.id);
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
