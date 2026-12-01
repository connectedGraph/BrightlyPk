import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';
import { getGlobalWSServer } from '@/lib/ws-server';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const db = await getDatabaseAdapter();
    const friends = await db.friends.list(user.id);
    const wsServer = getGlobalWSServer();
    const enriched = friends.map((f) => ({
      ...f,
      isOnline: wsServer ? wsServer.isUserOnline(f.id) : false,
    }));
    return NextResponse.json(enriched);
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

    const { targetUsername, message } = await req.json();
    if (!targetUsername) {
      return NextResponse.json({ error: '请输入目标用户名' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const target = await db.users.findByUsername(targetUsername.trim());
    if (!target) {
      return NextResponse.json({ error: '未找到该用户' }, { status: 404 });
    }
    if (target.id === user.id) {
      return NextResponse.json({ error: '不能添加自己为好友' }, { status: 400 });
    }

    const isAlready = await db.friends.isFriend(user.id, target.id);
    if (isAlready) {
      return NextResponse.json({ error: '对方已经是你的好友' }, { status: 400 });
    }

    const request = await db.friends.sendRequest(user.id, target.id, message || '');
    return NextResponse.json({ success: true, request });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
