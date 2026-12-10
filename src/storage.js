// Almacenamiento: IndexedDB con respaldo en localStorage.
import { storageKey } from "./model.js";

const sizeFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return sizeFormat.format(bytes / 1024) + " KB";
  return sizeFormat.format(bytes / 1024 / 1024) + " MB";
}

function openIndexedDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("pulso", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("workspace");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB bloqueada"));
  });
}

export async function openStorage() {
  try {
    const database = await openIndexedDb();
    const run = (mode, action) => new Promise((resolve, reject) => {
      const transaction = database.transaction("workspace", mode);
      const request = action(transaction.objectStore("workspace"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("Escritura cancelada"));
    });
    return {
      kind: "indexeddb",
      load: async () => (await run("readonly", (store) => store.get("current"))) ?? null,
      save: (text) => run("readwrite", (store) => store.put(text, "current")),
      // Archivo .json vinculado (FileSystemFileHandle). Se guarda aparte de los datos.
      loadHandle: async () => (await run("readonly", (store) => store.get("fileHandle"))) ?? null,
      saveHandle: (handle) => run("readwrite", (store) => handle ? store.put(handle, "fileHandle") : store.delete("fileHandle")),
      // Carpeta elegida para guardar (FileSystemDirectoryHandle).
      loadFolder: async () => (await run("readonly", (store) => store.get("folderHandle"))) ?? null,
      saveFolder: (handle) => run("readwrite", (store) => handle ? store.put(handle, "folderHandle") : store.delete("folderHandle"))
    };
  } catch {
    return {
      kind: "localstorage",
      load: async () => localStorage.getItem(storageKey),
      save: async (text) => localStorage.setItem(storageKey, text),
      loadHandle: async () => null,
      saveHandle: async () => {},
      loadFolder: async () => null,
      saveFolder: async () => {}
    };
  }
}
