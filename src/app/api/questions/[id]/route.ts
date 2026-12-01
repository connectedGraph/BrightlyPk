import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const db = await getDatabaseAdapter();
    const q = await db.questions.findById(params.id);
    if (!q) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 });
    }
    return NextResponse.json(q);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = await req.json();
    const db = await getDatabaseAdapter();
    const updated = await db.questions.update(params.id, body);
    if (!updated) {
      return NextResponse.json({ error: '题目不存在或更新失败' }, { status: 404 });
    }
    return NextResponse.json({ success: true, question: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const db = await getDatabaseAdapter();
    const ok = await db.questions.delete(params.id);
    return NextResponse.json({ success: ok });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
