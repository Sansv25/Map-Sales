export type ChatRole = 'user' | 'assistant';

export interface SafeMessage {
  role: ChatRole;
  content: string;
}

const MAX_MESSAGES = 12;
const MAX_CHARS = 2000;

/**
 * Keeps only user/assistant text messages capped by length and count;
 * drops client-supplied system messages to prevent prompt injection.
 */
export function sanitizeMessages(input: unknown): SafeMessage[] {
  if (!Array.isArray(input)) return [];
  const out: SafeMessage[] = [];
  for (const m of input) {
    if (!m || typeof m !== 'object') continue;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;
    const trimmed = content.slice(0, MAX_CHARS).trim();
    if (!trimmed) continue;
    out.push({ role, content: trimmed });
  }
  return out.slice(-MAX_MESSAGES);
}
