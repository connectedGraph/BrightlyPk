import { NextResponse } from 'next/server';
import { parseQuestionWithLLM } from '@/lib/llm/provider';
import { PROMPT_PRESETS } from '@/lib/llm/prompts';

export async function POST(req: Request) {
  try {
    const { actionId, customPrompt, currentQuestion, imageBase64 } = await req.json();

    let instruction = '';
    const preset = PROMPT_PRESETS.find((p) => p.id === actionId);

    if (preset) {
      instruction = preset.prompt;
    } else if (customPrompt && customPrompt.trim()) {
      instruction = customPrompt.trim();
    } else {
      return NextResponse.json({ error: '无效的提示词指令' }, { status: 400 });
    }

    let fullPrompt = instruction;
    if (currentQuestion) {
      fullPrompt = `
【参考题目上下文】
标题：${currentQuestion.title || ''}
难度：${currentQuestion.difficulty || ''}
类型：${currentQuestion.type || ''}
题干：${currentQuestion.content || ''}
选项：${JSON.stringify(currentQuestion.options || [])}
答案：${currentQuestion.answer || ''}
解析：${currentQuestion.analysis || ''}

【你的任务指令】
${instruction}

请输出严格规范的标准 JSON 格式。
      `.trim();
    }

    const result = await parseQuestionWithLLM({
      prompt: fullPrompt,
      imageBase64: imageBase64 || undefined,
    });

    return NextResponse.json({
      success: true,
      question: result,
      actionId,
    });
  } catch (error: any) {
    console.error('[API LLM Prompt Action Error]', error);
    return NextResponse.json({ error: error.message || 'AI 处理失败' }, { status: 500 });
  }
}
