export type ExtraMap = Record<string, string | null>;

const META_TIME_KEYS = [
  'updatedAt',
  'lastUpdatedAt',
  'modifiedAt',
  'savedAt',
  'lastAnsweredAt',
  'lastReviewedAt',
  'reviewedAt',
  'resolvedAt',
  'addedAt',
  'started',
  'startedAt',
  'createdAt',
  'at',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeParse(raw: string | null): unknown {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Extract the freshest explicit timestamp (ms) inside a JSON-like value, bounded to sane wall-clock values. */
export function extractInternalTimestamp(value: unknown, depth = 0): number {
  if (depth > 4 || value === null || typeof value !== 'object') return 0;
  const nowBound = Date.now() + 24 * 3600 * 1000;
  const normalize = (n: unknown): number => {
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 0;
    const ms = n < 1e11 ? n * 1000 : n;
    return ms <= nowBound ? ms : 0;
  };
  if (Array.isArray(value)) {
    let max = 0;
    for (const item of value) max = Math.max(max, extractInternalTimestamp(item, depth + 1));
    return max;
  }
  const obj = value as Record<string, unknown>;
  let best = 0;
  for (const k of META_TIME_KEYS) {
    if (k in obj) best = Math.max(best, normalize(obj[k]));
  }
  if (isPlainObject(obj.rep)) best = Math.max(best, extractInternalTimestamp(obj.rep, depth + 1));
  return best;
}

function shallowEqualJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeByKey(a: unknown, b: unknown, fallbackLocalAt: number, fallbackRemoteAt: number): unknown {
  // Arrays of entries: union by stable identity so neither side's practice/mistake history is lost.
  if (Array.isArray(a) && Array.isArray(b)) {
    const idOf = (item: unknown, idx: number): string => {
      if (isPlainObject(item)) {
        if (typeof item.id === 'string' && item.id) return 'id:' + item.id;
        const qid = isPlainObject(item.q) ? String(item.q.id ?? '') : '';
        if (qid) return 'q:' + qid + ':' + String(item.at ?? item.updatedAt ?? JSON.stringify(item.r ?? {}));
      }
      return 'raw:' + (typeof item === 'string' ? item : JSON.stringify(item)) + ':' + idx;
    };
    const map = new Map<string, { item: unknown; sortAt: number }>();
    [...b.map((v, i) => ({ v, i })), ...a.map((v, i) => ({ v, i }))].forEach(({ v, i }) => {
      const key = idOf(v, i);
      const sortAt = extractInternalTimestamp(v);
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { item: v, sortAt });
      } else if (isPlainObject(prev.item) && isPlainObject(v)) {
        // Merge flags like resolved so completing a mistake on one device survives.
        const winning = sortAt >= prev.sortAt ? v : prev.item;
        const other = winning === v ? prev.item : v;
        map.set(key, {
          item: {
            ...other,
            ...winning,
            ...('resolved' in prev.item||'resolved' in v?{resolved:Boolean(prev.item.resolved||v.resolved)}:{}),
            ...('note' in winning||'note' in other?{note:winning.note||other.note}:{}),
          },
          sortAt: Math.max(prev.sortAt, sortAt),
        });
      }
    });
    const merged = [...map.values()].sort((x, y) => y.sortAt - x.sortAt).map((x) => x.item);
    return merged;
  }

  // Dictionaries keyed by item/word id (wordpack progress, essay drafts, etc.)
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    const looksLikeDictionary =
      (keysA.length + keysB.length >= 2 && !('updatedAt' in a || 'at' in a) && !('q' in a) && !('rep' in a) && keysA.every((k) => isPlainObject(a[k]))) ||
      'mistakes' in a || 'essays' in a;
    if (looksLikeDictionary) {
      if ('mistakes' in a || 'essays' in a) {
        const mistakesA = Array.isArray(a.mistakes) ? a.mistakes : [];
        const mistakesB = Array.isArray(b.mistakes) ? b.mistakes : [];
        const essaysA = isPlainObject(a.essays) ? a.essays : {};
        const essaysB = isPlainObject(b.essays) ? b.essays : {};
        const essays: Record<string, unknown> = { ...essaysB };
        for (const [ek, ev] of Object.entries(essaysA)) {
          if (!(ek in essaysB)) essays[ek] = ev;
          else {
            const ea = isPlainObject(ev) ? Number(ev.updatedAt ?? 0) : 0;
            const eb = isPlainObject(essaysB[ek]) ? Number((essaysB[ek] as Record<string, unknown>).updatedAt ?? 0) : 0;
            const peer=essaysB[ek]
            if(isPlainObject(ev)&&isPlainObject(peer)){
              const newer=ea>=eb?ev:peer, older=ea>=eb?peer:ev
              const phrases = new Map<string,Record<string,unknown>>()
              for(const entry of [peer,ev])for(const phrase of Array.isArray(entry.phrases)?entry.phrases:[]){
                if(!isPlainObject(phrase))continue
                const id=String(phrase.id||JSON.stringify([phrase.english,phrase.meaning]))
                const before=phrases.get(id)
                if(!before||extractInternalTimestamp(phrase)>=extractInternalTimestamp(before))phrases.set(id,phrase)
              }
              essays[ek]={...older,...newer,phrases:[...phrases.values()]}
            }else essays[ek]=ea>=eb?ev:peer
          }
        }
        const dateA = typeof a.date === 'string' ? a.date : '';
        const dateB = typeof b.date === 'string' ? b.date : '';
        // The exam day is not an edit time. If neither snapshot can be
        // ordered reliably, keep the target's chosen date.
        const newerPlan = fallbackLocalAt > 0 && fallbackRemoteAt > fallbackLocalAt;
        const date = !dateA || (dateB && newerPlan) ? dateB : dateA;
        return { ...b,...a,mistakes: mergeByKey(mistakesA, mistakesB, fallbackLocalAt, fallbackRemoteAt), essays, date };
      }
      const out: Record<string, unknown> = {};
      for (const k of new Set([...keysB, ...keysA])) {
        if (!(k in a)) out[k] = b[k];
        else if (!(k in b)) out[k] = a[k];
        else out[k] = mergeScalarOrRecord(a[k], b[k], fallbackLocalAt, fallbackRemoteAt);
      }
      return out;
    }
  }

  return mergeScalarOrRecord(a, b, fallbackLocalAt, fallbackRemoteAt);
}

