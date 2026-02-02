export type KnowledgeType = 'idea' | 'knowledge' | 'log' | 'skill' | 'context-candidate';

export interface KnowledgeEntry {
  id: string;
  type: KnowledgeType;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeStore {
  version: string;
  projectName: string;
  entries: KnowledgeEntry[];
}

export interface SearchOptions {
  type?: KnowledgeType;
  tags?: string[];
  query?: string;
}
