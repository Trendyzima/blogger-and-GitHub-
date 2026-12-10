import { createMediaDeviceIdentity, type MediaDeviceIdentity } from "./media-key-envelope";

const DATABASE = "testagram-media-device-vault";
const STORE = "devices";
const ACTIVE_SLOT = "active-device";

type StoredIdentity = MediaDeviceIdentity & { slot: string };

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Device key storage failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Device key storage transaction failed"));
    transaction.onabort = () => reject(transaction.error || new Error("Device key storage transaction aborted"));
  });
}

async function openVault(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) throw new Error("This browser does not support secure local device-key storage");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "slot" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Secure device-key storage could not be opened"));
    request.onblocked = () => reject(new Error("Secure device-key storage is blocked by another browser tab"));
  });
}

/**
 * The private CryptoKey is non-extractable and persisted only by IndexedDB's
 * structured-clone support. No private JWK or key bytes are written to storage.
 */
export async function loadOrCreateMediaDeviceIdentity(): Promise<MediaDeviceIdentity> {
  const database = await openVault();
  try {
    const read = database.transaction(STORE, "readonly");
    const existing = await requestResult(read.objectStore(STORE).get(ACTIVE_SLOT)) as StoredIdentity | undefined;
    await transactionDone(read);
    if (existing?.privateKey && existing.privateKey.extractable === false) {
      return { deviceId: existing.deviceId, publicKey: existing.publicKey, privateKey: existing.privateKey };
    }
    const identity = await createMediaDeviceIdentity();
    const write = database.transaction(STORE, "readwrite");
    write.objectStore(STORE).put({ ...identity, slot: ACTIVE_SLOT });
    await transactionDone(write);
    return identity;
  } finally {
    database.close();
  }
}

export async function revokeLocalMediaDeviceIdentity(): Promise<void> {
  const database = await openVault();
  try {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).delete(ACTIVE_SLOT);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function registerMediaDeviceIdentity(
  apiBase: string,
  identity: MediaDeviceIdentity,
): Promise<{ deviceId: string; fingerprint: string }> {
  const response = await fetch(apiBase + "/api/media/devices", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceId: identity.deviceId, publicKey: identity.publicKey }),
  });
  const data = await response.json() as { error?: string; deviceId?: string; fingerprint?: string };
  if (!response.ok || data.deviceId !== identity.deviceId || !data.fingerprint) {
    throw new Error(data.error || "This device could not be registered for encrypted media");
  }
  return { deviceId: data.deviceId, fingerprint: data.fingerprint };
}

