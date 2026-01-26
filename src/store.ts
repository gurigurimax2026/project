import * as fs from 'fs';
import * as path from 'path';
import { KnowledgeStore, KnowledgeEntry, KnowledgeType, SearchOptions } from './types.js';

const STORE_DIR = '.memory';
const STORE_FILE = 'knowledge.json';

function getStorePath(baseDir: string = process.cwd()): string {
  return path.join(baseDir, STORE_DIR, STORE_FILE);
}

function getStoreDir(baseDir: string = process.cwd()): string {
  return path.join(baseDir, STORE_DIR);
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
}

export function initStore(projectName: string, baseDir: string = process.cwd()): KnowledgeStore {
  const storeDir = getStoreDir(baseDir);

  if (!fs.existsSync(storeDir)) {
    fs.mkdirSync(storeDir, { recursive: true });
  }

  const store: KnowledgeStore = {
    version: '1.0.0',
    projectName,
    entries: []
  };

  saveStore(store, baseDir);
  return store;
}

export function loadStore(baseDir: string = process.cwd()): KnowledgeStore | null {
  const storePath = getStorePath(baseDir);

  if (!fs.existsSync(storePath)) {
    return null;
  }

  const data = fs.readFileSync(storePath, 'utf-8');
  return JSON.parse(data) as KnowledgeStore;
}

export function saveStore(store: KnowledgeStore, baseDir: string = process.cwd()): void {
  const storeDir = getStoreDir(baseDir);
  const storePath = getStorePath(baseDir);

  if (!fs.existsSync(storeDir)) {
    fs.mkdirSync(storeDir, { recursive: true });
  }

  fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf-8');
}

export function addEntry(
  store: KnowledgeStore,
  type: KnowledgeType,
  content: string,
  tags: string[] = []
): KnowledgeEntry {
  const now = new Date().toISOString();

  const entry: KnowledgeEntry = {
    id: generateId(),
    type,
    content,
    tags,
    createdAt: now,
    updatedAt: now
  };

  store.entries.push(entry);
  return entry;
}

export function updateEntry(
  store: KnowledgeStore,
  id: string,
  content: string,
  tags?: string[]
): KnowledgeEntry | null {
  const entry = store.entries.find(e => e.id === id);

  if (!entry) {
    return null;
  }

  entry.content = content;
  entry.updatedAt = new Date().toISOString();

  if (tags !== undefined) {
    entry.tags = tags;
  }

  return entry;
}

export function deleteEntry(store: KnowledgeStore, id: string): boolean {
  const index = store.entries.findIndex(e => e.id === id);

  if (index === -1) {
    return false;
  }

  store.entries.splice(index, 1);
  return true;
}

export function searchEntries(store: KnowledgeStore, options: SearchOptions): KnowledgeEntry[] {
  let results = [...store.entries];

  if (options.type) {
    results = results.filter(e => e.type === options.type);
  }

  if (options.tags && options.tags.length > 0) {
    results = results.filter(e =>
      options.tags!.some(tag => e.tags.includes(tag))
    );
  }

  if (options.query) {
    const queryLower = options.query.toLowerCase();
    results = results.filter(e =>
      e.content.toLowerCase().includes(queryLower) ||
      e.tags.some(tag => tag.toLowerCase().includes(queryLower))
    );
  }

  // 新しい順にソート
  results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return results;
}

export function getEntriesByType(store: KnowledgeStore, type: KnowledgeType): KnowledgeEntry[] {
  return store.entries
    .filter(e => e.type === type)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
