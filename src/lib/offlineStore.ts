import { NearbyPlace, PostItem } from '../types/sharekaroo';

const DB_NAME = 'sharekaroo-offline-vault';
const DB_VERSION = 1;

export interface OfflinePlaceEntry {
  id: string;
  name: string;
  address: string;
  category: string;
  lat: number;
  lng: number;
  savedAt: string;
}

export interface QueuedOfflinePost {
  localId: string;
  payload: Omit<PostItem, 'id' | 'createdAt' | 'updatedAt'>;
  createdAtIso: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('posts')) {
        db.createObjectStore('posts', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('places')) {
        db.createObjectStore('places', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('outbox')) {
        db.createObjectStore('outbox', { keyPath: 'localId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePostOffline(post: PostItem): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readwrite');
    tx.objectStore('posts').put({
      ...post,
      savedOfflineAt: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflinePost(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readwrite');
    tx.objectStore('posts').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflinePosts(): Promise<PostItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readonly');
    const req = tx.objectStore('posts').getAll();
    req.onsuccess = () => resolve((req.result as PostItem[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function savePlaceOffline(place: NearbyPlace): Promise<void> {
  const db = await openDB();
  const entry: OfflinePlaceEntry = {
    id: place.id,
    name: place.displayName?.text || 'Point of Interest',
    address: place.formattedAddress || '',
    category: place.primaryTypeDisplayName?.text || place.primaryType || 'Place',
    lat: place.location?.latitude ?? 0,
    lng: place.location?.longitude ?? 0,
    savedAt: new Date().toISOString(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction('places', 'readwrite');
    tx.objectStore('places').put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflinePlace(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('places', 'readwrite');
    tx.objectStore('places').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflinePlaces(): Promise<OfflinePlaceEntry[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('places', 'readonly');
    const req = tx.objectStore('places').getAll();
    req.onsuccess = () => resolve((req.result as OfflinePlaceEntry[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function queueOfflinePost(item: QueuedOfflinePost): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineOutbox(): Promise<QueuedOfflinePost[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readonly');
    const req = tx.objectStore('outbox').getAll();
    req.onsuccess = () => resolve((req.result as QueuedOfflinePost[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeOutboxItem(localId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
