import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const db = await getDatabaseAdapter();
    const errors = await db.errorBank.listByUser(user.id);

    let md = `# 📚 ${user.username} 的错题本导出\n\n`;
    md += `> 导出时间：${new Date().toLocaleString()}\n`;
    md += `> 错题总数：${errors.length} 道\n\n---\n\n`;

    if (errors.length === 0) {
      md += `目前错题本为空，继续保持！\n`;
    } else {
      errors.forEach((err, idx) => {
        const q = err.question;
        md += `### ${idx + 1}. ${q ? q.title : '数学错题'} (难度: ${q?.difficulty || '中等'})\n\n`;
        if (q?.content) {
          md += `**【题目】**\n\n${q.content}\n\n`;
        }
        if (q?.options && q.options.length > 0) {
          md += `**【选项】**\n\n`;
          q.options.forEach((opt, oIdx) => {
            const letter = String.fromCharCode(65 + oIdx);
            md += `- **${letter}.** ${opt}\n`;
          });
          md += `\n`;
        }
        md += `> **你的作答**：\`${err.userAnswer || '未作答'}\`  \n`;
        md += `> **正确答案**：\`${err.correctAnswer || q?.answer || ''}\`  \n\n`;
        if (q?.analysis) {
          md += `**【详细解析】**\n\n${q.analysis}\n\n`;
        }
        if (err.errorReason) {
          md += `> **错因小结**：${err.errorReason}\n\n`;
        }
        md += `---\n\n`;
      });
    }

    return new Response(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="BrightlyPK-ErrorBank-${Date.now()}.md"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
