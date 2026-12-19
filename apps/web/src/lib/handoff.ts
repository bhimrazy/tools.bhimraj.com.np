// Carries a file dropped on the home page to the tool picked for it. The file goes into this
// browser's IndexedDB (on this device), and the tool takes it out again as soon as it opens.

const DB = "tools-handoff";
const STORE = "files";
const KEY = "next";
/** A file not taken within this time is dropped, so nothing lingers on a shared computer. */
const MAX_AGE_MS = 60_000;
/** Query flag on the destination URL: a file is waiting. */
export const HANDOFF_PARAM = "file";

function openHandoffDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

type Entry = { file: File; at: number };

/** Runs `work` on the store in one transaction and resolves with its result once it commits. */
function inTransaction<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  return openHandoffDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        let value!: T;
        tx.oncomplete = () => {
          db.close();
          resolve(value);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
        work(tx.objectStore(STORE), (v) => (value = v));
      }),
  );
}

/** Keeps `file` for the next page. False if this browser can't (private mode, storage off). */
export async function saveHandoff(file: File): Promise<boolean> {
  try {
    await inTransaction<void>("readwrite", (s) => {
      s.put({ file, at: Date.now() } satisfies Entry, KEY);
    });
    return true;
  } catch {
    return false;
  }
}

/** The waiting file, read and removed in one transaction so no other tab can read it too. */
export async function takeHandoff(): Promise<File | undefined> {
  try {
    const entry = await inTransaction<Entry | undefined>(
      "readwrite",
      (s, done) => {
        const req = s.get(KEY);
        req.onsuccess = () => {
          done(req.result);
          s.delete(KEY);
        };
      },
    );
    if (!entry || Date.now() - entry.at > MAX_AGE_MS) return undefined;
    return entry.file;
  } catch {
    return undefined;
  }
}

/**
 * Runs on every page load: drops a file that is stale, or that this page has no flag to take.
 * Without it a file not taken (tab closed, script failed to load) would stay on disk.
 */
export async function purgeHandoff(search = location.search): Promise<void> {
  try {
    await inTransaction<void>("readwrite", (s) => {
      const req = s.get(KEY);
      req.onsuccess = () => {
        const entry = req.result as Entry | undefined;
        if (
          entry &&
          (!isHandoffUrl(search) || Date.now() - entry.at > MAX_AGE_MS)
        )
          s.delete(KEY);
      };
    });
  } catch {
    // Storage off or private mode: nothing was saved either.
  }
}

/** `href` with the flag that tells the page a file is waiting; any `#upload` stays last. */
export function toHandoffHref(href: string): string {
  const [path, hash] = href.split("#");
  const url = new URL(path!, location.origin);
  url.searchParams.set(HANDOFF_PARAM, "1");
  return `${url.pathname}${url.search}${hash ? `#${hash}` : ""}`;
}

/** Keeps `file` on this device for the page at `href`, then opens it there. */
export async function openWithHandoff(file: File, href: string) {
  const kept = await saveHandoff(file);
  location.assign(kept ? toHandoffHref(href) : href);
}

export const isHandoffUrl = (search = location.search) =>
  new URLSearchParams(search).has(HANDOFF_PARAM);

/** Drops the flag from the address bar so a reload doesn't look for the file again. */
export function clearHandoffUrl() {
  const url = new URL(location.href);
  url.searchParams.delete(HANDOFF_PARAM);
  history.replaceState(history.state, "", url);
}
