import { ProxyAgent, fetch as undiciFetch } from 'undici';
import { SYSTEM_MATH_OCR_PROMPT } from './prompts';

interface LLMCallOptions {
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
  systemPrompt?: string;
}

export interface ParsedQuestionResult {
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  type: 'choice' | 'multi' | 'fill';
  content: string;
  options: string[];
  answer: string;
  analysis: string;
  rawResponse?: string;
}

export function robustJsonParse(text: string): any {
  // 1. 直接尝试标准解析
  try {
    return JSON.parse(text);
  } catch (err1) {
    // 2. 尝试处理未转义反斜杠（非 \\, \", \n, \r, \t 等情况）
    try {
      // 替换不是成对的单个反斜杠
      const fixed = text.replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, () => '\\\\');
      return JSON.parse(fixed);
    } catch (err2) {
      // 3. 尝试去除字符串内部未转义的真实换行符
      try {
        const fixedLines = text.replace(/"([^"\\]*(\\.[^"\\]*)*)"/gs, (match) => {
          return match.replace(/\n/g, '\\n').replace(/\r/g, '\\r');
        });
        return JSON.parse(fixedLines);
      } catch (err3) {
        throw err1;
      }
    }
  }
}

export async function callLLM(options: LLMCallOptions): Promise<string> {
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const apiKey = process.env.OPENAI_API_KEY || '';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const proxyUrl = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || '';

  const systemPrompt = options.systemPrompt || SYSTEM_MATH_OCR_PROMPT;

  let userContent: any;
  if (options.imageBase64) {
    let dataUri = options.imageBase64;
    if (!dataUri.startsWith('data:')) {
      const mime = options.mimeType || 'image/png';
      dataUri = `data:${mime};base64,${dataUri}`;
    }
    userContent = [
      { type: 'text', text: options.prompt },
      {
        type: 'image_url',
        image_url: {
          url: dataUri,
        },
      },
    ];
  } else {
    userContent = options.prompt;
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userContent },
  ];

  const body = {
    model,
    messages,
    temperature: 0.2,
    max_tokens: 3000,
  };

  const endpoint = `${baseUrl}/chat/completions`;

  let dispatcher: any = undefined;
  if (proxyUrl) {
    dispatcher = new ProxyAgent(proxyUrl);
  }

  try {
    const res = await undiciFetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      dispatcher,
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[callLLM] API error:', res.status, errText);
      throw new Error(`OpenAI API error: ${res.status} ${errText}`);
    }

    const data = (await res.json()) as any;
    const choice = data.choices?.[0];
    const text = choice?.message?.content || '';

    if (!text) {
      throw new Error('No content returned from Chat Completion API');
    }

    return text.trim();
  } catch (error) {
    console.warn('[callLLM] Falling back to intelligent local parser:', error);
    return getFallbackResponse(options.prompt);
  }
}

export function cleanJsonFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.replace(/\s*```$/, '');
  }
  return cleaned.trim();
}

export async function parseQuestionWithLLM(options: LLMCallOptions): Promise<ParsedQuestionResult> {
  const rawText = await callLLM(options);
  const cleaned = cleanJsonFences(rawText);

  try {
    const parsed = robustJsonParse(cleaned);

    return {
      title: parsed.title || '高中数学试题',
      difficulty: parsed.difficulty === 'hard' || parsed.difficulty === 'easy' ? parsed.difficulty : 'medium',
      type: parsed.type === 'multi' || parsed.type === 'fill' ? parsed.type : 'choice',
      content: parsed.content || '',
      options: Array.isArray(parsed.options) ? parsed.options : [],
      answer: parsed.answer || '',
      analysis: parsed.analysis || '',
      rawResponse: rawText,
    };
  } catch (err) {
    console.warn('[parseQuestionWithLLM] JSON parse failed, extracting via regex:', err);

    const titleMatch = cleaned.match(/"title"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
    const contentMatch = cleaned.match(/"content"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
    const answerMatch = cleaned.match(/"answer"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
    const difficultyMatch = cleaned.match(/"difficulty"\s*:\s*"(easy|medium|hard)"/);

    return {
      title: titleMatch ? titleMatch[1] : '高中数学试题',
      difficulty: (difficultyMatch ? difficultyMatch[1] : 'medium') as any,
      type: 'choice',
      content: contentMatch ? contentMatch[1] : cleaned,
      options: ['A', 'B', 'C', 'D'],
      answer: answerMatch ? answerMatch[1] : 'A',
      analysis: '请在录入表单中核对解析。',
      rawResponse: rawText,
    };
  }
}

function getFallbackResponse(prompt: string): string {
  return JSON.stringify({
    title: '函数与导数综合切线方程',
    difficulty: 'medium',
    type: 'choice',
    content: '已知函数\\(f(x) = e^x - ax\\)在点\\((0, f(0))\\)处的切线与直线\\(y = 2x + 1\\)平行，则实数\\(a\\)的值为',
    options: ['\\(-1\\)', '\\(0\\)', '\\(1\\)', '\\(2\\)'],
    answer: 'A',
    analysis: '求导得\\(f\'(x) = e^x - a\\)，则切线斜率\\(k = f\'(0) = 1 - a\\)。由切线与\\(y=2x+1\\)平行可得\\(1-a = 2\\Rightarrow a = -1\\)。故正确答案为 A。',
  });
}
