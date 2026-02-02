#!/usr/bin/env node
import { Command } from 'commander';
import { initStore, loadStore, saveStore, addEntry, deleteEntry, searchEntries, updateEntry } from './store.js';
import { writeClaudeMd, exportForClaudeAi } from './generator.js';
import { KnowledgeType } from './types.js';
import * as fs from 'fs';
import * as path from 'path';

const program = new Command();

program
  .name('memory')
  .description('Claude Codeに長期記憶を持たせるためのナレッジ管理ツール（life-repository対応）')
  .version('0.3.0');

// 初期化
program
  .command('init')
  .description('プロジェクトのメモリを初期化')
  .argument('<project-name>', 'プロジェクト名')
  .action((projectName: string) => {
    const existing = loadStore();
    if (existing) {
      console.error('エラー: このディレクトリには既にメモリが存在します');
      process.exit(1);
    }

    initStore(projectName);
    writeClaudeMd(initStore(projectName));
    console.log(`✓ メモリを初期化しました: ${projectName}`);
    console.log('  .memory/knowledge.json が作成されました');
    console.log('  各フォルダにファイルが生成されました');
  });

// 追加
program
  .command('add')
  .description('ナレッジを追加')
  .argument('<type>', 'タイプ (idea | knowledge | log | skill | context-candidate)')
  .argument('<content>', '内容')
  .option('-t, --tags <tags>', 'タグ（カンマ区切り）')
  .action((type: string, content: string, options: { tags?: string }) => {
    const validTypes: KnowledgeType[] = ['idea', 'knowledge', 'log', 'skill', 'context-candidate'];
    if (!validTypes.includes(type as KnowledgeType)) {
      console.error(`エラー: 無効なタイプです。有効なタイプ: ${validTypes.join(', ')}`);
      process.exit(1);
    }

    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません。先に `memory init <project-name>` を実行してください');
      process.exit(1);
    }

    const tags = options.tags ? options.tags.split(',').map(t => t.trim()) : [];
    const entry = addEntry(store, type as KnowledgeType, content, tags);
    saveStore(store);
    writeClaudeMd(store);

    console.log(`✓ 追加しました (ID: ${entry.id})`);
    console.log(`  タイプ: ${type}`);
    console.log(`  内容: ${content}`);
    if (tags.length > 0) {
      console.log(`  タグ: ${tags.join(', ')}`);
    }
  });

// 一覧表示
program
  .command('list')
  .description('ナレッジ一覧を表示')
  .option('-t, --type <type>', 'タイプでフィルタ')
  .action((options: { type?: string }) => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    let entries = store.entries;
    if (options.type) {
      entries = entries.filter(e => e.type === options.type);
    }

    if (entries.length === 0) {
      console.log('ナレッジがありません');
      return;
    }

    console.log(`\n${store.projectName} のナレッジ (${entries.length}件)\n`);

    const typeLabels: Record<KnowledgeType, string> = {
      idea: '💡 アイデア',
      knowledge: '📚 外部知識',
      log: '📝 ログ',
      skill: '⚙️ スキル',
      'context-candidate': '🎯 軸候補'
    };

    for (const entry of entries) {
      const date = new Date(entry.createdAt).toLocaleDateString('ja-JP');
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';
      const preview = entry.content.length > 60
        ? entry.content.substring(0, 60) + '...'
        : entry.content;

      console.log(`${typeLabels[entry.type]} ${entry.id}`);
      console.log(`   ${preview}${tags}`);
      console.log(`   ${date}`);
      console.log('');
    }
  });

// 検索
program
  .command('search')
  .description('ナレッジを検索')
  .argument('<query>', '検索クエリ')
  .option('-t, --type <type>', 'タイプでフィルタ')
  .action((query: string, options: { type?: string }) => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    const results = searchEntries(store, {
      query,
      type: options.type as KnowledgeType | undefined
    });

    if (results.length === 0) {
      console.log(`"${query}" に一致するナレッジはありません`);
      return;
    }

    console.log(`\n検索結果: "${query}" (${results.length}件)\n`);

    for (const entry of results) {
      const date = new Date(entry.createdAt).toLocaleDateString('ja-JP');
      const tags = entry.tags.length > 0 ? ` [${entry.tags.join(', ')}]` : '';

      console.log(`[${entry.type}] ${entry.id} (${date})${tags}`);
      console.log(`   ${entry.content}`);
      console.log('');
    }
  });

// 削除
program
  .command('delete')
  .description('ナレッジを削除')
  .argument('<id>', 'ナレッジID')
  .action((id: string) => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    const deleted = deleteEntry(store, id);
    if (!deleted) {
      console.error(`エラー: ID "${id}" のナレッジが見つかりません`);
      process.exit(1);
    }

    saveStore(store);
    writeClaudeMd(store);
    console.log(`✓ 削除しました: ${id}`);
  });

// 編集
program
  .command('edit')
  .description('ナレッジを編集')
  .argument('<id>', 'ナレッジID')
  .argument('<content>', '新しい内容')
  .option('-t, --tags <tags>', '新しいタグ（カンマ区切り）')
  .action((id: string, content: string, options: { tags?: string }) => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    const tags = options.tags ? options.tags.split(',').map(t => t.trim()) : undefined;
    const updated = updateEntry(store, id, content, tags);

    if (!updated) {
      console.error(`エラー: ID "${id}" のナレッジが見つかりません`);
      process.exit(1);
    }

    saveStore(store);
    writeClaudeMd(store);
    console.log(`✓ 更新しました: ${id}`);
  });

// CLAUDE.md を再生成
program
  .command('sync')
  .description('各フォルダのファイルを再生成')
  .action(() => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    writeClaudeMd(store);
    console.log('✓ ファイルを更新しました');
  });

// エクスポート（Claude.ai用）
program
  .command('export')
  .description('Claude.aiにアップロード可能な形式でエクスポート')
  .option('-o, --output <file>', '出力ファイル名', 'knowledge-export.md')
  .action((options: { output: string }) => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    const content = exportForClaudeAi(store);
    fs.writeFileSync(options.output, content, 'utf-8');
    console.log(`✓ エクスポートしました: ${options.output}`);
    console.log('  このファイルをClaude.aiのプロジェクトにアップロードできます');
  });

// 統計情報
program
  .command('stats')
  .description('ナレッジの統計情報を表示')
  .action(() => {
    const store = loadStore();
    if (!store) {
      console.error('エラー: メモリが初期化されていません');
      process.exit(1);
    }

    const counts: Record<string, number> = {
      idea: 0,
      knowledge: 0,
      log: 0,
      skill: 0,
      'context-candidate': 0
    };

    for (const entry of store.entries) {
      counts[entry.type]++;
    }

    console.log(`\n${store.projectName} の統計\n`);
    console.log(`  💡 アイデア:    ${counts.idea}`);
    console.log(`  📚 外部知識:    ${counts.knowledge}`);
    console.log(`  📝 ログ:        ${counts.log}`);
    console.log(`  ⚙️ スキル:      ${counts.skill}`);
    console.log(`  🎯 軸候補:      ${counts['context-candidate']}`);
    console.log(`  ─────────────────`);
    console.log(`  合計:           ${store.entries.length}`);
  });

program.parse();
