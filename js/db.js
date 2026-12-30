/**
 * طبقة التخزين (IndexedDB).
 *
 * folders { id, parentId, title, subtitle, color, coverId, note, createdAt, updatedAt }
 * drugs   { id, folderId, name, trade, imageId, <DRUG_SECTIONS keys>, createdAt, updatedAt }
 * cases   { id, drugId, kind, title, text, imageIds[], createdAt, updatedAt }
 * images  { id, type, data: ArrayBuffer }
 *
 * Images are immutable: replacing a picture writes a new id and deletes the old
 * one. Bytes are stored as ArrayBuffer because Blobs in IndexedDB have been
 * unreliable on older iOS versions.
 */
import { ROOT } from './config.js';

const DB_NAME = 'saydaliyati';
const DB_VERSION = 1;
export const STORES = ['folders', 'drugs', 'cases', 'images'];

let connection = null;

function open() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    // To change the schema later: raise DB_VERSION and add an
    // `if (event.oldVersion < 2)` block. Never edit the existing block.
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        db.createObjectStore('folders', { keyPath: 'id' }).createIndex('parentId', 'parentId');
        db.createObjectStore('drugs', { keyPath: 'id' }).createIndex('folderId', 'folderId');
        db.createObjectStore('cases', { keyPath: 'id' }).createIndex('drugId', 'drugId');
        db.createObjectStore('images', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Let another tab upgrade the schema, and reopen if the browser drops us.
      db.onversionchange = () => { db.close(); connection = null; };
      db.onclose = () => { connection = null; };
      resolve(db);
    };
    request.onerror = () => { connection = null; reject(request.error); };
  });
  return connection;
}

/** Promise wrapper around a single IDBRequest. */
const ask = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function begin(stores, mode) {
  try {
    return (await open()).transaction(stores, mode);
  } catch (error) {
    if (error.name !== 'InvalidStateError') throw error;
    connection = null; // iOS can kill the connection while the app is in background
    return (await open()).transaction(stores, mode);
  }
}

/**
 * Runs `work(store)` in one transaction. Resolves only after the data is
 * committed; any error rolls everything back.
 */
async function run(stores, mode, work) {
  const tx = await begin(stores, mode);
  return new Promise((resolve, reject) => {
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Transaction aborted'));
    work((name) => tx.objectStore(name)).then(
      (value) => { result = value; },
      (error) => { failure = error; try { tx.abort(); } catch { /* already aborted */ } },
    );
  });
}

const byAge = (a, b) => a.createdAt - b.createdAt;

export const newId = () => crypto.randomUUID?.()
  ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/* ---------- Reading ---------- */

export const get = (store, id) => run([store], 'readonly', (s) => ask(s(store).get(id)));

export const all = async (store) =>
  (await run([store], 'readonly', (s) => ask(s(store).getAll()))).sort(byAge);

const byIndex = async (store, index, key) =>
  (await run([store], 'readonly', (s) => ask(s(store).index(index).getAll(key)))).sort(byAge);

export const foldersIn = (parentId) => byIndex('folders', 'parentId', parentId);
export const drugsIn = (folderId) => byIndex('drugs', 'folderId', folderId);
export const casesOf = (drugId) => byIndex('cases', 'drugId', drugId);

export const counts = () => run(STORES, 'readonly', async (s) => {
  const [folders, drugs, cases, images] = await Promise.all(STORES.map((n) => ask(s(n).count())));
  return { folders, drugs, cases, images };
});

/** Ancestors of a folder, from the top-level system down to the folder itself. */
export async function pathOf(folderId) {
  const folders = new Map((await all('folders')).map((f) => [f.id, f]));
  const path = [];
  for (let f = folders.get(folderId); f && !path.includes(f); f = folders.get(f.parentId)) path.unshift(f);
  return path;
}

/* ---------- Writing ---------- */

/**
 * Creates (id = null) or patches a record, together with its images, atomically.
 * Patching a record that no longer exists does nothing, so a late autosave can
 * never bring a deleted item back.
 */
export function save(store, id, changes, { add = [], remove = [] } = {}) {
  return run([store, 'images'], 'readwrite', async (s) => {
    const now = Date.now();
    const current = id ? await ask(s(store).get(id)) : { id: newId(), createdAt: now };
    if (!current) return null;
    const record = { ...current, ...changes, updatedAt: now };
    for (const image of add) s('images').put(image);
    for (const imageId of remove) s('images').delete(imageId);
    s(store).put(record);
    return record;
  });
}

