import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const difficulty = searchParams.get('difficulty') || undefined;
    const type = searchParams.get('type') || undefined;
    const keyword = searchParams.get('keyword') || undefined;
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const db = await getDatabaseAdapter();
    const result = await db.questions.list({
      difficulty,
      type,
      keyword,
      limit,
      offset,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[API Questions GET Error]', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    // 允许游客或登录用户录入
    const body = await req.json();

    const { title, content, type, difficulty, options, answer, analysis } = body;

    if (!content || !content.trim()) {
      return NextResponse.json({ error: '题干内容不能为空' }, { status: 400 });
    }

    const db = await getDatabaseAdapter();
    const newQuestion = await db.questions.create({
      title: title?.trim() || '高中数学试题',
      content: content.trim(),
      type: type === 'multi' || type === 'fill' ? type : 'choice',
      difficulty: difficulty === 'hard' || difficulty === 'easy' ? difficulty : 'medium',
      options: Array.isArray(options) ? options : [],
      answer: (answer || '').trim(),
      analysis: (analysis || '').trim(),
    });

    return NextResponse.json({
      success: true,
      message: '题目已成功录入数据库',
      question: newQuestion,
    });
  } catch (error: any) {
    console.error('[API Questions POST Error]', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
