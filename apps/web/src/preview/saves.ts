import type { GameSave } from '../../../server/src/session';

// Offline data stays in the browser. Wait for transaction commit before acknowledging a save.
export async function offlineSave(key: string, game?: GameSave): Promise<GameSave> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('fx-battler-saves', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('games');
    open.onerror = () => reject(new Error('无法打开存档，请允许浏览器本地存储'));
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<GameSave>((resolve, reject) => {
      const tx = db.transaction('games', game ? 'readwrite' : 'readonly');
      const store = tx.objectStore('games');
      const req = game ? store.put(game, key) : store.get(key);
      tx.onabort = () => reject(new Error('存档操作失败，请检查浏览器可用空间'));
      tx.oncomplete = () => {
        const data = game ?? req.result;
        if (data?.version === 1) resolve(data);
        else reject(new Error('存档不存在或版本不兼容'));
      };
    });
  } finally {
    db.close();
  }
}
