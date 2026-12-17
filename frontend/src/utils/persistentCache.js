export function readPersistentCache(key) {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;

    const cached = JSON.parse(raw);
    return cached?.version === 1 && cached.data && typeof cached.data === 'object'
      ? cached.data
      : null;
  } catch (error) {
    console.error(`Gagal membaca cache ${key}:`, error);
    return null;
  }
}

export function writePersistentCache(key, data) {
  window.localStorage.setItem(key, JSON.stringify({
    version: 1,
    savedAt: new Date().toISOString(),
    data,
  }));
}
