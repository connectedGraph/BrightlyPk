import fs from 'node:fs';
import path from 'node:path';
import { SENSITIVE_WORDS_BASE64 } from './default-words';

export interface AuditResult {
  passed: boolean;
  hasSensitive: boolean;
  sensitiveWords: string[];
  filteredText: string;
  originalText: string;
  matchedCount: number;
}

interface TrieNode {
  isEnd: boolean;
  word?: string;
  children: Map<string, TrieNode>;
}

// 常见用于绕过审查的干扰符号集合（空格、标点、特殊符号）
const NOISE_CHARS = new Set([
  ' ', '\t', '\r', '\n',
  '~', '`', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '-', '_', '+', '=',
  '{', '}', '[', ']', '|', '\\', ':', ';', '"', "'", '<', '>', ',', '.', '?', '/',
  '，', '。', '！', '？', '、', '…', '—', '～', '·', '（', '）', '【', '】', '《', '》', '“', '”', '‘', '’'
]);

function isNoiseChar(char: string): boolean {
  return NOISE_CHARS.has(char);
}

export class SensitiveWordCensor {
  private root: TrieNode = { isEnd: false, children: new Map() };
  private wordCount: number = 0;
  private isLoaded: boolean = false;
  private base64Size: number = 0;

  constructor() {
    this.init();
  }

  /**
   * 初始化敏感词库：从 Base64 编码文件加载，解码后构建高效前缀树 DFA
   */
  public init() {
    if (this.isLoaded) return;

    let base64Content = '';
    const filePath = path.join(process.cwd(), 'src/lib/audit/sensitive-words.base64');

    if (fs.existsSync(filePath)) {
      try {
        base64Content = fs.readFileSync(filePath, 'utf8').trim();
      } catch (err) {
        console.warn('⚠️ [Censor] 读取 sensitive-words.base64 失败，回退至内嵌 Base64 数据:', err);
      }
    }

    if (!base64Content) {
      base64Content = SENSITIVE_WORDS_BASE64;
    }

    this.loadFromBase64(base64Content);
    this.isLoaded = true;
  }

  /**
   * 从 Base64 字符串解码并注入词库
   */
  public loadFromBase64(base64Str: string): number {
    try {
      this.base64Size = base64Str.length;
      const rawText = Buffer.from(base64Str, 'base64').toString('utf8');
      const lines = rawText.split('\n');
      let added = 0;

      for (const line of lines) {
        const word = line.trim().toLowerCase();
        if (word && word.length > 0) {
          this.insertWord(word);
          added++;
        }
      }

      console.log(`🛡️ [Censor] 敏感词库构建就绪：已解码并加载 ${this.wordCount} 个敏感词 (Base64 大小: ${this.base64Size} 字节)`);
      return added;
    } catch (err) {
      console.error('❌ [Censor] Base64 解码构建敏感词库失败:', err);
      return 0;
    }
  }

  /**
   * 插入单个词汇到 Trie 树
   */
  private insertWord(word: string) {
    let curr = this.root;
    for (let i = 0; i < word.length; i++) {
      const char = word[i];
      let next = curr.children.get(char);
      if (!next) {
        next = { isEnd: false, children: new Map() };
        curr.children.set(char, next);
      }
      curr = next;
    }
    if (!curr.isEnd) {
      curr.isEnd = true;
      curr.word = word;
      this.wordCount++;
    }
  }

  /**
   * 审查文本核心算法（DFA 算法 + 防特殊符号绕过）：
   * 返回详细审计结果，包含是否通过、检出的敏感词、掩码脱敏后文本等
   */
  public check(text: string, maskChar: string = '*'): AuditResult {
    if (!text || typeof text !== 'string') {
      return {
        passed: true,
        hasSensitive: false,
        sensitiveWords: [],
        filteredText: text || '',
        originalText: text || '',
        matchedCount: 0,
      };
    }

    const n = text.length;
    const matchedRanges: { start: number; end: number; word: string }[] = [];
    const matchedWordSet = new Set<string>();

    for (let i = 0; i < n; i++) {
      let curr = this.root;
      let j = i;
      let lastMatchEnd = -1;
      let matchedWord = '';

      while (j < n) {
        const rawChar = text[j];
        const normalizedChar = rawChar.toLowerCase();

        // 遇到干扰字符（如空格、点、符号），且已经匹配了部分词首字符时，允许跳过干扰符以防止绕过（例如 "傻.逼"、"f u c k"）
        if (curr !== this.root && isNoiseChar(normalizedChar)) {
          j++;
          continue;
        }

        const next = curr.children.get(normalizedChar);
        if (!next) {
          break;
        }

        curr = next;
        if (curr.isEnd && curr.word) {
          lastMatchEnd = j;
          matchedWord = curr.word;
        }
        j++;
      }

      if (lastMatchEnd !== -1) {
        matchedRanges.push({ start: i, end: lastMatchEnd, word: matchedWord });
        matchedWordSet.add(matchedWord);
        // 跳跃到匹配词尾后继续检测，防止重复叠加
        i = lastMatchEnd;
      }
    }

    const hasSensitive = matchedRanges.length > 0;

    // 构建脱敏文本：将检出的敏感区间整体替换为对应长度的掩码字符
    let filteredText = '';
    let curIndex = 0;

    for (const range of matchedRanges) {
      if (range.start > curIndex) {
        filteredText += text.slice(curIndex, range.start);
      }
      const matchLen = range.end - range.start + 1;
      filteredText += maskChar.repeat(matchLen);
      curIndex = range.end + 1;
    }

    if (curIndex < text.length) {
      filteredText += text.slice(curIndex);
    }

    return {
      passed: !hasSensitive,
      hasSensitive,
      sensitiveWords: Array.from(matchedWordSet),
      filteredText: hasSensitive ? filteredText : text,
      originalText: text,
      matchedCount: matchedRanges.length,
    };
  }

  /**
   * 快捷过滤方法
   */
  public filter(text: string, maskChar: string = '*'): string {
    return this.check(text, maskChar).filteredText;
  }

  /**
   * 快速判断是否包含敏感词
   */
  public hasSensitive(text: string): boolean {
    return this.check(text).hasSensitive;
  }

  /**
   * 获取当前词库统计信息
   */
  public getStats() {
    return {
      wordCount: this.wordCount,
      base64Bytes: this.base64Size,
      storageFormat: 'base64',
      initialized: this.isLoaded,
    };
  }
}

// 单例导出
export const censorEngine = new SensitiveWordCensor();
