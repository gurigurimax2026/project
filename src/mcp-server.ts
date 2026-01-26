#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import * as path from 'path';
import * as os from 'os';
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

const VALID_TYPES: KnowledgeType[] = ['idea', 'decision', 'note', 'conversation', 'reference'];

const TYPE_LABELS: Record<KnowledgeType, string> = {
  idea: 'アイデア',
  decision: '決定事項',
  note: 'メモ',
  conversation: '会話サマリー',
  reference: '参考情報'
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
  version: '0.2.0'
});

// ========================================
// Tool: memory_add
// ========================================
server.tool(
  'memory_add',
  'ナレッジを追加します。アイデア、決定事項、メモ、会話サマリー、参考情報などを保存できます。',
  {
    type: z.enum(['idea', 'decision', 'note', 'conversation', 'reference'])
      .describe('ナレッジの種類: idea(アイデア), decision(決定事項), note(メモ), conversation(会話サマリー), reference(参考情報)'),
    content: z.string().min(1).describe('保存する内容'),
    tags: z.array(z.string()).optional().describe('タグの配列（オプション）')
  },
  async ({ type, content, tags }) => {
    const store = getOrCreateStore();
    const entry = addEntry(store, type, content, tags || []);
    saveStore(store, KNOWLEDGE_DIR);
    writeClaudeMd(store, KNOWLEDGE_DIR);

    return {
      content: [
        {
          type: 'text' as const,
          text: `✓ ナレッジを追加しました

ID: ${entry.id}
タイプ: ${TYPE_LABELS[type]}
内容: ${content}
${tags && tags.length > 0 ? `タグ: ${tags.join(', ')}` : ''}
保存先: ${KNOWLEDGE_DIR}`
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
    type: z.enum(['idea', 'decision', 'note', 'conversation', 'reference']).optional()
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
    type: z.enum(['idea', 'decision', 'note', 'conversation', 'reference', 'all']).optional()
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
      decision: 0,
      note: 0,
      conversation: 0,
      reference: 0
    };
    store.entries.forEach(e => counts[e.type]++);

    const stats = `📊 統計: 💡${counts.idea} ✅${counts.decision} 📝${counts.note} 💬${counts.conversation} 📚${counts.reference} (計${store.entries.length})`;

    const formatted = entries.map(entry => {
      const date = new Date(entry.createdAt).toLocaleDateString('ja-JP');
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
      const typeEmoji = {
        idea: '💡',
        decision: '✅',
        note: '📝',
        conversation: '💬',
        reference: '📚'
      }[entry.type];
      return `${typeEmoji} ${entry.id} (${date})${tags}
   ${entry.content}`;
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
// Tool: memory_export
// ========================================
server.tool(
  'memory_export',
  'CLAUDE.mdを生成・更新します。また、Claude.aiプロジェクト用のエクスポートも可能です。',
  {
    format: z.enum(['claude_md', 'claude_ai']).optional()
      .describe('出力形式: claude_md(デフォルト)でCLAUDE.mdを更新、claude_aiでClaude.aiアップロード用')
  },
  async ({ format = 'claude_md' }) => {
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

    // CLAUDE.md を生成
    writeClaudeMd(store, KNOWLEDGE_DIR);
    const claudeMdPath = path.join(KNOWLEDGE_DIR, 'CLAUDE.md');

    return {
      content: [
        {
          type: 'text' as const,
          text: `✓ CLAUDE.md を更新しました

保存先: ${claudeMdPath}
ナレッジ数: ${store.entries.length}件

このファイルをプロジェクトのルートにコピーするか、
シンボリックリンクを作成することでClaude Codeが読み込みます。`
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
  console.error('Claude Memory MCP Server started');
  console.error(`Knowledge directory: ${KNOWLEDGE_DIR}`);
}

main().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
