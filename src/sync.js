// Guardar datos: archivo .json vinculado en el equipo (también en la carpeta de Google Drive para escritorio).
// La configuración de guardado vive en localStorage (por navegador), no dentro de los datos.

const syncKey = "pulso.sync";

export function syncState() {
  try {
    return { ...JSON.parse(localStorage.getItem(syncKey) || "{}") };
  } catch {
    return {};
  }
}

export function updateSyncState(patch) {
  const next = { ...syncState(), ...patch };
  try {
    localStorage.setItem(syncKey, JSON.stringify(next));
  } catch {
    // Sin localStorage el guardado sigue funcionando; solo no se recuerda la configuración.
  }
  return next;
}

// ---- Archivo en el equipo ----

export const canLinkFile = typeof window.showSaveFilePicker === "function";

export const canPickFolder = typeof window.showDirectoryPicker === "function";

// startIn: carpeta o archivo donde abre la ventana (la ubicación actual de los datos).
export function pickSaveFile(startIn) {
  return window.showSaveFilePicker({
    id: "pulso-datos",
    ...(startIn ? { startIn } : {}),
    suggestedName: "pulso-datos.json",
    types: [{ description: "Datos de Pulso (JSON)", accept: { "application/json": [".json"] } }]
  });
}

export async function writeFileHandle(handle, text) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

export async function filePermission(handle, ask = false) {
  const options = { mode: "readwrite" };
  if (await handle.queryPermission?.(options) === "granted") return true;
  if (!ask || !handle.requestPermission) return false;
  return (await handle.requestPermission(options)) === "granted";
}

export function pickFolder(startIn) {
  return window.showDirectoryPicker({ id: "pulso-carpeta", mode: "readwrite", ...(startIn ? { startIn } : {}) });
}

export async function folderHasFile(folder, name) {
  try {
    await folder.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}
