// Recorded takes are saved on the phone itself (IndexedDB) the moment
// recording stops, so a closed tab or a dropped connection never loses a
// video. The local copy is removed only after the server confirms it has the
// whole file. Browser-only: call from effects and event handlers.

export type LocalTake = {
  id: string;
  postId: string;
  submissionId: string;
  takeNumber: number;
  blob: Blob | null;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  orientation: "vertical" | "horizontal" | null;
  createdAt: number;
  chosen: boolean;
  // Send was pressed; an interrupted upload is picked up from here.
  sending: boolean;
  notes: string;
  fileId: string | null;
  uploaded: boolean;
};

const DB_NAME = "ymd-teleprompter";
const STORE = "takes";
const memory = new Map<string, LocalTake>();

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("postId", "postId");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return open().then(
    (dbase) =>
      new Promise<T | undefined>((resolve, reject) => {
        if (!dbase) return resolve(undefined);
        try {
          const tx = dbase.transaction(STORE, mode);
          const req = work(tx.objectStore(STORE));
          tx.oncomplete = () => {
            dbase.close();
            resolve(req.result);
          };
          tx.onerror = tx.onabort = () => {
            dbase.close();
            reject(tx.error ?? new Error("Couldn't save on this phone."));
          };
        } catch (e) {
          dbase.close();
          reject(e);
        }
      }),
  );
}

// Returns false when the phone refused to store it (private browsing, full
// storage); the take then lives in memory until the page closes.
export async function saveTake(take: LocalTake): Promise<boolean> {
  memory.set(take.id, take);
  try {
    const db = await open();
    if (!db) return false;
    db.close();
    await run("readwrite", (s) => s.put(take));
    return true;
  } catch {
    return false;
  }
}

export async function listTakes(postId: string): Promise<LocalTake[]> {
  let stored: LocalTake[] = [];
  try {
    stored = (await run<LocalTake[]>("readonly", (s) => s.index("postId").getAll(postId))) ?? [];
  } catch {
    stored = [];
  }
  const byId = new Map(stored.map((t) => [t.id, t]));
  for (const t of memory.values()) if (t.postId === postId) byId.set(t.id, t);
  return [...byId.values()].sort((a, b) => a.takeNumber - b.takeNumber);
}

export async function patchTake(take: LocalTake, patch: Partial<LocalTake>): Promise<LocalTake> {
  const next = { ...take, ...patch };
  await saveTake(next);
  return next;
}

export async function removeTake(id: string): Promise<void> {
  memory.delete(id);
  try {
    await run("readwrite", (s) => s.delete(id));
  } catch {
    // Nothing stored to remove.
  }
}
