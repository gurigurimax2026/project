#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import {
  initStore,
  loadStore,
  saveStore,
  addEntry,
  deleteEntry,
  searchEntries,
  getEntriesByType
} from './store.js';
import { writeClaudeMd, exportForClaudeAi } from './generator.js';
import { KnowledgeType, KnowledgeStore } from './types.js';

// デフォルトのナレッジ保存先（ユーザーのホームディレクトリ）
const DEFAULT_KNOWLEDGE_DIR = path.join(os.homedir(), '.claude-memory');

// 環境変数でカスタムパスを指定可能
const KNOWLEDGE_DIR = process.env.CLAUDE_MEMORY_DIR || DEFAULT_KNOWLEDGE_DIR;

const VALID_TYPES: KnowledgeType[] = ['idea', 'knowledge', 'log', 'skill', 'context-candidate'];

const TYPE_LABELS: Record<KnowledgeType, string> = {
  idea: 'アイデア',
  knowledge: '外部知識',
  log: '会話ログ',
  skill: 'スキル',
  'context-candidate': '軸の候補'
};

const OUTPUT_PATHS: Record<KnowledgeType, string> = {
  idea: 'ideas/inbox.md',
  knowledge: 'knowledge/sources/auto.md',
  log: 'logs/auto.md',
  skill: '.claude/skills/auto-skills.md',
  'context-candidate': 'ideas/context-candidates.md'
};

// ストアを取得または初期化
function getOrCreateStore(): KnowledgeStore {
  let store = loadStore(KNOWLEDGE_DIR);
  if (!store) {
    store = initStore('My Knowledge Base', KNOWLEDGE_DIR);
  }
  return store;
}

// MCPサーバーを作成
const server = new McpServer({
  name: 'claude-memory',
  version: '0.3.0'
});

// ========================================
// Tool: memory_add
// ========================================
server.tool(
  'memory_add',
  'ナレッジを追加します。自動的に適切なフォルダに振り分けられます。',
  {
    type: z.enum(['idea', 'knowledge', 'log', 'skill', 'context-candidate'])
      .describe('ナレッジの種類: idea(アイデア→ideas/), knowledge(外部知識→knowledge/), log(会話ログ→logs/), skill(スキル→.claude/skills/), context-candidate(軸の候補→昇格待ち)'),
    content: z.string().min(1).describe('保存する内容'),
    tags: z.array(z.string()).optional().describe('タグの配列（オプション）')
  },
  async ({ type, content, tags }) => {
    const store = getOrCreateStore();
    const entry = addEntry(store, type, content, tags || []);
    saveStore(store, KNOWLEDGE_DIR);
    writeClaudeMd(store, KNOWLEDGE_DIR);

    const lifeRepoDir = path.dirname(KNOWLEDGE_DIR);
    const outputPath = OUTPUT_PATHS[type];

    return {
      content: [
        {
          type: 'text' as const,
          text: `✓ 保存しました

タイプ: ${TYPE_LABELS[type]}
保存先: ${outputPath}
ID: ${entry.id}
${tags && tags.length > 0 ? `タグ: ${tags.join(', ')}` : ''}

内容: ${content.substring(0, 100)}${content.length > 100 ? '...' : ''}`
        }
      ]
    };
  }
);

// ========================================
// Tool: memory_search
// ========================================
server.tool(
  'memory_search',
  'キーワードでナレッジを検索します。',
  {
    query: z.string().min(1).describe('検索キーワード'),
    type: z.enum(['idea', 'knowledge', 'log', 'skill', 'context-candidate']).optional()
      .describe('特定のタイプで絞り込む（オプション）')
  },
  async ({ query, type }) => {
    const store = loadStore(KNOWLEDGE_DIR);
    if (!store) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'ナレッジベースが初期化されていません。memory_add で最初のナレッジを追加してください。'
          }
        ]
      };
    }

    const results = searchEntries(store, { query, type });

    if (results.length === 0) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `「${query}」に一致するナレッジは見つかりませんでした。`
          }
        ]
      };
    }

    const formatted = results.map(entry => {
      const date = new Date(entry.createdAt).toLocaleDateString('ja-JP');
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
      return `【${TYPE_LABELS[entry.type]}】${entry.id} (${date})${tags}
   ${entry.content}`;
    }).join('\n\n');

    return {
      content: [
        {
          type: 'text' as const,
          text: `検索結果: 「${query}」 (${results.length}件)

${formatted}`
        }
      ]
    };
  }
);

