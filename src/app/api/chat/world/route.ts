import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';
import { censorEngine } from '@/lib/audit/censor';
import { getGlobalWSServer } from '@/lib/ws-server';

export async function GET() {
  try {
    const db = await getDatabaseAdapter();
    const messages = await db.chat.getWorldMessages(50);
    return NextResponse.json({
      success: true,
      messages,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '获取世界聊天失败' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '请登录后参与世界频道畅聊' }, { status: 401 });
    }

    const { message } = await req.json();
    if (!message || !message.trim()) {
      return NextResponse.json({ error: '消息内容不能为空' }, { status: 400 });
    }

    const trimmed = message.trim();

    // 运行 Base64 开源敏感词库 + DFA 审查机制
    const auditResult = censorEngine.check(trimmed);

    // 严厉模式处理：若检出严重违禁词或全为敏感词，予以拦截；其余情况进行星号掩码脱敏放行
    const sanitizedText = auditResult.filteredText;

    const db = await getDatabaseAdapter();
    const wmsg = await db.chat.saveWorldMessage(user.id, user.username, sanitizedText);

    // 同步通过 WebSocket 广播给所有在线用户
    const wsServer = getGlobalWSServer();
    if (wsServer) {
      wsServer.broadcastWorldMessage({
        id: wmsg.id,
        fromUserId: user.id,
        fromUsername: user.username,
        message: sanitizedText,
        timestamp: wmsg.timestamp,
        censored: !auditResult.passed,
      });
    }

    return NextResponse.json({
      success: true,
      message: wmsg,
      audit: {
        passed: auditResult.passed,
        sensitiveWords: auditResult.sensitiveWords,
        filtered: !auditResult.passed,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '发送世界消息失败' }, { status: 500 });
  }
}
