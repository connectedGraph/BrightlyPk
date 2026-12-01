import { NextResponse } from 'next/server';
import { censorEngine } from '@/lib/audit/censor';
import { getCurrentUser } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = await req.json();
    const { base64Payload, words } = body;

    let addedCount = 0;
    if (base64Payload && typeof base64Payload === 'string') {
      addedCount = censorEngine.loadFromBase64(base64Payload);
    } else if (Array.isArray(words)) {
      const validWords = words.filter((w) => typeof w === 'string' && w.trim());
      if (validWords.length > 0) {
        const raw = validWords.join('\n');
        const b64 = Buffer.from(raw, 'utf8').toString('base64');
        addedCount = censorEngine.loadFromBase64(b64);
      }
    } else {
      return NextResponse.json({ error: '请提供 base64Payload 字符串或 words 词组数组' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      addedCount,
      currentStats: censorEngine.getStats(),
      message: `已成功加载新增敏感词并更新 DFA 审查引擎`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '导入词库失败' }, { status: 500 });
  }
}
