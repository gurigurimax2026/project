# Claude Desktop 設定ガイド

## 設定ファイルの場所

### Windows
```
%APPDATA%\Claude\claude_desktop_config.json
```
（例: `C:\Users\<ユーザー名>\AppData\Roaming\Claude\claude_desktop_config.json`）

### macOS
```
~/Library/Application Support/Claude/claude_desktop_config.json
```

### Linux
```
~/.config/Claude/claude_desktop_config.json
```

---

## 設定例

### Windows

```json
{
  "mcpServers": {
    "claude-memory": {
      "command": "node",
      "args": ["C:\\path\\to\\claude-memory\\dist\\mcp-server.js"],
      "env": {
        "CLAUDE_MEMORY_DIR": "C:\\Users\\YourName\\.claude-memory"
      }
    }
  }
}
```

### macOS / Linux

```json
{
  "mcpServers": {
    "claude-memory": {
      "command": "node",
      "args": ["/path/to/claude-memory/dist/mcp-server.js"],
      "env": {
        "CLAUDE_MEMORY_DIR": "/Users/yourname/.claude-memory"
      }
    }
  }
}
```

---

## 環境変数

| 変数名 | 説明 | デフォルト値 |
|--------|------|-------------|
| `CLAUDE_MEMORY_DIR` | ナレッジの保存先ディレクトリ | `~/.claude-memory` |

---

## 複数プロジェクトで使う場合

プロジェクトごとに異なるナレッジベースを使いたい場合は、環境変数で切り替えます：

```json
{
  "mcpServers": {
    "memory-project-a": {
      "command": "node",
      "args": ["C:\\path\\to\\claude-memory\\dist\\mcp-server.js"],
      "env": {
        "CLAUDE_MEMORY_DIR": "C:\\Projects\\ProjectA\\.memory"
      }
    },
    "memory-project-b": {
      "command": "node",
      "args": ["C:\\path\\to\\claude-memory\\dist\\mcp-server.js"],
      "env": {
        "CLAUDE_MEMORY_DIR": "C:\\Projects\\ProjectB\\.memory"
      }
    }
  }
}
```

---

## 利用可能なツール

設定後、Claude Desktopで以下のツールが使えるようになります：

| ツール名 | 説明 |
|----------|------|
| `memory_add` | ナレッジを追加（タイプ: idea/decision/note/conversation/reference） |
| `memory_search` | キーワードでナレッジを検索 |
| `memory_list` | ナレッジ一覧を表示 |
| `memory_delete` | 指定したナレッジを削除 |
| `memory_export` | CLAUDE.mdを生成、またはClaude.ai用にエクスポート |

---

## 使用例

Claude Desktopで以下のように話しかけることができます：

- 「今日決めたこと：DBはPostgreSQLを使う、をメモリに保存して」
- 「認証に関するナレッジを検索して」
- 「これまでに保存したナレッジの一覧を見せて」
- 「CLAUDE.mdを更新して」

---

## トラブルシューティング

### サーバーが起動しない場合

1. Node.js v18以上がインストールされているか確認
2. `node --version` でバージョンを確認
3. `npm install` が完了しているか確認
4. パスが正しいか確認（特にWindowsのバックスラッシュ）

### ナレッジが見つからない場合

1. `CLAUDE_MEMORY_DIR` のパスを確認
2. `.memory/knowledge.json` が存在するか確認
3. 権限の問題がないか確認

### Claude Codeと共有したい場合

プロジェクトディレクトリに `.memory/` フォルダを作成し、
`CLAUDE_MEMORY_DIR` でそのパスを指定することで、
Claude DesktopとClaude Codeで同じナレッジを共有できます。
