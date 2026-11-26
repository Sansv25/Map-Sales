import crypto from 'crypto';

export const VISIT_SESSION_COOKIE = 'mapsales_visit_session';
export const VALID_VISIT_STATUSES = ['belum', 'dikunjungi', 'tertarik', 'closing', 'ditolak'] as const;
export type VisitStatus = (typeof VALID_VISIT_STATUSES)[number];

const H3_INDEX_RE = /^[0-9a-f]{15}$/i;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function isValidVisitStatus(val: unknown): val is VisitStatus {
  return typeof val === 'string' && (VALID_VISIT_STATUSES as readonly string[]).includes(val);
}

export function isVisitPinConfigured(): boolean {
  return Boolean(process.env.SALES_PIN && process.env.SALES_PIN.trim().length > 0);
}

function getSigningSecret(): string | null {
  const secret = process.env.VISITS_SESSION_SECRET?.trim() || process.env.SALES_PIN?.trim() || '';
  return secret.length > 0 ? secret : null;
}

export function verifySalesPin(candidate: string): boolean {
  const expected = process.env.SALES_PIN?.trim() || '';
  if (!expected || typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signVisitToken(repLabel: string = ''): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const cleanRep = repLabel.trim().slice(0, 40);
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ exp, rep: cleanRep }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyVisitToken(token?: string | null): { valid: boolean; repLabel?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const secret = getSigningSecret();
  if (!secret) return { valid: false };

  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };

  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
      rep?: string;
    };
    if (!decoded.exp || Date.now() > decoded.exp) {
      return { valid: false };
    }
    return { valid: true, repLabel: typeof decoded.rep === 'string' ? decoded.rep : '' };
  } catch {
    return { valid: false };
  }
}

export interface SafeVisitInput {
  poi_id: string;
  h3_index: string;
  status: VisitStatus;
  note: string;
  rep_label: string;
}

export function sanitizeVisitInput(
  body: unknown,
  fallbackRep: string = ''
): { ok: true; data: SafeVisitInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Payload kunjungan tidak valid.' };
  }
  const b = body as Record<string, unknown>;
  const poiId = typeof b.poi_id === 'string' ? b.poi_id.trim() : '';
  const h3Index = typeof b.h3_index === 'string' ? b.h3_index.trim() : '';

  if (!poiId || poiId.length > 120) {
    return { ok: false, error: 'poi_id wajib diisi (maks 120 karakter).' };
  }
  if (!H3_INDEX_RE.test(h3Index)) {
    return { ok: false, error: 'h3_index harus 15 digit hex valid.' };
  }
  if (!isValidVisitStatus(b.status)) {
    return { ok: false, error: 'Status kunjungan tidak valid.' };
  }

  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 300) : '';
  const repRaw = typeof b.rep_label === 'string' && b.rep_label.trim() ? b.rep_label : fallbackRep;
  const repLabel = repRaw.trim().slice(0, 40);

  return {
    ok: true,
    data: { poi_id: poiId, h3_index: h3Index, status: b.status, note, rep_label: repLabel },
  };
}
