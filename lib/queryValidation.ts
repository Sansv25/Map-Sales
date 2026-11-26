export const MAX_SELECTED_HEX = 5;

/**
 * Escapes SQL LIKE/ILIKE wildcard characters (%, _, \) in user search queries.
 */
export function escapeLike(str: string): string {
  return str.replace(/[\\%_]/g, '\\$&');
}

/**
 * Parses and validates comma-separated 15-hex-char H3 indices and enforces MAX_SELECTED_HEX.
 */
export function parseAndValidateH3List(
  h3Param: string,
  maxHex: number = MAX_SELECTED_HEX
): { ok: true; h3List: string[] } | { ok: false; error: string; status: 400 } {
  const h3List = Array.from(
    new Set(
      h3Param
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[0-9a-f]{15}$/i.test(s))
    )
  ).sort();

  if (h3List.length === 0) {
    return { ok: false, error: 'Parameter h3 tidak valid', status: 400 };
  }

  if (h3List.length > maxHex) {
    return { ok: false, error: `Maksimal ${maxHex} hexagon`, status: 400 };
  }

  return { ok: true, h3List };
}
