import { NextResponse } from 'next/server';
import { parseQuestionWithLLM } from '@/lib/llm/provider';

export async function POST(req: Request) {
  try {
    const { imageBase64, mimeType, prompt } = await req.json();

    if (!imageBase64) {
      return NextResponse.json({ error: '请上传或粘贴题目截图' }, { status: 400 });
    }

    const defaultPrompt = '请精准识别图中的高中数学试题，将所有公式完整转为标准 LaTeX（行内用 \\( \\)，独立用 \\[ \\]），提取知识点标题、题型、选项、正确答案及详尽解析，输出规范 JSON。';
    const finalPrompt = prompt && prompt.trim() ? prompt.trim() : defaultPrompt;

    const result = await parseQuestionWithLLM({
      imageBase64,
      mimeType: mimeType || 'image/png',
      prompt: finalPrompt,
    });

    return NextResponse.json({
      success: true,
      question: result,
    });
  } catch (error: any) {
    console.error('[API LLM Parse Image Error]', error);
    return NextResponse.json({ error: error.message || '识别解析失败' }, { status: 500 });
  }
}
