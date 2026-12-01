import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function DELETE() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const db = await getDatabaseAdapter();
    await db.errorBank.clear(user.id);
    return NextResponse.json({ success: true, message: '错题本已清空' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
