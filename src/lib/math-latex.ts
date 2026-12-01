import katex from 'katex';

const FORMULA_RE = /\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|\\\(([\s\S]*?)\\\)|\$([^\$\n]+?)\$/g;

/**
 * 将混有 LaTeX 的文本渲染为 HTML。
 *
 * 注意：KaTeX 生成的 SVG path 的 d 属性里本身包含换行符，
 * 因此不能先渲染公式、再对整段 HTML 做 \n -> <br/> 替换，
 * 否则根号等 SVG 图形会被破坏（表现为只显示根号里的数字）。
 * 这里先把所有公式替换成占位符，处理完普通文本换行后再还原。
 */
export function renderLatexToHtml(text: string): string {
  if (!text) return '';

  const rendered: string[] = [];

  // 1. 先抽离并渲染所有块级 / 行内公式，用占位符代替
  let processed = text.replace(FORMULA_RE, (match, block1, block2, inline1, inline2) => {
    const isBlock = block1 !== undefined || block2 !== undefined;
    const eq = (block1 ?? block2 ?? inline1 ?? inline2 ?? '').trim();

    let html: string;
    try {
      html = katex.renderToString(eq, {
        displayMode: isBlock,
        throwOnError: false,
      });
    } catch {
      html = match;
    }

    if (isBlock) {
      html = `<div class="my-3 text-center overflow-x-auto">${html}</div>`;
    }

    const token = `\u0000MATH${rendered.length}\u0000`;
    rendered.push(html);
    return token;
  });

  // 2. 此时可以安全地把普通文本中的换行替换为 <br/>
  processed = processed.replace(/\n/g, '<br/>');

  // 3. 还原已渲染的公式 HTML
  processed = processed.replace(/\u0000MATH(\d+)\u0000/g, (_, index) => rendered[Number(index)] ?? '');

  return processed;
}
