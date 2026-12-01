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
    const requests = await db.friends.listRequests(user.id);
    return NextResponse.json(requests);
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

    const { requestId, action } = await req.json();
    if (!requestId || (action !== 'accept' && action !== 'reject')) {
      return NextResponse.json({ error: '缺少有效参数' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const ok = await db.friends.respondRequest(requestId, action);
    return NextResponse.json({ success: ok });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
