export interface VaultKeyEntry {
  v: string;
  at: number;
  deleted?: boolean;
}

export type VaultRawKeyMap = Record<string, unknown>;

export function parseVaultKeyEntry(raw: unknown, fallbackAt = 0): VaultKeyEntry | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return { v: trimmed, at: fallbackAt };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const deleted = obj.deleted === true;
    const v = typeof obj.v === 'string' ? obj.v.trim() : '';
    if (!deleted && !v) return null;
    const at = typeof obj.at === 'number' && Number.isFinite(obj.at) && obj.at > 0 ? obj.at : fallbackAt;
    return deleted ? { v: '', at, deleted: true } : { v, at };
  }
  return null;
}

function isSyncableUrl(url: string): boolean {
  // Isolated slot keys are stored as "<slot>:https://..." — never sync those to account vault.
  return url.startsWith('https://');
}

/**
 * Timestamp-aware merge of model vault keys.
 * - Newer modification time always wins over older (fixes old device overwriting new key).
 * - Deletion tombstones ({deleted:true, at}) suppress resurrection of deleted keys.
 * - When both sides have unknown/zero timestamps, local non-empty key wins.
 */
export function mergeVaultEntries(
  local: VaultRawKeyMap,
  remote: VaultRawKeyMap,
  remoteFallbackAt = 0
): Record<string, VaultKeyEntry> {
  const urls = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  const out: Record<string, VaultKeyEntry> = {};
  for (const url of urls) {
    if (!isSyncableUrl(url)) continue;
    const l = parseVaultKeyEntry(local?.[url], 0);
    const r = parseVaultKeyEntry(remote?.[url], remoteFallbackAt);
    if (l && !r) out[url] = l;
    else if (!l && r) out[url] = r;
    else if (l && r) {
      if (l.at !== r.at) out[url] = l.at > r.at ? l : r;
      else if (l.deleted !== r.deleted) out[url] = l.deleted ? l : r;
      else out[url] = l;
    }
  }
  return out;
}

export function entriesToKeyMap(entries: Record<string, VaultKeyEntry>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [url, entry] of Object.entries(entries || {})) {
    if (entry && !entry.deleted && entry.v) out[url] = entry.v;
  }
  return out;
}

export function parseGuestUrls(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.startsWith('https://')) : [];
  } catch {
    return [];
  }
}

export function addGuestUrl(list: string[], url: string): string[] {
  if (!url.startsWith('https://')) return list;
  return list.includes(url) ? list : [...list, url].slice(-64);
}

/** On sign-out clear all main API keys from active storage so another account on the same phone never inherits them. */
export function accountKeysToClearOnLogout(activeKeys: Record<string, string>): string[] {
  return Object.keys(activeKeys || {}).filter((url) => isSyncableUrl(url));
}

/**
 * Filter which local active keys may participate in a pull for `currentUid`.
 * Keys left active by a previously signed-in *different* account never mix into this account.
 * Keys saved while signed out (prevActiveUid === '') belong to the device owner and merge by timestamp.
 */
export function localCandidatesForAccount(
  activeKeys: Record<string, string>,
  localMetaAt: Record<string, number>,
  prevActiveUid: string,
  currentUid: string
): { candidates: Record<string, VaultKeyEntry>; foreignUrls: string[] } {
  const allowLocal = prevActiveUid === '' || prevActiveUid === currentUid;
  const candidates: Record<string, VaultKeyEntry> = {};
  const foreignUrls: string[] = [];
  for (const [url, key] of Object.entries(activeKeys || {})) {
    if (!isSyncableUrl(url) || !key) continue;
    if (allowLocal) candidates[url] = { v: key, at: localMetaAt[url] ?? 0 };
    else foreignUrls.push(url);
  }
  return { candidates, foreignUrls };
}
