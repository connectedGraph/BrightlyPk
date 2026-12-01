import { NextResponse } from 'next/server';
import { censorEngine } from '@/lib/audit/censor';

export async function GET() {
  const stats = censorEngine.getStats();
  return NextResponse.json({
    success: true,
    ...stats,
    algorithm: 'DFA-Trie',
    noiseHandling: 'enabled',
    description: '开源敏感词 Base64 加密存储与实时 DFA 审查机制',
  });
}
