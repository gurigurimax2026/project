import * as fs from 'fs';
import * as path from 'path';
import { KnowledgeStore, KnowledgeType } from './types.js';
import { getEntriesByType } from './store.js';

const TYPE_LABELS: Record<KnowledgeType, string> = {
  idea: 'アイデア',
  decision: '決定事項',
  note: 'メモ',
  conversation: '会話サマリー',
  reference: '参考情報'
};

const TYPE_ORDER: KnowledgeType[] = ['decision', 'idea', 'conversation', 'note', 'reference'];

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
}

export function generateClaudeMd(store: KnowledgeStore): string {
  const lines: string[] = [];

  lines.push(`# ${store.projectName}`);
  lines.push('');
  lines.push('> このファイルは claude-memory によって自動生成されています。');
  lines.push('> 直接編集せず、`memory` コマンドを使用してください。');
  lines.push('');

  for (const type of TYPE_ORDER) {
    const entries = getEntriesByType(store, type);

    if (entries.length === 0) {
      continue;
    }

    lines.push(`## ${TYPE_LABELS[type]}`);
    lines.push('');

    for (const entry of entries) {
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
      const date = formatDate(entry.createdAt);

      if (type === 'conversation') {
        // 会話サマリーは引用形式で
        lines.push(`### ${date}${tags}`);
        lines.push('');
        entry.content.split('\n').forEach(line => {
          lines.push(`> ${line}`);
        });
        lines.push('');
      } else if (type === 'reference') {
        // 参考情報は詳細ブロックで
        lines.push(`<details>`);
        lines.push(`<summary>${date}${tags}</summary>`);
        lines.push('');
        lines.push(entry.content);
        lines.push('');
        lines.push(`</details>`);
        lines.push('');
      } else {
        // その他はリスト形式
        lines.push(`- ${entry.content}${tags} _(${date})_`);
      }
    }

    lines.push('');
  }

  return lines.join('\n');
}

export function writeClaudeMd(store: KnowledgeStore, baseDir: string = process.cwd()): void {
  const content = generateClaudeMd(store);
  const filePath = path.join(baseDir, 'CLAUDE.md');
  fs.writeFileSync(filePath, content, 'utf-8');
}

export function exportForClaudeAi(store: KnowledgeStore): string {
  const lines: string[] = [];

  lines.push(`# ${store.projectName} - ナレッジエクスポート`);
  lines.push('');
  lines.push(`エクスポート日時: ${new Date().toLocaleString('ja-JP')}`);
  lines.push('');

  for (const type of TYPE_ORDER) {
    const entries = getEntriesByType(store, type);

    if (entries.length === 0) {
      continue;
    }

    lines.push(`## ${TYPE_LABELS[type]}`);
    lines.push('');

    for (const entry of entries) {
      lines.push(`### ${formatDate(entry.createdAt)}`);
      if (entry.tags.length > 0) {
        lines.push(`タグ: ${entry.tags.join(', ')}`);
      }
      lines.push('');
      lines.push(entry.content);
      lines.push('');
      lines.push('---');
      lines.push('');
    }
  }

  return lines.join('\n');
}
