// Stores only small imageIds per question id (image data URLs live in imageStore IndexedDB).
const KEY = 'zhidu.solution.draftImages.v1'
// Existing references can outnumber the per-upload limit after a merge.
// Read/write only the requested question, preserving the rest of the map.
function readMap(): Record<string,unknown> | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return Object.assign(Object.create(null),raw)
  } catch {
    // Do not replace a temporarily unreadable map with an empty one.
  }
}

function imageIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id):id is string=>typeof id==='string'&&id.length>0&&id.length<120))]
}

export function getThoughtDraftImageIds(questionId: string): string[] {
  if (!questionId) return []
  return imageIds(readMap()?.[questionId])
}

export function setThoughtDraftImageIds(questionId: string, ids: string[]): string[] {
  if (!questionId) return []
  const map = readMap()
  if (!map) return []
  const previous = imageIds(map[questionId])
  const clean = imageIds(ids)
  if (clean.length) map[questionId] = clean
  else delete map[questionId]
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
    return clean
  } catch {
    return previous
  }
}
