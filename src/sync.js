// Guardar datos: archivo .json vinculado en el equipo y archivo en Google Drive.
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

export function pickSaveFile() {
  return window.showSaveFilePicker({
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

// ---- Google Drive ----

export const driveFileName = "Pulso - datos.json";
const driveScope = "https://www.googleapis.com/auth/drive.file";
const fileFields = "id,name,modifiedTime,webViewLink";
let gisLoading = null;
let driveToken = null;

function loadGoogleScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoading = null;
      script.remove();
      reject(new Error("No se pudo cargar el acceso de Google. Revisa la conexión a internet."));
    };
    document.head.append(script);
  });
  return gisLoading;
}

export function driveConnected() {
  return Boolean(driveToken && driveToken.expires > Date.now() + 60 * 1000);
}

export async function connectDrive(clientId) {
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new Error("El ID de cliente no es válido. Debe terminar en .apps.googleusercontent.com.");
  }
  await loadGoogleScript();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: driveScope,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error === "access_denied" ? "No se dio permiso para usar Google Drive." : "Google no permitió la conexión (" + (response.error || "sin permiso") + ")."));
          return;
        }
        driveToken = { value: response.access_token, expires: Date.now() + Number(response.expires_in || 3600) * 1000 };
        resolve();
      },
      error_callback: (error) => reject(new Error(
        error?.type === "popup_closed" ? "Se cerró la ventana de Google sin conectar."
          : error?.type === "popup_failed_to_open" ? "El navegador bloqueó la ventana de Google. Permite las ventanas emergentes para Pulso e inténtalo de nuevo."
            : "No se pudo conectar con Google Drive."))
    });
    client.requestAccessToken({ prompt: "" });
  });
}

export function disconnectDrive() {
  if (driveToken && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(driveToken.value, () => {});
  driveToken = null;
}

export class DriveError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function driveFetch(url, options = {}) {
  if (!driveConnected()) throw new DriveError("La conexión con Google Drive venció. Pulsa «Conectar con Google Drive».", 401);
  let response;
  try {
    response = await fetch(url, { ...options, headers: { ...(options.headers ?? {}), Authorization: "Bearer " + driveToken.value } });
  } catch {
    throw new DriveError("No hay conexión con Google Drive. Revisa internet.", 0);
  }
  if (response.status === 401) {
    driveToken = null;
    throw new DriveError("La conexión con Google Drive venció. Pulsa «Conectar con Google Drive».", 401);
  }
  if (!response.ok) throw new DriveError(`Google Drive respondió con un error (${response.status}).`, response.status);
  return response;
}

export async function findDriveFile(fileId) {
  if (fileId) {
    try {
      const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${fileFields},trashed`);
      const file = await response.json();
      if (!file.trashed) return file;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const query = encodeURIComponent(`name = '${driveFileName}' and trashed = false`);
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${query}&spaces=drive&orderBy=modifiedTime%20desc&pageSize=1&fields=files(${fileFields})`);
  return (await response.json()).files?.[0] ?? null;
}

export async function saveToDrive(text, fileId) {
  if (fileId) {
    try {
      const response = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=${fileFields}`,
        { method: "PATCH", headers: { "Content-Type": "application/json; charset=UTF-8" }, body: text });
      return response.json();
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const boundary = "pulso" + crypto.randomUUID().replaceAll("-", "");
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: driveFileName, mimeType: "application/json" }) +
    `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
  const response = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${fileFields}`,
    { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  return response.json();
}

export async function loadFromDrive(fileId) {
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  return response.text();
}