// ========================================
// Tool: memory_list
// ========================================
server.tool(
  'memory_list',
  'ナレッジの一覧を取得します。タイプで絞り込むことができます。',
  {
    type: z.enum(['idea', 'knowledge', 'log', 'skill', 'context-candidate', 'all']).optional()
      .describe('取得するナレッジのタイプ。allまたは省略で全件取得')
  },
  async ({ type }) => {
    const store = loadStore(KNOWLEDGE_DIR);
    if (!store) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'ナレッジベースが初期化されていません。memory_add で最初のナレッジを追加してください。'
          }
        ]
      };
    }

    let entries = store.entries;
    if (type && type !== 'all') {
      entries = getEntriesByType(store, type);
    }

    if (entries.length === 0) {
      return {
        content: [
          {
            type: 'text' as const,
            text: type && type !== 'all'
              ? `${TYPE_LABELS[type]}のナレッジはありません。`
              : 'ナレッジがありません。'
          }
        ]
      };
    }

    // 統計情報
    const counts: Record<string, number> = {
      idea: 0,
      knowledge: 0,
      log: 0,
      skill: 0,
      'context-candidate': 0
    };
    store.entries.forEach(e => counts[e.type]++);

    const stats = `📊 統計: 💡アイデア${counts.idea} 📚知識${counts.knowledge} 📝ログ${counts.log} ⚙️スキル${counts.skill} 🎯軸候補${counts['context-candidate']} (計${store.entries.length})`;

    const formatted = entries.map(entry => {
      const date = new Date(entry.createdAt).toLocaleDateString('ja-JP');
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
      const typeEmoji = {
        idea: '💡',
        knowledge: '📚',
        log: '📝',
        skill: '⚙️',
        'context-candidate': '🎯'
      }[entry.type];
      return `${typeEmoji} ${entry.id} (${date})${tags}
   ${entry.content.substring(0, 80)}${entry.content.length > 80 ? '...' : ''}`;
    }).join('\n\n');

    return {
      content: [
        {
          type: 'text' as const,
          text: `${store.projectName} のナレッジ

${stats}

${formatted}`
        }
      ]
    };
  }
);

// ========================================
// Tool: memory_delete
// ========================================
server.tool(
  'memory_delete',
  '指定したIDのナレッジを削除します。',
  {
    id: z.string().min(1).describe('削除するナレッジのID')
  },
  async ({ id }) => {
    const store = loadStore(KNOWLEDGE_DIR);
    if (!store) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'ナレッジベースが初期化されていません。'
          }
        ]
      };
    }

    // 削除前に内容を取得
    const entry = store.entries.find(e => e.id === id);
    if (!entry) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `ID「${id}」のナレッジが見つかりません。memory_list で一覧を確認してください。`
          }
        ]
      };
    }

    const deleted = deleteEntry(store, id);
    if (deleted) {
      saveStore(store, KNOWLEDGE_DIR);
      writeClaudeMd(store, KNOWLEDGE_DIR);

      return {
        content: [
          {
            type: 'text' as const,
            text: `✓ ナレッジを削除しました

ID: ${id}
タイプ: ${TYPE_LABELS[entry.type]}
内容: ${entry.content}`
          }
        ]
      };
    }

    return {
      content: [
        {
          type: 'text' as const,
          text: `削除に失敗しました: ${id}`
        }
      ]
    };
  }
);

