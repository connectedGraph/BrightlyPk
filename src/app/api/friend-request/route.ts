import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { toUserId, message } = await req.json();
    if (!toUserId) {
      return NextResponse.json({ error: '缺少目标用户ID' }, { status: 400 });
    }
    if (toUserId === user.id) {
      return NextResponse.json({ error: '不能添加自己为好友' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const isAlready = await db.friends.isFriend(user.id, toUserId);
    if (isAlready) {
      return NextResponse.json({ error: '已经是好友' }, { status: 400 });
    }

    await db.friends.sendRequest(user.id, toUserId, message || '');
    return NextResponse.json({ success: true, message: '好友申请已发送' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
