import * as fs from 'fs';
import * as path from 'path';
import { KnowledgeStore, KnowledgeType, KnowledgeEntry } from './types.js';
import { getEntriesByType } from './store.js';

const TYPE_LABELS: Record<KnowledgeType, string> = {
  idea: 'アイデア',
  knowledge: '外部知識',
  log: '会話ログ',
  skill: 'スキル',
  'context-candidate': '軸の候補'
};

// life-repository 内の出力先マッピング
const OUTPUT_PATHS: Record<KnowledgeType, string> = {
  idea: 'ideas/inbox.md',
  knowledge: 'knowledge/sources/auto.md',
  log: 'logs/auto.md',
  skill: '.claude/skills/auto-skills.md',
  'context-candidate': 'ideas/context-candidates.md'
};

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
}

function ensureDirectoryExists(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function generateFileContent(entries: KnowledgeEntry[], type: KnowledgeType): string {
  const lines: string[] = [];
  const label = TYPE_LABELS[type];

  lines.push(`# ${label}`);
  lines.push('');
  lines.push('> このファイルは claude-memory によって自動生成されています。');
  lines.push('');

  if (entries.length === 0) {
    lines.push('（まだ項目がありません）');
    return lines.join('\n');
  }

  for (const entry of entries) {
    const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
    const date = formatDate(entry.createdAt);

    if (type === 'log') {
      // ログは引用形式で
      lines.push(`### ${date}${tags}`);
      lines.push('');
      entry.content.split('\n').forEach(line => {
        lines.push(`> ${line}`);
      });
      lines.push('');
    } else if (type === 'skill') {
      // スキルはコードブロック形式で
      lines.push(`## ${entry.tags[0] || 'スキル'} _(${date})_`);
      lines.push('');
      lines.push(entry.content);
      lines.push('');
      lines.push('---');
      lines.push('');
    } else if (type === 'context-candidate') {
      // 軸の候補は詳細ブロックで（昇格待ちとわかるように）
      lines.push(`### 【昇格待ち】${date}${tags}`);
      lines.push('');
      lines.push(entry.content);
      lines.push('');
      lines.push(`> ID: ${entry.id}（昇格するには promote_to_context を使用）`);
      lines.push('');
      lines.push('---');
      lines.push('');
    } else {
      // その他はリスト形式
      lines.push(`- ${entry.content}${tags} _(${date})_ [ID: ${entry.id}]`);
    }
  }

  return lines.join('\n');
}

// タイプ別にファイルを書き出す
export function writeToLifeRepo(store: KnowledgeStore, memoryDir: string): void {
  // memoryDir は life-repository/.memory/ なので、親ディレクトリが life-repository
  const lifeRepoDir = path.dirname(memoryDir);

  for (const type of Object.keys(OUTPUT_PATHS) as KnowledgeType[]) {
    const entries = getEntriesByType(store, type);
    const outputPath = path.join(lifeRepoDir, OUTPUT_PATHS[type]);

    ensureDirectoryExists(outputPath);
    const content = generateFileContent(entries, type);
    fs.writeFileSync(outputPath, content, 'utf-8');
  }
}

// 後方互換性のため、CLAUDE.md も生成（サマリー版）
export function generateClaudeMd(store: KnowledgeStore): string {
  const lines: string[] = [];

  lines.push(`# ${store.projectName}`);
  lines.push('');
  lines.push('> このファイルは claude-memory によって自動生成されています。');
  lines.push('> 詳細は各フォルダのファイルを参照してください。');
  lines.push('');

  // 統計情報
  const counts: Record<string, number> = {};
  for (const type of Object.keys(TYPE_LABELS) as KnowledgeType[]) {
    counts[type] = getEntriesByType(store, type).length;
  }

  lines.push('## 保存状況');
  lines.push('');
  lines.push('| カテゴリ | 件数 | 場所 |');
  lines.push('|---------|------|------|');
  for (const type of Object.keys(TYPE_LABELS) as KnowledgeType[]) {
    lines.push(`| ${TYPE_LABELS[type]} | ${counts[type]}件 | ${OUTPUT_PATHS[type]} |`);
  }
  lines.push('');

  return lines.join('\n');
}

export function writeClaudeMd(store: KnowledgeStore, baseDir: string = process.cwd()): void {
  // 新しい振り分け機能を実行
  writeToLifeRepo(store, baseDir);

  // サマリー版 CLAUDE.md も生成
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

  for (const type of Object.keys(TYPE_LABELS) as KnowledgeType[]) {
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