/** Ids of a folder and everything nested below it. */
export function subtree(folders, id) {
  const ids = new Set([id]);
  for (let size = 0; size !== ids.size;) {
    size = ids.size;
    for (const f of folders) if (ids.has(f.parentId)) ids.add(f.id);
  }
  return ids;
}

export async function folderContents(id) {
  const [folders, drugs] = await Promise.all([all('folders'), all('drugs')]);
  const ids = subtree(folders, id);
  return { folders: ids.size - 1, drugs: drugs.filter((d) => ids.has(d.folderId)).length };
}

async function deleteDrugIn(s, drug) {
  for (const c of await ask(s('cases').index('drugId').getAll(drug.id))) {
    c.imageIds.forEach((imageId) => s('images').delete(imageId));
    s('cases').delete(c.id);
  }
  if (drug.imageId) s('images').delete(drug.imageId);
  s('drugs').delete(drug.id);
}

export const removeDrug = (id) => run(STORES, 'readwrite', async (s) => {
  const drug = await ask(s('drugs').get(id));
  if (drug) await deleteDrugIn(s, drug);
});

export const removeFolder = (id) => run(STORES, 'readwrite', async (s) => {
  const folders = await ask(s('folders').getAll());
  const ids = subtree(folders, id);
  for (const folder of folders.filter((f) => ids.has(f.id))) {
    for (const drug of await ask(s('drugs').index('folderId').getAll(folder.id))) await deleteDrugIn(s, drug);
    if (folder.coverId) s('images').delete(folder.coverId);
    s('folders').delete(folder.id);
  }
});

export const removeCase = (id) => run(['cases', 'images'], 'readwrite', async (s) => {
  const record = await ask(s('cases').get(id));
  record?.imageIds.forEach((imageId) => s('images').delete(imageId));
  s('cases').delete(id);
});

/* ---------- Import ---------- */

/**
 * Loads validated backup data in a single transaction.
 * replace: wipe first. merge: keep whichever copy of a record is newer.
 */
export const importAll = (data, { replace }) => run(STORES, 'readwrite', async (s) => {
  if (replace) STORES.forEach((name) => s(name).clear());

  for (const image of data.images) s('images').put(image);
  for (const name of ['folders', 'drugs', 'cases']) {
    for (const record of data[name]) {
      const mine = await ask(s(name).get(record.id));
      if (!mine || record.updatedAt > mine.updatedAt) s(name).put(record);
    }
  }
  await repair(s);
});

/** Makes sure every record is reachable and no image is orphaned. */
async function repair(s) {
  const folders = new Map((await ask(s('folders').getAll())).map((f) => [f.id, f]));
  for (const folder of folders.values()) {
    const seen = new Set([folder.id]);
    let parent = folder.parentId;
    while (folders.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      parent = folders.get(parent).parentId;
    }
    // The chain must end at the root; a missing parent or a loop is cut here.
    if (parent !== ROOT && (!folders.has(folder.parentId) || parent === folder.id)) {
      folder.parentId = ROOT;
      s('folders').put(folder);
    }
  }

  const drugs = await ask(s('drugs').getAll());
  let shelter = null;
  for (const drug of drugs.filter((d) => !folders.has(d.folderId))) {
    if (!shelter) {
      const now = Date.now();
      shelter = {
        id: newId(), parentId: ROOT, title: 'غير مصنّف', subtitle: '', color: '#8FA8FF',
        coverId: null, note: '', createdAt: now, updatedAt: now,
      };
      s('folders').put(shelter);
    }
    drug.folderId = shelter.id;
    s('drugs').put(drug);
  }

  const drugIds = new Set(drugs.map((d) => d.id));
  const used = new Set([...drugs.map((d) => d.imageId), ...[...folders.values()].map((f) => f.coverId)]);
  for (const c of await ask(s('cases').getAll())) {
    if (drugIds.has(c.drugId)) c.imageIds.forEach((id) => used.add(id));
    else s('cases').delete(c.id);
  }
  for (const id of await ask(s('images').getAllKeys())) if (!used.has(id)) s('images').delete(id);
}
