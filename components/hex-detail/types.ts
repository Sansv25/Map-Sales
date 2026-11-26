import type { VisitStatus } from '@/lib/visitAuth';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface VisitRecord {
  poi_id: string;
  h3_index: string;
  status: VisitStatus;
  note: string;
  visited_at?: string;
  rep_label?: string;
}

export interface VisitAuthState {
  configured: boolean;
  authenticated: boolean;
  repLabel: string;
}
