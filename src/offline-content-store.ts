const DB_NAME = "blueski-offline-content-v1";
const DB_VERSION = 2;
const STORE = "items";
export const OFFLINE_CONTENT_LIMIT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_ITEM_BYTES = 512 * 1024 * 1024;

type OfflineItem = {
  id: string;
  accountId: string;
  url: string;
  blob: Blob;
  bytes: number;
  contentType: string;
  savedAt: number;
  lastAccessed: number;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("lastAccessed", "lastAccessed");
        store.createIndex("accountId", "accountId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline storage could not open."));
  });
}

function validPublicMediaUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.hash ||
      url.hostname === "localhost" || url.hostname.endsWith(".local")) {
    throw new Error("Only public HTTPS media can be saved offline.");
  }
  return url;
}

async function accountKey(accountId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(accountId));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

async function itemId(accountId: string, url: string): Promise<string> {
  const key = await accountKey(accountId);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key + "|" + url));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline storage request failed."));
  });
}

async function allItems(db: IDBDatabase): Promise<OfflineItem[]> {
  const tx = db.transaction(STORE, "readonly");
  return requestValue(tx.objectStore(STORE).getAll()) as Promise<OfflineItem[]>;
}

async function writeItem(db: IDBDatabase, item: OfflineItem): Promise<void> {
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).put(item);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Offline storage write failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline storage write was cancelled."));
  });
}

async function removeItems(db: IDBDatabase, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  ids.forEach(id => store.delete(id));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Offline eviction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline eviction was cancelled."));
  });
}

async function writeWithQuotaRecovery(db: IDBDatabase, item: OfflineItem): Promise<void> {
  try {
    await writeItem(db, item);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name !== "QuotaExceededError") throw error;
    const existing = (await allItems(db)).filter(row => row.id !== item.id && row.accountId === item.accountId)
      .sort((a, b) => a.lastAccessed - b.lastAccessed);
    for (const victim of existing) {
      await removeItems(db, [victim.id]);
      try {
        await writeItem(db, item);
        return;
      } catch (retryError) {
        const retryName = retryError instanceof DOMException ? retryError.name : "";
        if (retryName !== "QuotaExceededError") throw retryError;
      }
    }
    await writeItem(db, item);
  }
}

async function makeRoom(db: IDBDatabase, incoming: number, replacingId: string, ownerKey: string): Promise<void> {
  if (incoming > MAX_ITEM_BYTES || incoming > OFFLINE_CONTENT_LIMIT_BYTES) {
    throw new Error("This file exceeds the 512 MiB per-item offline limit.");
  }
  const items = (await allItems(db)).filter(item => item.id !== replacingId && item.accountId === ownerKey);
  let used = items.reduce((sum, item) => sum + item.bytes, 0);
  const victims: string[] = [];
  items.sort((a, b) => a.lastAccessed - b.lastAccessed);
  while (used + incoming > OFFLINE_CONTENT_LIMIT_BYTES && items.length) {
    const victim = items.shift()!;
    victims.push(victim.id);
    used -= victim.bytes;
  }
  if (used + incoming > OFFLINE_CONTENT_LIMIT_BYTES) {
    throw new Error("There is not enough offline cache space for this account on this device.");
  }
  await removeItems(db, victims);
}

export async function saveOfflineMedia(accountId: string, rawUrl: string): Promise<void> {
  if (!accountId.trim()) throw new Error("Sign in to save content for offline use.");
  const url = validPublicMediaUrl(rawUrl);
  const response = await fetch(url, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok || response.type === "opaque") {
    throw new Error("This media provider does not permit offline downloads.");
  }
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!/^(image|video|audio)\//.test(contentType)) {
    throw new Error("Only public photos, videos and audio can be saved.");
  }
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_ITEM_BYTES) throw new Error("This file exceeds the 512 MiB per-item limit.");
  const blob = await response.blob();
  if (blob.size > MAX_ITEM_BYTES) throw new Error("This file exceeds the 512 MiB per-item limit.");
  const ownerKey = await accountKey(accountId);
  const id = await itemId(accountId, url.href);
  const db = await openDatabase();
  try {
    if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
    await makeRoom(db, blob.size, id, ownerKey);
    const now = Date.now();
    await writeWithQuotaRecovery(db, {
      id,
      accountId: ownerKey,
      url: url.href,
      blob,
      bytes: blob.size,
      contentType: contentType.split(";")[0],
      savedAt: now,
      lastAccessed: now,
    });
  } finally {
    db.close();
  }
}