// ========================================
// Tool: promote_to_context
// ========================================
server.tool(
  'promote_to_context',
  '軸の候補（context-candidate）を正式な軸（context/）に昇格させます。GURIの許可が必要です。',
  {
    id: z.string().min(1).describe('昇格させるナレッジのID'),
    filename: z.string().optional().describe('保存するファイル名（省略時は自動生成）')
  },
  async ({ id, filename }) => {
    const store = loadStore(KNOWLEDGE_DIR);
    if (!store) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'ナレッジベースが初期化されていません。'
          }
        ]
      };
    }

    const entry = store.entries.find(e => e.id === id);
    if (!entry) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `ID「${id}」のナレッジが見つかりません。`
          }
        ]
      };
    }

    if (entry.type !== 'context-candidate') {
      return {
        content: [
          {
            type: 'text' as const,
            text: `このナレッジは「${TYPE_LABELS[entry.type]}」です。昇格できるのは「軸の候補」のみです。`
          }
        ]
      };
    }

    // context/ にファイルを作成
    const lifeRepoDir = path.dirname(KNOWLEDGE_DIR);
    const contextDir = path.join(lifeRepoDir, 'context');

    if (!fs.existsSync(contextDir)) {
      fs.mkdirSync(contextDir, { recursive: true });
    }

    // ファイル名を決定
    const baseName = filename || entry.tags[0] || `context-${Date.now()}`;
    const safeFileName = baseName.replace(/[^a-zA-Z0-9\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF_-]/g, '_');
    const filePath = path.join(contextDir, `${safeFileName}.md`);

    // ファイル内容を作成
    const content = `# ${entry.tags[0] || '軸'}

${entry.content}

---
> 昇格日: ${new Date().toLocaleDateString('ja-JP')}
> 元ID: ${entry.id}
`;

    fs.writeFileSync(filePath, content, 'utf-8');

    // 元のエントリを削除
    deleteEntry(store, id);
    saveStore(store, KNOWLEDGE_DIR);
    writeClaudeMd(store, KNOWLEDGE_DIR);

    return {
      content: [
        {
          type: 'text' as const,
          text: `✓ 軸に昇格しました

保存先: context/${safeFileName}.md
内容: ${entry.content.substring(0, 100)}${entry.content.length > 100 ? '...' : ''}

これでこの考えはGURIの正式な軸として保存されました。`
        }
      ]
    };
  }
);

// ========================================
// Tool: memory_export
// ========================================
server.tool(
  'memory_export',
  '各フォルダのファイルを再生成します。また、Claude.aiプロジェクト用のエクスポートも可能です。',
  {
    format: z.enum(['life_repo', 'claude_ai']).optional()
      .describe('出力形式: life_repo(デフォルト)でlife-repositoryの各フォルダに出力、claude_aiでClaude.aiアップロード用')
  },
  async ({ format = 'life_repo' }) => {
    const store = loadStore(KNOWLEDGE_DIR);
    if (!store) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'ナレッジベースが初期化されていません。memory_add で最初のナレッジを追加してください。'
          }
        ]
      };
    }

    if (format === 'claude_ai') {
      const exported = exportForClaudeAi(store);
      return {
        content: [
          {
            type: 'text' as const,
            text: `Claude.ai用エクスポート:

---
${exported}
---

上記の内容をClaude.aiのプロジェクトナレッジにコピー＆ペーストしてください。`
          }
        ]
      };
    }

    // life-repository の各フォルダに出力
    writeClaudeMd(store, KNOWLEDGE_DIR);

    const lifeRepoDir = path.dirname(KNOWLEDGE_DIR);
    const outputList = Object.entries(OUTPUT_PATHS)
      .map(([type, p]) => `- ${TYPE_LABELS[type as KnowledgeType]}: ${p}`)
      .join('\n');

    return {
      content: [
        {
          type: 'text' as const,
          text: `✓ life-repository に出力しました

出力先:
${outputList}

ナレッジ数: ${store.entries.length}件`
        }
      ]
    };
  }
);

// ========================================
// サーバー起動
// ========================================
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Claude Memory MCP Server started (v0.3.0 - life-repository対応)');
  console.error(`Knowledge directory: ${KNOWLEDGE_DIR}`);
}

main().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