function mergeScalarOrRecord(a: unknown, b: unknown, fallbackLocalAt: number, fallbackRemoteAt: number): unknown {
  if (shallowEqualJson(a, b)) return a;
  const ta = extractInternalTimestamp(a) || fallbackLocalAt;
  const tb = extractInternalTimestamp(b) || fallbackRemoteAt;
  if (ta !== tb) return ta > tb ? a : b;
  // Equal timestamps (including unknown/legacy snapshots with no timestamps): NEVER overwrite newer local data with cloud.
  return a;
}

/**
 * Merge one localStorage extra entry between local and cloud.
 * - Never blindly overwrites local data with older/undated cloud snapshots.
 * - Merges arrays (practice history, mistakes) by id and dictionaries (word progress, essays) per item.
 */
export function mergeExtraValue(
  key: string,
  localRaw: string | null,
  remoteRaw: string | null,
  localSavedAt = 0,
  remoteSavedAt = 0
): string | null {
  if (!localRaw && !remoteRaw) return null;
  if (!localRaw) return remoteRaw;
  if (!remoteRaw) return localRaw;
  if (localRaw === remoteRaw) return localRaw;

  const la = safeParse(localRaw);
  const ra = safeParse(remoteRaw);
  if (la === undefined || ra === undefined) {
    const winner = localSavedAt >= remoteSavedAt ? localRaw : remoteRaw;
    return winner;
  }
  if(key==='zhidu.solution.drafts.1'&&Array.isArray(la)&&Array.isArray(ra)){
    const drafts=new Map<string,string>()
    // Legacy pairs carry no per-question timestamps. A newer snapshot may
    // only mean that another question changed. Keep conflicting local text.
    for(const row of [...la,...ra]){
      if(Array.isArray(row)&&typeof row[0]==='string'&&typeof row[1]==='string'&&!drafts.has(row[0]))drafts.set(row[0],row[1])
    }
    return JSON.stringify([...drafts])
  }
  if(key==='zhidu.solution.draftImages.v1'&&isPlainObject(la)&&isPlainObject(ra)){
    // The image content stays in local IndexedDB. Combine only its references.
    const photos:Record<string,string[]>=Object.create(null)
    for(const source of [la,ra])for(const [id,ids] of Object.entries(source)){
      if(!Array.isArray(ids))continue
      photos[id]=[...new Set([...(photos[id]||[]), ...ids.filter(v=>typeof v==='string'&&v)])]
    }
    return JSON.stringify(photos)
  }
  // The wordpack stores entries under a wrapper. Its top-level timestamp is
  // for the entire book and cannot tell which device last practised a word.
  if (key === 'wordpack.learning.v2.henan-zsb' && isPlainObject(la) && isPlainObject(ra) &&
      la.schema === 1 && ra.schema === 1 && isPlainObject(la.entries) && isPlainObject(ra.entries)) {
    const seenAt = (v: unknown) => isPlainObject(v) ? Math.max(Number(v.addedAt)||0,Number(v.masteredAt)||0) : 0
    const entries: Record<string,unknown> = Object.create(null)
    for (const id of new Set([...Object.keys(la.entries), ...Object.keys(ra.entries)])) {
      if(['__proto__','constructor','prototype'].includes(id))continue
      const l=la.entries[id],r=ra.entries[id]
      const chosen=!r || (l && seenAt(l)>=seenAt(r)) ? l : r
      if(isPlainObject(chosen)) entries[id]={...chosen,count:Math.max(1,Number(isPlainObject(l)&&l.count)||0,Number(isPlainObject(r)&&r.count)||0)}
    }
    const packs=[...new Set([...(Array.isArray(ra.packs)?ra.packs:[]),...(Array.isArray(la.packs)?la.packs:[])])]
    return JSON.stringify({schema:1,updatedAt:Math.max(Number(la.updatedAt)||0,Number(ra.updatedAt)||0),entries,packs})
  }
  const merged = mergeByKey(la, ra, localSavedAt, remoteSavedAt);
  return JSON.stringify(merged);
}
