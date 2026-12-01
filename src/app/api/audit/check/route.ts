import { NextResponse } from 'next/server';
import { censorEngine } from '@/lib/audit/censor';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { text, maskChar = '*' } = body;

    if (!text || typeof text !== 'string') {
      return NextResponse.json(
        { error: 'text 字段必须为非空字符串' },
        { status: 400 }
      );
    }

    const result = censorEngine.check(text, maskChar);

    return NextResponse.json({
      success: true,
      ...result,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || '审查处理异常' },
      { status: 500 }
    );
  }
}
