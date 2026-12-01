import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { requestId, action } = await req.json();
    if (!requestId || (action !== 'accept' && action !== 'reject')) {
      return NextResponse.json({ error: '缺少有效参数' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const ok = await db.friends.respondRequest(requestId, action);
    if (!ok) {
      return NextResponse.json({ error: '好友申请不存在' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: action === 'accept' ? '已接受好友申请' : '已拒绝好友申请',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