export async function getOfflineMedia(accountId: string, rawUrl: string): Promise<Blob | null> {
  const url = validPublicMediaUrl(rawUrl);
  const id = await itemId(accountId, url.href);
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const item = await requestValue(store.get(id)) as OfflineItem | undefined;
    if (!item || item.accountId !== await accountKey(accountId)) return null;
    item.lastAccessed = Date.now();
    store.put(item);
    return item.blob;
  } finally {
    db.close();
  }
}

export async function offlineStorageUsage(accountId?: string): Promise<{ usedBytes: number; limitBytes: number; browserQuotaBytes: number | null }> {
  const db = await openDatabase();
  try {
    const ownerKey = accountId?.trim() ? await accountKey(accountId) : null;
    const items = (await allItems(db)).filter(item => !ownerKey || item.accountId === ownerKey);
    const usedBytes = items.reduce((sum, item) => sum + item.bytes, 0);
    const estimate = await navigator.storage?.estimate?.();
    return {
      usedBytes,
      limitBytes: OFFLINE_CONTENT_LIMIT_BYTES,
      browserQuotaBytes: typeof estimate?.quota === "number" ? estimate.quota : null,
    };
  } finally {
    db.close();
  }
}

export async function clearOfflineMedia(accountId?: string): Promise<void> {
  const db = await openDatabase();
  try {
    if (!accountId) {
      await removeItems(db, (await allItems(db)).map(item => item.id));
      return;
    }
    const key = await accountKey(accountId);
    const items = (await allItems(db)).filter(item => item.accountId === key);
    await removeItems(db, items.map(item => item.id));
  } finally {
    db.close();
  }
}

const FEED_SNAPSHOT_KEY = "blueski-public-feed-snapshot";

export async function saveOfflineFeedSnapshot(accountId: string, posts: unknown[]): Promise<void> {
  if (!accountId.trim() || !Array.isArray(posts) || !posts.length) return;
  const safePosts = posts.slice(0, 80);
  const blob = new Blob([JSON.stringify({ version: 1, savedAt: Date.now(), posts: safePosts })], { type: "application/json" });
  if (blob.size > 8 * 1024 * 1024) throw new Error("Feed snapshot exceeds its 8 MiB limit.");
  const ownerKey = await accountKey(accountId);
  const id = await itemId(accountId, FEED_SNAPSHOT_KEY);
  const db = await openDatabase();
  try {
    await makeRoom(db, blob.size, id, ownerKey);
    const now = Date.now();
    await writeWithQuotaRecovery(db, {
      id, accountId: ownerKey, url: FEED_SNAPSHOT_KEY, blob, bytes: blob.size,
      contentType: "application/json", savedAt: now, lastAccessed: now,
    });
  } finally {
    db.close();
  }
}

export async function loadOfflineFeedSnapshot(accountId: string): Promise<unknown[] | null> {
  if (!accountId.trim()) return null;
  const id = await itemId(accountId, FEED_SNAPSHOT_KEY);
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readonly");
    const item = await requestValue(tx.objectStore(STORE).get(id)) as OfflineItem | undefined;
    if (!item || item.accountId !== await accountKey(accountId) || item.contentType !== "application/json" ||
        Date.now() - item.savedAt > 7 * 24 * 60 * 60 * 1000) return null;
    item.lastAccessed = Date.now();
    const parsed = JSON.parse(await item.blob.text());
    const update = db.transaction(STORE, "readwrite");
    update.objectStore(STORE).put(item);
    return parsed?.version === 1 && Array.isArray(parsed.posts) ? parsed.posts : null;
  } catch {
    return null;
  } finally {
    db.close();
  }
}
