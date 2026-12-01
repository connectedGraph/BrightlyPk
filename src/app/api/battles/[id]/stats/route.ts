import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const db = await getDatabaseAdapter();
    const battle = await db.battles.findById(params.id);
    if (!battle) {
      return NextResponse.json({ error: '对战不存在' }, { status: 404 });
    }

    return NextResponse.json({
      id: battle.id,
      difficulty: battle.difficulty,
      state: battle.state,
      players: battle.players,
      questionsCount: battle.questions.length,
      startTime: battle.startTime,
      endTime: battle.endTime,
      result: battle.result,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
