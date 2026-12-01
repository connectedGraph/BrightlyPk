import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';
import { censorEngine } from '@/lib/audit/censor';
import { getGlobalWSServer } from '@/lib/ws-server';

export async function GET(req: Request, { params }: { params: { friendId: string } }) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const db = await getDatabaseAdapter();
    const messages = await db.chat.getMessages(user.id, params.friendId, 50);
    return NextResponse.json(messages);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: { params: { friendId: string } }) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { message } = await req.json();
    if (!message || !message.trim()) {
      return NextResponse.json({ error: '消息内容不能为空' }, { status: 400 });
    }

    const trimmed = message.trim();

    // 运行 Base64 敏感词库与 DFA 审查脱敏
    const auditResult = censorEngine.check(trimmed);
    const sanitizedText = auditResult.filteredText;

    const db = await getDatabaseAdapter();
    const chatMsg = await db.chat.saveMessage(user.id, params.friendId, sanitizedText);

    // 同步给在 WebSocket 上的对方以及当前用户自己进行实时响应
    const wsServer = getGlobalWSServer();
    if (wsServer) {
      wsServer.sendPrivateMessageTo(user.id, user.username, params.friendId, sanitizedText, chatMsg.id, chatMsg.timestamp, !auditResult.passed);
    }

    return NextResponse.json({
      success: true,
      message: chatMsg,
      audit: {
        passed: auditResult.passed,
        sensitiveWords: auditResult.sensitiveWords,
        filtered: !auditResult.passed,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
