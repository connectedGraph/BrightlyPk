import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { Question } from '../schema';

interface RawQuestion {
  id?: string;
  difficulty?: string;
  type?: string;
  title?: string;
  content?: string;
  options?: string[];
  answer?: string;
  analysis?: string;
}

export function loadSeedQuestions(): Question[] {
  const seedFiles = [
    // 开源版自带题库种子（252 道高中数学题，含解析与 LaTeX）
    path.join(process.cwd(), 'data/seed/questions.json'),
  ];

  const questionList: Question[] = [];
  const contentSet = new Set<string>();
  const idSet = new Set<string>();
  const now = new Date().toISOString();

  for (const filePath of seedFiles) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const rawList: RawQuestion[] = JSON.parse(content);

      for (const item of rawList) {
        if (!item.content && !item.title) continue;

        const title = (item.title || '高中数学试题').trim();
        const questionContent = (item.content || '').trim();
        const contentKey = `${title}__${questionContent.slice(0, 60)}`;

        if (contentSet.has(contentKey)) continue;
        contentSet.add(contentKey);

        let difficulty: Question['difficulty'] = 'medium';
        if (item.difficulty === 'easy' || item.difficulty === 'hard') {
          difficulty = item.difficulty;
        }

        let type: Question['type'] = 'choice';
        if (item.type === 'multi' || item.type === 'fill') {
          type = item.type;
        }

        let id = item.id?.trim();
        if (!id || idSet.has(id)) {
          id = `q_${uuidv4().slice(0, 8)}`;
        }
        idSet.add(id);

        questionList.push({
          id,
          title,
          content: questionContent,
          type,
          difficulty,
          options: Array.isArray(item.options) ? item.options : [],
          answer: item.answer || '',
          analysis: item.analysis || '',
          createdAt: now,
          updatedAt: now,
        });
      }
    } catch (err) {
      console.warn(`[Seed] Failed to parse ${filePath}:`, err);
    }
  }

  return questionList;
}
