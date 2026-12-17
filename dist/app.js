// Archivo generado por build.mjs a partir de src/. No lo edites a mano: ejecuta npm run build.
"use strict";
(() => {
// ---- src/dom.js ----
// Utilidades mínimas para crear elementos del DOM.

const get = (id) => document.getElementById(id);

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(className, label, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

// ---- src/model.js ----
// Modelo de datos de Pulso: funciones puras, sin acceso al DOM ni al almacenamiento.

const defaultStages = [
  { id: "todo", name: "Por hacer" },
  { id: "doing", name: "En curso" },
  { id: "done", name: "Hechas", complete: true }
];

const boardStages = (board) => board.stages ?? defaultStages;

const storageKey = "pulso.workspace.v1";

const dateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });

const durationNumber = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

const hour = 3600000;

function prepareSprints(data) {
  let changed = false;
  for (const board of data.boards) {
    if (!board.period || board.sprints) continue;
    const sprint = { ...board.period, id: crypto.randomUUID(), name: "Sprint inicial" };
    board.sprints = [sprint];
    board.activeSprintId = sprint.id;
    changed = true;
  }
  return changed;
}

function recordSprintWork(data, now) {
  let changed = false;
  for (const board of data.boards) {
    const history = board.sprintWork ?? {};
    const assigned = new Set();
    const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
    for (const task of board.tasks) {
      if (!task.sprintId) continue;
      assigned.add(task.id);
      const stage = stages.get(task.stage);
      const events = history[task.id] ??= [];
      const previous = events.at(-1);
      const snapshot = { sprint: task.sprintId, stage: task.stage, name: stage.name, done: Boolean(stage.complete), points: Number(task.points) || 0 };
      if (previous && Object.keys(snapshot).every((key) => previous[key] === snapshot[key])) continue;
      events.push({ at: now, ...snapshot });
      changed = true;
    }
    for (const [id, events] of Object.entries(history)) {
      if (assigned.has(id) || !events.at(-1)?.sprint) continue;
      events.push({ at: now, sprint: "" });
      changed = true;
    }
    if (Object.keys(history).length) board.sprintWork = history;
  }
  return changed;
}

function observeHistory(data, at) {
  let changed = false;
  for (const board of data.boards) {
    for (const task of board.tasks) {
      if (task.history) continue;
      const stage = boardStages(board).find((item) => item.id === task.stage);
      task.history = [{ at, stage: task.stage, name: stage?.name, kind: "observed" }];
      changed = true;
    }
  }
  return changed;
}

function recordStage(task, stageId, stages, history) {
  const destination = stages.find((stage) => stage.id === stageId);
  const source = stages.find((stage) => stage.id === history?.at(-1)?.stage);
  const entry = { at: new Date().toISOString(), stage: stageId, name: destination?.name, kind: history ? "moved" : "created" };
  task.history = history ?? [];
  if (history?.at(-1)?.stage !== stageId) {
    if (destination?.complete && !source?.complete) entry.finished = true;
    task.history.push(entry);
  }
  task.stage = stageId;
}

function firstSprint(today = localDate(new Date())) {
  const end = new Date(today + "T00:00:00");
  end.setDate(end.getDate() + 6);
  return { id: crypto.randomUUID(), name: "Semana 1", start: today, end: localDate(end), goal: "" };
}

function newBoard(name, today = localDate(new Date())) {
  const sprint = firstSprint(today);
  return { id: crypto.randomUUID(), name, tasks: [], sprints: [sprint], activeSprintId: sprint.id };
}

function ensureFirstSprint(data, today = localDate(new Date())) {
  let changed = false;
  for (const board of data.boards) {
    if (board.sprints?.length) continue;
    const sprint = firstSprint(today);
    board.sprints = [sprint];
    board.activeSprintId = sprint.id;
    changed = true;
  }
  return changed;
}

function initialWorkspace() {
  const board = newBoard("Mi primer tablero");
  return { version: 1, activeId: board.id, boards: [board] };
}

function defaultSprintFor(board) {
  const sprints = board.sprints ?? [];
  return sprints.find((sprint) => sprint.id === board.activeSprintId)?.id ?? "";
}

function validateWorkspace(data) {
  if (!data || typeof data !== "object" || data.version !== 1 || !Array.isArray(data.boards) || !data.boards.length) {
    throw new Error("El archivo no es una copia de Pulso.");
  }
  for (const board of data.boards) {
    if (typeof board?.id !== "string" || typeof board.name !== "string" || !Array.isArray(board.tasks)) {
      throw new Error("La copia tiene un tablero incompleto.");
    }
    for (const task of board.tasks) {
      if (typeof task?.id !== "string" || typeof task.title !== "string" || typeof task.stage !== "string") {
        throw new Error(`La copia tiene una tarea incompleta en «${board.name}».`);
      }
    }
  }
  if (!data.boards.some((board) => board.id === data.activeId)) data.activeId = data.boards[0].id;
  return data;
}

function assignUnsprintedToWeekOne(data) {
  data.migrations ??= {};
  if (data.migrations.weekOneAssigned) return false;
  for (const board of data.boards) {
    const week = board.sprints?.find((sprint) => sprint.name === "Semana 1");
    if (!week) continue;
    for (const task of board.tasks) if (!task.sprintId) task.sprintId = week.id;
  }
  data.migrations.weekOneAssigned = true;
  return true;
}

function prepareWorkspace(data, now = new Date().toISOString()) {
  const sprintsMigrated = prepareSprints(data);
  const firstSprintAdded = ensureFirstSprint(data, localDate(new Date(now)));
  const weekOneAssigned = assignUnsprintedToWeekOne(data);
  const tasksObserved = observeHistory(data, now);
  const sprintsShared = shareSprints(data, localDate(new Date(now)));
  const scopeObserved = recordSprintWork(data, now);
  const ownersShared = shareOwners(data);
  const settingsPrepared = prepareSettings(data);
  return sprintsShared || ownersShared || settingsPrepared || sprintsMigrated || firstSprintAdded || weekOneAssigned || tasksObserved || scopeObserved;
}

function taskOwners(task) {
  const list = Array.isArray(task?.owners) ? task.owners : task?.owner ? [task.owner] : [];
  const seen = new Set();
  return list.map((name) => String(name ?? "").trim()).filter((name) => {
    const key = normalize(name);
    if (!name || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Varios responsables: owners es la lista; owner guarda el primero para datos y copias antiguas.
function setTaskOwners(task, names) {
  task.owners = taskOwners({ owners: names });
  task.owner = task.owners[0] ?? "";
  return task;
}

function ownerNames(names) {
  return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " y " + names.at(-1);
}

function normalize(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function taskNeedsAttention(task, stage, today) {
  return !stage.complete && (Boolean(task.blocked) || Boolean(task.due && task.due < today));
}

function localDate(date) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((part) => String(part).padStart(2, "0")).join("-");
}

function defaultPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 13);
  return { start: localDate(start), end: localDate(end), goal: "" };
}

function formatDuration(hours) {
  return hours >= 24 ? durationNumber.format(hours / 24) + " d" : durationNumber.format(hours) + " h";
}

const selectedSprint = (board) => board.sprints?.find((sprint) => sprint.id === board.activeSprintId);

function sprintTimeline(board, sprint, now = Date.now()) {
  const start = new Date(sprint.start + "T00:00:00");
  const final = new Date(sprint.end + "T00:00:00");
  const states = new Map(boardStages(board).map((stage) => [stage.id, stage.name]));
  const changes = [];
  for (const [id, events] of Object.entries(board.sprintWork ?? {})) {
    if (!events.some((entry) => entry.sprint === sprint.id)) continue;
    for (const entry of events) {
      changes.push({ ...entry, id, time: Date.parse(entry.at) });
      if (entry.sprint === sprint.id && !states.has(entry.stage)) states.set(entry.stage, entry.name);
    }
  }
  changes.sort((left, right) => left.time - right.time);
  const counts = new Map();
  const current = new Map();
  let scope = 0;
  let done = 0;
  let cursor = 0;
  const days = [];
  function advance(until) {
    while (cursor < changes.length && changes[cursor].time < until) {
      const entry = changes[cursor++];
      const previous = current.get(entry.id);
      if (previous) {
        scope -= previous.points;
        if (previous.done) done -= previous.points;
        counts.set(previous.stage, counts.get(previous.stage) - 1);
        current.delete(entry.id);
      }
      if (entry.sprint === sprint.id) {
        current.set(entry.id, entry);
        scope += entry.points;
        if (entry.done) done += entry.points;
        counts.set(entry.stage, (counts.get(entry.stage) ?? 0) + 1);
      }
    }
  }
  advance(start.getTime() + 1);
  const openingRemaining = scope - done;
  days.push({ label: "Inicio", date: "", scope: start.getTime() <= now ? scope : null, done, counts: new Map(counts) });
  for (const date = new Date(start); date <= final; date.setDate(date.getDate() + 1)) {
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    advance(Math.min(next.getTime(), now + 1));
    days.push({
      label: localDate(date).slice(5),
      date: localDate(date),
      scope: date.getTime() <= now ? scope : null,
      done,
      counts: new Map(counts)
    });
  }
  const initialRemaining = openingRemaining || (days[1].scope ?? 0) - days[1].done;
  final.setDate(final.getDate() + 1);
  const observed = changes.some((entry) => entry.sprint === sprint.id && entry.time <= now && entry.time < final.getTime());
  return { states, days, initialRemaining, observed };
}

function periodMetrics(tasks, period) {
  const start = new Date(period.start + "T00:00:00");
  const end = new Date(period.end + "T00:00:00");
  end.setDate(end.getDate() + 1);
  const inPeriod = (entry) => {
    const at = Date.parse(entry.at);
    return at >= start.getTime() && at < end.getTime();
  };
  const created = tasks.filter((task) => task.history.some((entry) => entry.kind === "created" && inPeriod(entry))).length;
  const finished = tasks.filter((task) => task.history.some((entry) => entry.finished && inPeriod(entry))).length;
  const cycles = tasks.flatMap((task) => {
    const origin = task.history[0];
    const finish = task.history.find((entry) => entry.finished);
    return origin.kind === "created" && finish && inPeriod(finish) ? [(Date.parse(finish.at) - Date.parse(origin.at)) / hour] : [];
  });
  const averageCycle = cycles.length ? cycles.reduce((sum, value) => sum + value, 0) / cycles.length : null;
  return { created, finished, averageCycle };
}

function stageDelays(board, today, now = Date.now()) {
  return boardStages(board).filter((stage) => !stage.complete).map((stage) => {
    const active = board.tasks.filter((task) => task.stage === stage.id);
    const overdue = active.filter((task) => task.due && task.due < today).length;
    const hours = active.reduce((total, task) => total + Math.max(0, now - Date.parse(task.history.at(-1).at)) / hour, 0);
    return { stage, active: active.length, overdue, averageHours: active.length ? hours / active.length : null };
  });
}

// Descripción con formato: se guarda como HTML limpio. Las descripciones antiguas son texto plano.
function isRichText(value) {
  return /<\/?(p|div|br|strong|b|em|i|u|s|ul|ol|li|h3|h4|a|blockquote|pre|code)\b[^>]*>/i.test(String(value ?? ""));
}

const htmlEntities = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&amp;": "&" };

// Texto plano de una descripción (para correo, búsqueda e indicadores). Funciona sin DOM.
function descriptionText(value) {
  const source = String(value ?? "");
  if (!isRichText(source)) return source.trim();
  return source
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, items) => { let n = 0; return items.replace(/<li\b[^>]*>/gi, () => `\n${++n}. `) + "\n"; })
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h3|h4|blockquote|pre|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (entity) => htmlEntities[entity])
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Correo de estado en HTML con estilos en línea (para pegar en Gmail): encabezado, indicadores y barras.
const mailEscape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function priorityTone(priority) {
  const value = normalize(priority ?? "");
  if (/urgente|critica|alta|high/.test(value)) return ["#fde8e8", "#b42318"];
  if (/media|normal|medium/.test(value)) return ["#fff4e0", "#b54708"];
  if (/baja|low/.test(value)) return ["#e7f6ec", "#1e7a45"];
  return ["#eef0f3", "#4a5565"];
}

function mailBar(percent, color, height = 12) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = value ? `<td width="${value}%" style="background:${color};height:${height}px;font-size:0;line-height:0;border-radius:${height / 2}px 0 0 ${height / 2}px">&nbsp;</td>` : "";
  const empty = value < 100 ? `<td width="${100 - value}%" style="background:#e6e9ee;height:${height}px;font-size:0;line-height:0">&nbsp;</td>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-radius:${height / 2}px;overflow:hidden"><tr>${filled}${empty}</tr></table>`;
}

function statusEmailHtml(data) {
  const { board, task, today, stage, complete, parent, children, checklist, checks, progress, expected, pending, description, owners, sprint, day, stages, ownerLabel } = data;
  const font = "font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif";
  const green = "#1f5c3f";
  const late = !complete && task.due && task.due < today;
  const days = task.due ? daysBetween(today, task.due) : null;
  const progressColor = complete ? "#1e7a45" : expected !== null && progress < expected ? "#d9480f" : "#2f6fde";
  const [prioBg, prioFg] = priorityTone(task.priority);
  const chip = (text, bg, fg) => `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${bg};color:${fg};font-size:12px;font-weight:600">${mailEscape(text)}</span>`;
  const heading = (text) => `<tr><td style="padding:22px 28px 8px"><div style="${font};font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${green};border-bottom:2px solid #e3ebe6;padding-bottom:6px">${text}</div></td></tr>`;
  const block = (content) => `<tr><td style="padding:4px 28px">${content}</td></tr>`;
  const tile = (label, value, note, color) => `<td width="25%" valign="top" style="padding:6px"><div style="background:#f6f8fa;border:1px solid #e6e9ee;border-radius:10px;padding:12px 10px;text-align:center">
    <div style="${font};font-size:11px;color:#667085;text-transform:uppercase;letter-spacing:.04em">${label}</div>
    <div style="${font};font-size:22px;font-weight:700;color:${color};margin-top:4px">${value}</div>
    <div style="${font};font-size:11px;color:#667085;margin-top:2px">${note}</div></div></td>`;
  const dueValue = complete ? "✔" : days === null ? "—" : days < 0 ? `${-days}` : `${days}`;
  const dueNoteShort = complete ? "terminada" : days === null ? "sin fecha de fin" : days < 0 ? `día${days === -1 ? "" : "s"} de atraso` : days === 0 ? "vence hoy" : `día${days === 1 ? "" : "s"} restante${days === 1 ? "" : "s"}`;
  const dueColor = complete ? "#1e7a45" : days === null ? "#667085" : days < 0 ? "#b42318" : days <= 3 ? "#d9480f" : "#1e7a45";
  const tiles = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    ${tile("Avance", `${progress}%`, expected !== null ? `esperado ${expected}%` : complete ? "completada" : "real", progressColor)}
    ${tile("Plazo", dueValue, dueNoteShort, dueColor)}
    ${tile("Prioridad", `<span style="font-size:16px">${chip(task.priority || "Sin definir", prioBg, prioFg)}</span>`, "nivel", prioFg)}
    ${tile(checks.total ? "Chequeo" : "Subtareas", checks.total ? `${checks.done}/${checks.total}` : children.length ? `${subtaskProgress(board, task.id).done}/${children.length}` : "—", checks.total ? "puntos cumplidos" : children.length ? "terminadas" : "no aplica", "#344054")}
  </tr></table>`;
  const row = (label, value) => `<tr><td width="34%" style="${font};font-size:13px;color:#667085;padding:7px 0;border-bottom:1px solid #f0f2f5">${label}</td><td style="${font};font-size:13px;color:#1d2939;font-weight:600;padding:7px 0;border-bottom:1px solid #f0f2f5">${value}</td></tr>`;
  const general = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    ${row("Responsable", `👤 ${mailEscape(owners)}`)}
    ${row("Prioridad", chip(task.priority || "Sin definir", prioBg, prioFg))}
    ${row("Estado", chip(`${stage?.name ?? "Sin estado"}${complete ? " ✔" : ""}`, complete ? "#e7f6ec" : "#e8f0fe", complete ? "#1e7a45" : "#1d4ed8"))}
    ${task.kind && kindLabels[task.kind] ? row("Tipo", mailEscape(kindLabels[task.kind])) : ""}
    ${sprint ? row("Sprint", mailEscape(sprint.name)) : ""}
    ${parent ? row("Subtarea de", mailEscape(parent.title)) : ""}
    ${task.points !== "" && task.points != null ? row("Puntos de historia", mailEscape(task.points)) : ""}
    ${task.blocked ? row("Bloqueo", `<span style="color:#b42318">⛔ ${mailEscape(task.blocked)}</span>`) : ""}
  </table>`;
  // Línea de tiempo: inicio → hoy → fin.
  let timeline = "";
  if (task.startDate && task.due && task.due > task.startDate) {
    const total = daysBetween(task.startDate, task.due);
    const elapsed = Math.max(0, Math.min(total, daysBetween(task.startDate, today)));
    timeline = `<div style="${font};font-size:12px;color:#667085;margin:10px 0 4px">Tiempo transcurrido: ${Math.round(elapsed / total * 100)}% del plazo (${elapsed} de ${total} días)</div>${mailBar(elapsed / total * 100, late ? "#b42318" : "#8aa79a", 8)}`;
  }
  const dates = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td width="50%" style="padding:4px 6px 4px 0"><div style="border-left:4px solid ${green};background:#f6f8fa;padding:10px 12px;border-radius:6px"><div style="${font};font-size:11px;color:#667085;text-transform:uppercase">📅 Fecha de inicio</div><div style="${font};font-size:15px;font-weight:700;color:#1d2939">${mailEscape(day(task.startDate) || "Sin definir")}</div></div></td>
    <td width="50%" style="padding:4px 0 4px 6px"><div style="border-left:4px solid ${dueColor};background:#f6f8fa;padding:10px 12px;border-radius:6px"><div style="${font};font-size:11px;color:#667085;text-transform:uppercase">🏁 Fecha de fin</div><div style="${font};font-size:15px;font-weight:700;color:#1d2939">${mailEscape(day(task.due) || "Sin definir")}</div><div style="${font};font-size:12px;color:${dueColor}">${mailEscape(data.dueNote.replace(/^ \(|\)$/g, ""))}</div></div></td>
  </tr></table>${timeline}`;
  const barLine = (label, value, color) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0"><tr>
    <td width="26%" style="${font};font-size:13px;color:#344054">${label}</td><td width="60%">${mailBar(value, color)}</td><td width="14%" align="right" style="${font};font-size:13px;font-weight:700;color:${color}">${value}%</td></tr></table>`;
  const advance = barLine("Avance real", progress, progressColor) +
    (expected !== null ? barLine("Esperado a hoy", expected, "#98a2b3") : "") +
    (expected !== null && progress < expected ? `<div style="${font};font-size:12px;color:#d9480f;margin-top:4px">⚠ Atraso de ${expected - progress} puntos frente a lo esperado.</div>` :
      expected !== null ? `<div style="${font};font-size:12px;color:#1e7a45;margin-top:4px">✔ Al día con lo esperado.</div>` : "");
  const checklistHtml = checklist.slice(0, 30).map((item) => `<tr><td width="28" valign="top" style="padding:5px 0;font-size:15px;color:${item.done ? "#1e7a45" : "#98a2b3"}">${item.done ? "☑" : "☐"}</td><td style="${font};font-size:13px;padding:5px 0;color:${item.done ? "#667085" : "#1d2939"};${item.done ? "text-decoration:line-through" : ""}">${mailEscape(item.text)}</td></tr>`).join("") +
    (checklist.length > 30 ? `<tr><td></td><td style="${font};font-size:12px;color:#667085">… y ${checklist.length - 30} más</td></tr>` : "");
  const th = (text, align = "left") => `<th align="${align}" style="${font};font-size:11px;color:#667085;text-transform:uppercase;font-weight:600;padding:6px 6px;border-bottom:2px solid #e6e9ee">${text}</th>`;
  const td = (content, extra = "") => `<td style="${font};font-size:12px;color:#1d2939;padding:7px 6px;border-bottom:1px solid #f0f2f5;${extra}">${content}</td>`;
  const childHtml = children.slice(0, 20).map((child) => {
    const childStage = stages.find((item) => item.id === child.stage);
    const value = emailProgress(board, child);
    const [bg, fg] = priorityTone(child.priority);
    const period = [day(child.startDate), day(child.due)].filter(Boolean).join(" → ");
    return `<tr>${td(`<b>${mailEscape(child.title)}</b>`)}${td(mailEscape(ownerLabel(taskOwners(child))))}${td(child.priority ? chip(child.priority, bg, fg) : "—")}${td(mailEscape(period || "—"))}${td(`${mailBar(value, childStage?.complete ? "#1e7a45" : "#2f6fde", 8)}<div style="font-size:11px;color:#667085">${value}% · ${mailEscape(childStage?.name ?? "Sin estado")}</div>`, "width:22%")}</tr>`;
  }).join("");
  const pendingHtml = pending.slice(0, 15).map((item) => `<tr>${td(mailEscape(item.text))}${td(mailEscape(item.owner || "—"))}${td(item.due ? `<span style="color:${item.due < today ? "#b42318" : "#1d2939"}">${mailEscape(day(item.due))}${item.due < today ? " (vencido)" : ""}</span>` : "—")}</tr>`).join("");
  const sections = [
    heading("Resumen"), block(tiles),
    heading("Datos generales"), block(general),
    heading("Fechas"), block(dates),
    heading("Avance"), block(advance),
    checks.total ? heading(`Lista de chequeo · ${checks.done} de ${checks.total}`) + block(mailBar(checks.done / checks.total * 100, "#1e7a45", 8) + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">${checklistHtml}</table>`) : "",
    children.length ? heading(`Subtareas · ${subtaskProgress(board, task.id).done} de ${children.length} terminadas`) + block(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${th("Subtarea")}${th("Responsable")}${th("Prioridad")}${th("Fechas")}${th("Avance")}</tr>${childHtml}</table>`) : "",
    pending.length ? heading(`Compromisos pendientes de reunión · ${pending.length}`) + block(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${th("Compromiso")}${th("Responsable")}${th("Fecha")}</tr>${pendingHtml}</table>`) : "",
    description ? heading("Descripción") + block(`<div style="${font};font-size:13px;color:#344054;line-height:1.5;white-space:pre-wrap">${mailEscape(description.length > 600 ? description.slice(0, 600) + "…" : description)}</div>`) : ""
  ].join("");
  return `<div style="background:#eef2f0;padding:16px 0"><table role="presentation" width="640" align="center" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #dfe5e1">
    <tr><td style="background:${green};padding:22px 28px">
      <div style="${font};font-size:12px;color:#b9d3c6;letter-spacing:.08em;text-transform:uppercase">Pulso · Estado de la ${parent ? "subtarea" : "tarea"}</div>
      <div style="${font};font-size:22px;font-weight:700;color:#ffffff;margin-top:4px">${mailEscape(task.title)}</div>
      <div style="${font};font-size:13px;color:#d6e6dd;margin-top:4px">Tablero «${mailEscape(board.name)}»${late ? ` &nbsp;<span style="background:#b42318;color:#fff;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:700">VENCIDA</span>` : ""}</div>
    </td></tr>
    <tr><td style="padding:18px 28px 0;${font};font-size:14px;color:#344054">${owners === "Sin asignar" ? "Hola" : `Hola ${mailEscape(owners)}`},<br>te comparto el estado actualizado de esta ${parent ? "subtarea" : "tarea"}.</td></tr>
    ${sections}
    <tr><td style="padding:22px 28px;${font};font-size:11px;color:#98a2b3;border-top:1px solid #f0f2f5;margin-top:16px">Enviado desde Pulso · ${mailEscape(day(today))}</td></tr>
  </table></div>`;
}

// Avance de una tarea para el correo: si tiene subtareas, el promedio de ellas; si no, taskEarned.
function emailProgress(board, task) {
  const stage = boardStages(board).find((item) => item.id === task.stage);
  if (stage?.complete) return 100;
  const children = subtasksOf(board, task.id);
  if (children.length) return Math.round(children.reduce((sum, child) => sum + taskEarned(board, child), 0) / children.length);
  return taskEarned(board, task);
}

function statusEmail(board, task, today) {
  const stages = boardStages(board);
  const stage = stages.find((item) => item.id === task.stage);
  const names = taskOwners(task);
  const profiles = names.map((name) => board.owners?.find((item) => normalize(item.name) === normalize(name)));
  const sprint = board.sprints?.find((item) => item.id === task.sprintId);
  const day = (value) => value ? dateFormat.format(new Date(value + "T00:00:00")) : "";
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const bar = (percent) => "▰".repeat(Math.round(percent / 10)) + "▱".repeat(10 - Math.round(percent / 10));
  const ownerLabel = (list) => list.length ? ownerNames(list) : "Sin asignar";
  const complete = Boolean(stage?.complete);
  const parent = parentTask(board, task);
  const children = subtasksOf(board, task.id);
  const checklist = Array.isArray(task.checklist) ? task.checklist : [];
  const checks = checklistProgress(task);
  const progress = emailProgress(board, task);
  const expected = complete ? null : taskExpected(task, today);
  let dueNote = "";
  if (task.due && complete) {
    const finished = taskFinishedAt(task);
    dueNote = finished ? ` (terminada el ${day(finished)}${finished > task.due ? ", fuera de plazo" : ""})` : "";
  } else if (task.due) {
    const days = daysBetween(today, task.due);
    dueNote = days < 0 ? ` (vencida hace ${plural(-days, "día")})` : days === 0 ? " (vence hoy)" : ` (faltan ${plural(days, "día")})`;
  }
  const description = descriptionText(task.description);
  const section = (title, rows) => rows.filter(Boolean).length ? ["", title, ...rows.filter(Boolean)] : [];
  const general = [
    `- Responsable: ${ownerLabel(names.map((item, index) => profiles[index]?.name || item))}`,
    `- Prioridad: ${task.priority || "Sin definir"}`,
    `- Estado: ${stage?.name ?? "Sin estado"}${complete ? " (terminada)" : ""}`,
    task.kind && kindLabels[task.kind] && `- Tipo: ${kindLabels[task.kind]}`,
    sprint && `- Sprint: ${sprint.name}`,
    parent && `- Subtarea de: ${parent.title}`,
    task.points !== "" && task.points != null && `- Puntos de historia: ${task.points}`,
    task.epic && `- Épica o entrega: ${task.epic}`
  ];
  const dates = [
    `- Fecha de inicio: ${day(task.startDate) || "Sin definir"}`,
    `- Fecha de fin: ${day(task.due) || "Sin definir"}${dueNote}`,
    task.startDate && task.due && task.due >= task.startDate && `- Duración prevista: ${plural(daysBetween(task.startDate, task.due) + 1, "día")}`
  ];
  const advance = [
    `- Avance: ${progress} % ${bar(progress)}`,
    expected !== null && `- Avance esperado a hoy: ${expected} %${progress < expected ? ` (atraso de ${expected - progress} puntos)` : ""}`,
    children.length && `- Subtareas terminadas: ${subtaskProgress(board, task.id).done} de ${children.length}`,
    checks.total && `- Lista de chequeo: ${checks.done} de ${checks.total} puntos cumplidos`,
    task.blocked && `- Bloqueo: ${task.blocked}`
  ];
  const checklistRows = checklist.slice(0, 30).map((item) => `  [${item.done ? "x" : " "}] ${item.text}`);
  if (checklist.length > 30) checklistRows.push(`  … y ${checklist.length - 30} más`);
  const childRows = children.slice(0, 20).map((child) => {
    const childStage = stages.find((item) => item.id === child.stage);
    const period = [day(child.startDate), day(child.due)].filter(Boolean).join(" a ");
    return `  • ${child.title} — ${childStage?.name ?? "Sin estado"} · ${emailProgress(board, child)} % · ${ownerLabel(taskOwners(child))}` +
      `${child.priority ? ` · Prioridad ${child.priority}` : ""}${period ? ` · ${period}` : ""}`;
  });
  if (children.length > 20) childRows.push(`  … y ${children.length - 20} más`);
  const pending = (task.meeting?.commitments ?? []).filter((item) => !item.done);
  const meetingRows = pending.slice(0, 15).map((item) =>
    `  • ${item.text}${item.owner ? ` — ${item.owner}` : ""}${item.due ? ` · ${day(item.due)}${item.due < today ? " (vencido)" : ""}` : ""}`);
  const html = statusEmailHtml({
    board, task, today, stage, complete, parent, children, checklist, checks, progress, expected, pending, description,
    owners: ownerLabel(names.map((item, index) => profiles[index]?.name || item)), sprint, dueNote, day, stages, ownerLabel
  });
  const name = ownerNames(names.map((item, index) => profiles[index]?.name || item));
  const lines = [
    name ? `Hola ${name},` : "Hola,",
    "",
    `Te comparto el estado de la ${parent ? "subtarea" : "tarea"} «${task.title}» del tablero «${board.name}»:`,
    ...section("DATOS GENERALES", general),
    ...section("FECHAS", dates),
    ...section("AVANCE", advance),
    ...(checks.total ? section(`LISTA DE CHEQUEO (${checks.done} de ${checks.total})`, checklistRows) : []),
    ...(children.length ? section("SUBTAREAS", childRows) : []),
    ...(pending.length ? section(`COMPROMISOS PENDIENTES DE REUNIÓN (${pending.length})`, meetingRows) : []),
    ...(description ? ["", "DESCRIPCIÓN", description.length > 600 ? description.slice(0, 600) + "…" : description] : []),
    "",
    "Enviado desde Pulso."
  ];
  return {
    to: profiles.map((profile) => profile?.email).filter(Boolean).join(","),
    subject: `Estado de la ${parent ? "subtarea" : "tarea"}: ${task.title} · ${stage?.name ?? "Sin estado"} · ${progress} %`,
    body: lines.join("\n"),
    html
  };
}

function placeTask(board, taskId, beforeId) {
  const index = board.tasks.findIndex((task) => task.id === taskId);
  if (index < 0) throw new Error("La tarea ya no existe");
  const [task] = board.tasks.splice(index, 1);
  const before = beforeId ? board.tasks.findIndex((item) => item.id === beforeId) : -1;
  if (before < 0) board.tasks.push(task);
  else board.tasks.splice(before, 0, task);
  return task;
}

function dueState(task, stage, today, soonDays = 2) {
  if (!task.due) return "";
  if (stage?.complete) return "done";
  if (task.due < today) return "late";
  const limit = new Date(today + "T00:00:00");
  limit.setDate(limit.getDate() + soonDays);
  return task.due <= localDate(limit) ? "soon" : "";
}

function matchesFilters(task, stage, filters, today) {
  if (filters.search && !normalize(`${task.title} ${descriptionText(task.description)} ${task.epic ?? ""}`).includes(filters.search)) return false;
  if (filters.owner === "-" && taskOwners(task).length) return false;
  if (filters.owner && filters.owner !== "-" && !taskOwners(task).some((name) => normalize(name) === filters.owner)) return false;
  if (filters.priority === "-" && task.priority) return false;
  if (filters.priority && filters.priority !== "-" && task.priority !== filters.priority) return false;
  if (filters.attention && !taskNeedsAttention(task, stage, today)) return false;
  return true;
}

function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

function taskStatus(task, stage, today) {
  if (stage?.complete) return "done";
  if (task.blocked) return "blocked";
  if (task.due && task.due < today) return "late";
  return "open";
}

const statusLabels = { open: "En plazo", done: "Terminada", blocked: "Bloqueada", late: "Vencida" };

function taskProgress(stage, stages) {
  if (!stage) return 0;
  if (stage.complete) return 100;
  const open = stages.filter((item) => !item.complete);
  const index = open.findIndex((item) => item.id === stage.id);
  return open.length > 1 ? Math.round(index / open.length * 100) : 0;
}

function dashboardSummary(board, sprint, today) {
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const tasks = sprint ? board.tasks.filter((task) => task.sprintId === sprint.id) : board.tasks;
  const summary = { total: tasks.length, done: 0, late: 0, blocked: 0, points: 0, pointsDone: 0, owners: new Map() };
  for (const task of tasks) {
    const status = taskStatus(task, stages.get(task.stage), today);
    const points = Number(task.points) || 0;
    summary.points += points;
    if (status === "done") {
      summary.done++;
      summary.pointsDone += points;
    }
    if (status === "late") summary.late++;
    if (status === "blocked") summary.blocked++;
    for (const name of taskOwners(task).length ? taskOwners(task) : ["Sin responsable"]) {
      const owner = summary.owners.get(normalize(name)) ?? { name, active: 0, late: 0, done: 0 };
      if (status === "done") owner.done++;
      else owner.active++;
      if (status === "late") owner.late++;
      summary.owners.set(normalize(name), owner);
    }
  }
  summary.percent = summary.total ? Math.round(summary.done / summary.total * 100) : 0;
  return summary;
}

function shiftDate(value, days) {
  const date = new Date(value + "T00:00:00");
  date.setDate(date.getDate() + days);
  return localDate(date);
}

function daysBetween(start, end) {
  return Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000);
}

function dependents(board, taskId) {
  const result = new Set();
  const pending = [taskId];
  while (pending.length) {
    const current = pending.pop();
    for (const task of board.tasks) {
      if (task.dependsOn?.includes(current) && !result.has(task.id)) {
        result.add(task.id);
        pending.push(task.id);
      }
    }
  }
  return result;
}

function dependencyOptions(board, taskId) {
  const blocked = taskId ? dependents(board, taskId) : new Set();
  return board.tasks.filter((task) => task.id !== taskId && !blocked.has(task.id));
}

function dependencyLinks(board) {
  const byId = new Map(board.tasks.map((task) => [task.id, task]));
  const links = [];
  for (const task of board.tasks) {
    for (const id of task.dependsOn ?? []) {
      const before = byId.get(id);
      if (!before) continue;
      const beforeEnd = before.due || before.startDate;
      const afterStart = task.startDate || task.due;
      links.push({ from: before, to: task, conflict: Boolean(beforeEnd && afterStart && afterStart < beforeEnd) });
    }
  }
  return links;
}

function pendingPredecessors(board, task) {
  const complete = new Set(boardStages(board).filter((stage) => stage.complete).map((stage) => stage.id));
  return (task.dependsOn ?? []).map((id) => board.tasks.find((item) => item.id === id)).filter((item) => item && !complete.has(item.stage));
}

const defaultPriorities = ["Alta", "Media", "Baja"];
const boardPriorities = (board) => board.priorities ?? defaultPriorities;
const ownerColors = ["#5642c5", "#0b8a6f", "#b4532a", "#216bbb", "#bd4576", "#617d22", "#7052a0", "#a3243b"];

function nextSprint(board, today = localDate(new Date())) {
  const sprints = board.sprints ?? [];
  const last = sprints.reduce((latest, sprint) => !latest || sprint.end > latest.end ? sprint : latest, null);
  const start = last?.end && last.end >= today ? shiftDate(last.end, 1) : today;
  const weekly = sprints.length === 0 || sprints.every((sprint) => /^Semana \d+$/.test(sprint.name));
  return { name: weekly ? `Semana ${sprints.length + 1}` : `Sprint ${sprints.length + 1}`, start, end: shiftDate(start, 6) };
}

function nameTaken(names, name) {
  return names.some((item) => normalize(item.trim()) === normalize(name.trim()));
}

function parentTask(board, task) {
  return task?.parentId ? board.tasks.find((item) => item.id === task.parentId) ?? null : null;
}

function isTopLevel(board, task) {
  return !parentTask(board, task);
}

function subtasksOf(board, taskId) {
  return taskId ? board.tasks.filter((task) => task.parentId === taskId) : [];
}

function subtaskProgress(board, taskId) {
  const stages = boardStages(board);
  const items = subtasksOf(board, taskId);
  const done = items.filter((task) => stages.find((stage) => stage.id === task.stage)?.complete).length;
  return { done, total: items.length };
}

function checklistProgress(task) {
  const items = Array.isArray(task?.checklist) ? task.checklist : [];
  return { done: items.filter((item) => item.done).length, total: items.length };
}

function cleanChecklist(items) {
  return (Array.isArray(items) ? items : [])
    .map((item) => ({ id: String(item.id || crypto.randomUUID()), text: String(item.text ?? "").trim().slice(0, 200), done: Boolean(item.done) }))
    .filter((item) => item.text);
}

function nestedOrder(board, tasks) {
  const included = new Set(tasks.map((task) => task.id));
  const result = [];
  for (const task of tasks) {
    const parent = parentTask(board, task);
    if (parent && included.has(parent.id)) continue;
    result.push(task);
    for (const child of tasks) if (child.parentId === task.id) result.push(child);
  }
  return result;
}

// Directorio único de responsables: lo comparten todos los tableros (también los nuevos).
function shareOwners(data) {
  const before = JSON.stringify([data.owners ?? null, data.boards.map((board) => board.owners ?? null)]);
  const list = [];
  const index = new Map();
  for (const owner of [...(data.owners ?? []), ...data.boards.flatMap((board) => board.owners ?? [])]) {
    const name = String(owner?.name ?? "").trim();
    if (!name) continue;
    const found = index.get(normalize(name));
    if (found) {
      if (!found.email && owner.email) found.email = String(owner.email).trim();
      continue;
    }
    const entry = { id: String(owner.id || crypto.randomUUID()), name, email: String(owner.email ?? "").trim(),
      color: owner.color || ownerColors[list.length % ownerColors.length] };
    index.set(normalize(name), entry);
    list.push(entry);
  }
  data.owners = list;
  for (const board of data.boards) board.owners = structuredClone(list);
  return JSON.stringify([data.owners, data.boards.map((board) => board.owners)]) !== before;
}

// Informe gerencial: resumen de ejecución por tablero (proyecto).
function managementReport(data, today) {
  const projects = data.boards.map((board) => {
    const stages = boardStages(board);
    const stageOf = (task) => stages.find((stage) => stage.id === task.stage);
    // La ejecución se mide por tareas: cada tarea de trabajo (sin subtareas) cuenta una vez; el tablero solo agrupa.
    const activities = workTasks(board);
    const first = stages[0]?.id;
    const counts = { pending: 0, progress: 0, done: 0 };
    for (const task of activities) {
      const stage = stageOf(task);
      if (stage?.complete) counts.done += 1;
      else if (task.stage === first) counts.pending += 1;
      else counts.progress += 1;
    }
    const open = (task) => !stageOf(task)?.complete;
    const lateTasks = activities.filter((task) => open(task) && task.due && task.due < today).map((task) => ({
      title: task.title, owner: taskOwners(task).join(", "), stage: stageOf(task)?.name ?? "Sin estado", due: task.due, delay: daysBetween(task.due, today),
      parent: parentTask(board, task)?.title ?? ""
    }));
    const overdue = lateTasks.length;
    const blocks = board.tasks.filter((task) => open(task) && String(task.blocked ?? "").trim()).map((task) => ({
      id: task.id, title: task.title, reason: task.blocked.trim(), owner: taskOwners(task).join(", "), stage: stageOf(task)?.name ?? "Sin estado",
      due: task.due || "", parent: parentTask(board, task)?.title ?? ""
    }));
    const total = activities.length;
    const percent = total ? Math.round(counts.done / total * 100) : 0;
    const health = !total ? "empty" : counts.done === total ? "done" : blocks.length || overdue ? "attention" : "ontrack";
    const sprint = board.sprints?.find((item) => item.id === board.activeSprintId);
    const execution = taskExecution(board, activities, today);
    return { id: board.id, name: board.name, total, ...counts, overdue, lateTasks, blocks, percent, health, sprint: sprint?.name ?? "", life: boardLife(board, today),
      execution, scheduleIndex: execution.index, scheduleLevel: scheduleLevel(execution.index), compliance: deadlineCompliance(board, activities),
      stages: stages.map((stage) => ({ name: stage.name, complete: Boolean(stage.complete), count: activities.filter((task) => task.stage === stage.id).length })) };
  });
  const sum = (key) => projects.reduce((total, project) => total + project[key], 0);
  const total = sum("total");
  const expectedSum = projects.reduce((value, project) => value + project.execution.expectedSum, 0);
  const earnedSum = projects.reduce((value, project) => value + project.execution.earnedSum, 0);
  const dated = projects.reduce((value, project) => value + project.execution.dated, 0);
  const index = expectedSum ? Math.round(earnedSum / expectedSum * 100) / 100 : null;
  return {
    date: today,
    projects,
    totals: { projects: projects.length, total, done: sum("done"), progress: sum("progress"), pending: sum("pending"), overdue: sum("overdue"),
      blocks: projects.reduce((count, project) => count + project.blocks.length, 0), percent: total ? Math.round(sum("done") / total * 100) : 0,
      measured: projects.reduce((count, project) => count + project.compliance.measured, 0),
      onTime: projects.reduce((count, project) => count + project.compliance.onTime, 0),
      dated, index, level: scheduleLevel(index),
      expected: dated ? Math.round(expectedSum / dated) : 0, earned: dated ? Math.round(earnedSum / dated) : 0,
      atRisk: projects.filter((project) => project.scheduleLevel === "bad" || project.health === "attention").length }
  };
}

const healthLabels = { ontrack: "Al día", attention: "Requiere atención", done: "Completado", empty: "Sin actividades" };

// Vida del tablero: periodo entre su fecha de inicio y de fin.
function boardLife(board, today) {
  if (!board?.start || !board?.end || board.start > board.end) return null;
  const total = daysBetween(board.start, board.end) + 1;
  const elapsed = Math.min(total, Math.max(0, daysBetween(board.start, today) + 1));
  const remaining = Math.max(0, daysBetween(today, board.end));
  const state = today < board.start ? "before" : today > board.end ? "ended" : "active";
  return { start: board.start, end: board.end, total, elapsed: state === "before" ? 0 : elapsed, remaining, state,
    percent: Math.round((state === "before" ? 0 : elapsed) / total * 100) };
}

// Vida remanente del tablero respecto a la fecha final de una tarea (días entre su vencimiento y el fin del tablero).
function taskLife(board, task, today) {
  const life = boardLife(board, today);
  if (!life || !task?.due) return life ? { life, margin: null, daysToDue: null } : null;
  return { life, margin: daysBetween(task.due, life.end), daysToDue: daysBetween(today, task.due) };
}

// Configuración general de la aplicación.
const defaultSettings = {
  organization: "",
  appIcon: "activity",
  iconBg: "#181b2c",
  sidebarColor: "#e8f5ee",
  railColor: "#0e3b2e",
  topColor: "#181b2c",
  font: "Consolas",
  textSize: "compact",
  calendar: { country: "CO", weekStart: 1, weekend: [6, 0], holidays: [] },
  alerts: { soonDays: 2, highlightBlocked: true },
  backups: { reminderDays: 7, lastExport: "" }
};

function prepareSettings(data) {
  const before = JSON.stringify(data.settings ?? null);
  const current = data.settings ?? {};
  const activeBoard = data.boards?.find((board) => board.id === data.activeId) ?? data.boards?.[0];
  const settings = {
    ...structuredClone(defaultSettings),
    ...current,
    calendar: { ...structuredClone(defaultSettings.calendar), ...(current.calendar ?? {}) },
    alerts: { ...defaultSettings.alerts, ...(current.alerts ?? {}) },
    backups: { ...defaultSettings.backups, ...(current.backups ?? {}) }
  };
  if (!data.settings) {
    // Primera vez: se conservan el icono y el tipo de letra que ya se usaban.
    if (data.appIcon) settings.appIcon = data.appIcon;
    if (activeBoard?.font) settings.font = activeBoard.font;
    // El recordatorio de copia empieza a contar desde hoy.
    settings.backups.lastExport = localDate(new Date());
  }
  if (!Array.isArray(settings.calendar.holidays)) settings.calendar.holidays = [];
  if (!Array.isArray(settings.calendar.weekend)) settings.calendar.weekend = [6, 0];
  data.settings = settings;
  return JSON.stringify(settings) !== before;
}

const calendarCountries = { CO: "Colombia", MX: "México", ES: "España (festivos nacionales)", CUSTOM: "Personalizado (sin festivos precargados)" };

function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const isoDay = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const weekday = (date) => new Date(date + "T00:00:00Z").getUTCDay();
const nextMonday = (date) => shiftDate(date, (8 - weekday(date)) % 7);
const nthMonday = (year, month, n) => {
  const first = isoDay(year, month, 1);
  return shiftDate(nextMonday(first), (n - 1) * 7);
};

// Festivos oficiales precargados por país. Se pueden editar después en la configuración.
function holidaysFor(country, year) {
  const easter = easterSunday(year);
  const list = [];
  const add = (date, name) => list.push({ date, name });
  if (country === "CO") {
    // Ley 51 de 1983 (traslado al lunes) y fechas fijas.
    add(isoDay(year, 1, 1), "Año Nuevo");
    add(nextMonday(isoDay(year, 1, 6)), "Día de los Reyes Magos");
    add(nextMonday(isoDay(year, 3, 19)), "Día de San José");
    add(shiftDate(easter, -3), "Jueves Santo");
    add(shiftDate(easter, -2), "Viernes Santo");
    add(isoDay(year, 5, 1), "Día del Trabajo");
    add(shiftDate(easter, 43), "Ascensión del Señor");
    add(shiftDate(easter, 64), "Corpus Christi");
    add(shiftDate(easter, 71), "Sagrado Corazón");
    add(nextMonday(isoDay(year, 6, 29)), "San Pedro y San Pablo");
    // Ley 2578 de 2026: Nuestra Señora del Rosario de Chiquinquirá (9 de julio, con traslado al lunes).
    if (year >= 2027) add(nextMonday(isoDay(year, 7, 9)), "Nuestra Señora del Rosario de Chiquinquirá");
    add(isoDay(year, 7, 20), "Día de la Independencia");
    add(isoDay(year, 8, 7), "Batalla de Boyacá");
    add(nextMonday(isoDay(year, 8, 15)), "La Asunción de la Virgen");
    add(nextMonday(isoDay(year, 10, 12)), "Día de la Diversidad Étnica y Cultural");
    add(nextMonday(isoDay(year, 11, 1)), "Todos los Santos");
    add(nextMonday(isoDay(year, 11, 11)), "Independencia de Cartagena");
    add(isoDay(year, 12, 8), "Inmaculada Concepción");
    add(isoDay(year, 12, 25), "Navidad");
  } else if (country === "MX") {
    // Ley Federal del Trabajo, artículo 74.
    add(isoDay(year, 1, 1), "Año Nuevo");
    add(nthMonday(year, 2, 1), "Día de la Constitución");
    add(nthMonday(year, 3, 3), "Natalicio de Benito Juárez");
    add(isoDay(year, 5, 1), "Día del Trabajo");
    add(isoDay(year, 9, 16), "Día de la Independencia");
    if ((year - 2024) % 6 === 0) add(isoDay(year, 10, 1), "Transmisión del Poder Ejecutivo Federal");
    add(nthMonday(year, 11, 3), "Día de la Revolución");
    add(isoDay(year, 12, 25), "Navidad");
  } else if (country === "ES") {
    add(isoDay(year, 1, 1), "Año Nuevo");
    add(isoDay(year, 1, 6), "Epifanía del Señor");
    add(shiftDate(easter, -2), "Viernes Santo");
    add(isoDay(year, 5, 1), "Fiesta del Trabajo");
    add(isoDay(year, 8, 15), "Asunción de la Virgen");
    add(isoDay(year, 10, 12), "Fiesta Nacional de España");
    add(isoDay(year, 11, 1), "Todos los Santos");
    add(isoDay(year, 12, 6), "Día de la Constitución");
    add(isoDay(year, 12, 8), "Inmaculada Concepción");
    add(isoDay(year, 12, 25), "Natividad del Señor");
  }
  return list.sort((left, right) => left.date.localeCompare(right.date));
}

function mergeHolidays(current, added) {
  const byDate = new Map((current ?? []).map((item) => [item.date, item]));
  for (const item of added) if (!byDate.has(item.date)) byDate.set(item.date, item);
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function isWorkingDay(date, calendar) {
  if ((calendar?.weekend ?? [6, 0]).includes(weekday(date))) return false;
  return !(calendar?.holidays ?? []).some((item) => item.date === date);
}

// Días hábiles desde el día siguiente a "from" hasta "to" (inclusive).
function workingDaysBetween(from, to, calendar) {
  if (!from || !to || to <= from) return 0;
  let count = 0;
  for (let date = shiftDate(from, 1); date <= to; date = shiftDate(date, 1)) if (isWorkingDay(date, calendar)) count++;
  return count;
}

// Mueve una tarea principal (con sus subtareas) a otro tablero.
// Quita las dependencias que cruzarían tableros y usa el sprint activo del destino.
function moveTaskToBoard(data, fromId, taskId, toId, stageId) {
  const source = data.boards.find((board) => board.id === fromId);
  const target = data.boards.find((board) => board.id === toId);
  if (!source || !target || source === target) throw new Error("Elige otro tablero");
  const task = source.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("La tarea ya no existe");
  if (task.parentId) throw new Error("Las subtareas se mueven junto con su tarea principal");
  const targetStages = boardStages(target);
  if (!targetStages.some((stage) => stage.id === stageId)) throw new Error("El estado ya no existe");
  const sourceStages = boardStages(source);
  const moved = [task, ...subtasksOf(source, taskId)];
  const ids = new Set(moved.map((item) => item.id));
  source.tasks = source.tasks.filter((item) => !ids.has(item.id));
  for (const item of source.tasks) {
    if (item.dependsOn?.some((id) => ids.has(id))) item.dependsOn = item.dependsOn.filter((id) => !ids.has(id));
  }
  const sprint = defaultSprintFor(target);
  for (const item of moved) {
    const before = sourceStages.find((stage) => stage.id === item.stage);
    const destination = item === task ? stageId
      : targetStages.find((stage) => normalize(stage.name) === normalize(before?.name ?? ""))?.id ?? targetStages[0].id;
    const length = item.history?.length ?? 0;
    recordStage(item, destination, targetStages, item.history ?? []);
    const entry = item.history.length > length ? item.history.at(-1) : null;
    if (entry) {
      entry.board = target.name;
      if (before?.complete) delete entry.finished;
    }
    item.sprintId = sprint;
    item.dependsOn = (item.dependsOn ?? []).filter((id) => ids.has(id));
    target.tasks.push(item);
  }
  return moved.length;
}

// Puntos de historia: serie de Fibonacci hasta 21 (la siguiente, 34, supera 30).
const storyPoints = [0, 1, 2, 3, 5, 8, 13, 21];

// Tipo de tarea: «epic» activa las subtareas y «delivery» la lista de chequeo.
// Las tareas guardadas antes de esta opción toman el tipo según lo que ya tienen.
function taskKind(board, task) {
  if (!task) return "";
  if (task.kind === "epic" || task.kind === "delivery" || task.kind === "") return task.kind;
  if (!task.parentId && board?.tasks?.some((item) => item.parentId === task.id)) return "epic";
  if (task.checklist?.length) return "delivery";
  return "";
}

const kindLabels = { epic: "Épica", delivery: "Entrega" };

// Nombre para agrupar por épica: la épica misma, la épica de una subtarea o el texto antiguo.
function epicName(board, task) {
  const parent = task.parentId && board?.tasks?.find((item) => item.id === task.parentId);
  if (parent) return parent.title;
  if (taskKind(board, task) === "epic") return task.title;
  return task.epic || "";
}

// Lectura del sprint para Burndown y Burnup: ritmo, proyección y estado.
function sprintInsights(board, sprint, calendar, now = Date.now()) {
  const timeline = sprintTimeline(board, sprint, now);
  const { days, initialRemaining } = timeline;
  const working = days.map((day) => Boolean(day.date) && isWorkingDay(day.date, calendar));
  const totalWorking = working.filter(Boolean).length;
  const workedBy = [];
  let count = 0;
  for (const [index, isWorking] of working.entries()) {
    if (isWorking) count++;
    workedBy[index] = count;
  }
  // Guía ideal: baja solo en días hábiles (fines de semana y festivos quedan planos).
  const ideal = days.map((_, index) => totalWorking
    ? initialRemaining * (1 - workedBy[index] / totalWorking)
    : initialRemaining * (1 - index / Math.max(1, days.length - 1)));
  let todayIndex = -1;
  for (const [index, day] of days.entries()) if (day.scope !== null) todayIndex = index;
  const current = todayIndex >= 0 ? days[todayIndex] : { scope: 0, done: 0 };
  // Alcance al iniciar: lo comprometido antes del primer día o, si se cargó ese día, al cerrarlo.
  const opening = days[0].scope || days[1]?.scope || 0;
  const scope = current.scope ?? 0;
  const done = current.done ?? 0;
  const remaining = Math.max(0, scope - done);
  const startDone = days[0].scope === null ? 0 : days[0].done;
  const elapsedWorking = todayIndex > 0 ? workedBy[todayIndex] : 0;
  const leftWorking = totalWorking - elapsedWorking;
  const velocity = elapsedWorking ? (done - startDone) / elapsedWorking : 0;
  const required = leftWorking ? remaining / leftWorking : remaining ? Infinity : 0;
  // Proyección al ritmo actual, desde hoy.
  const projection = days.map(() => null);
  let projectedEnd = "";
  if (todayIndex >= 0) {
    projection[todayIndex] = remaining;
    let left = remaining;
    for (let index = todayIndex + 1; index < days.length; index++) {
      if (working[index]) left = Math.max(0, left - velocity);
      projection[index] = left;
      if (!projectedEnd && left <= 0 && remaining > 0) projectedEnd = days[index].date;
    }
    if (!projectedEnd && remaining > 0 && velocity > 0) {
      let date = sprint.end;
      for (let guard = 0; left > 0 && guard < 730; guard++) {
        date = shiftDate(date, 1);
        if (isWorkingDay(date, calendar)) left -= velocity;
      }
      projectedEnd = left <= 0 ? date : "";
    }
  }
  let status;
  if (todayIndex < 0) status = "pending";
  else if (scope > 0 && remaining === 0) status = "done";
  else if (todayIndex === days.length - 1 && now >= Date.parse(sprint.end + "T23:59:59")) status = remaining ? "late" : "done";
  else if (velocity <= 0) status = elapsedWorking ? "stalled" : "starting";
  else if (projectedEnd && projectedEnd <= sprint.end) status = "ontrack";
  else status = "risk";
  const idealToday = todayIndex >= 0 ? ideal[todayIndex] : initialRemaining;
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const tasks = board.tasks.filter((task) => task.sprintId === sprint.id).map((task) => ({
    id: task.id, title: task.title, points: Number(task.points) || 0, estimated: task.points !== "" && task.points != null,
    stage: stages.get(task.stage)?.name ?? "Sin estado", done: Boolean(stages.get(task.stage)?.complete)
  }));
  return {
    ...timeline, working, ideal, projection, todayIndex, scope, done, remaining, opening,
    scopeChange: scope - opening, percent: scope ? Math.round(done / scope * 100) : 0,
    totalWorking, elapsedWorking, leftWorking, velocity, required, projectedEnd, status,
    gap: remaining - idealToday, tasks, unestimated: tasks.filter((task) => !task.estimated).length
  };
}

// Flujo acumulado: tareas por estado cada día, trabajo en curso, rendimiento y acumulación.
function cfdInsights(board, sprint, calendar, now = Date.now()) {
  const timeline = sprintTimeline(board, sprint, now);
  const stages = boardStages(board);
  const doneIds = new Set(stages.filter((stage) => stage.complete).map((stage) => stage.id));
  const order = [...timeline.states.keys()];
  const firstOpen = stages.find((stage) => !stage.complete)?.id;
  const { days } = timeline;
  const working = days.map((day) => Boolean(day.date) && isWorkingDay(day.date, calendar));
  let todayIndex = -1;
  for (const [index, day] of days.entries()) if (day.scope !== null) todayIndex = index;
  const at = (index) => days[index]?.counts ?? new Map();
  const sum = (index, test) => [...at(index)].reduce((total, [id, count]) => total + (test(id) ? count : 0), 0);
  const current = todayIndex >= 0 ? todayIndex : 0;
  const done = sum(current, (id) => doneIds.has(id));
  const wip = sum(current, (id) => !doneIds.has(id) && id !== firstOpen);
  const waiting = sum(current, (id) => id === firstOpen);
  const total = done + wip + waiting;
  const startIndex = days[0].scope ? 0 : 1;
  const doneAtStart = sum(startIndex, (id) => doneIds.has(id));
  const elapsed = working.slice(startIndex + 1, current + 1).filter(Boolean).length;
  const throughput = elapsed ? (done - doneAtStart) / elapsed : 0;
  // Ley de Little: tiempo promedio en proceso ≈ trabajo en curso ÷ rendimiento.
  const leadTime = throughput > 0 ? (wip + waiting) / throughput : null;
  // Acumulación: el estado abierto que más creció en los últimos 3 días hábiles.
  let from = current;
  for (let seen = 0; from > startIndex && seen < 3; from--) if (working[from]) seen++;
  let growth = null;
  for (const id of order) {
    if (doneIds.has(id)) continue;
    const change = (at(current).get(id) ?? 0) - (at(from).get(id) ?? 0);
    if (change > 0 && (!growth || change > growth.change)) growth = { id, name: timeline.states.get(id), change };
  }
  return { ...timeline, order, doneIds, working, todayIndex, done, wip, waiting, total, throughput, leadTime, growth,
    percent: total ? Math.round(done / total * 100) : 0 };
}

// Hoja de ruta: sprints en el tiempo con su avance, épicas y entregas.
function roadmapData(board, today) {
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const isDone = (task) => Boolean(stages.get(task.stage)?.complete);
  const progressOf = (task) => {
    const kind = taskKind(board, task);
    if (kind === "epic") {
      const sub = subtaskProgress(board, task.id);
      if (sub.total) return { done: sub.done, total: sub.total, unit: "subtareas" };
    }
    if (kind === "delivery") {
      const list = checklistProgress(task);
      if (list.total) return { done: list.done, total: list.total, unit: "ítems" };
    }
    return { done: isDone(task) ? 1 : 0, total: 1, unit: "tarea" };
  };
  const sprints = [...(board.sprints ?? [])].sort((a, b) => a.start.localeCompare(b.start)).map((sprint) => {
    const tasks = board.tasks.filter((task) => task.sprintId === sprint.id && !task.parentId);
    const all = board.tasks.filter((task) => task.sprintId === sprint.id);
    const points = all.reduce((total, task) => total + (Number(task.points) || 0), 0);
    const pointsDone = all.filter(isDone).reduce((total, task) => total + (Number(task.points) || 0), 0);
    const done = all.filter(isDone).length;
    const items = tasks.filter((task) => taskKind(board, task)).map((task) => {
      const progress = progressOf(task);
      return { id: task.id, title: task.title, kind: taskKind(board, task), done: isDone(task), ...progress,
        percent: progress.total ? Math.round(progress.done / progress.total * 100) : 0, due: task.due || "" };
    });
    const percent = points ? Math.round(pointsDone / points * 100) : all.length ? Math.round(done / all.length * 100) : 0;
    const state = sprint.end < today ? (done === all.length ? "closed" : "overdue") : sprint.start > today ? "next" : "current";
    return { ...sprint, tasks: all.length, done, points, pointsDone, percent, items, others: tasks.length - items.length, state };
  });
  const unplanned = board.tasks.filter((task) => !task.parentId && !task.sprintId && !isDone(task)).length;
  const items = sprints.flatMap((sprint) => sprint.items);
  return {
    sprints, unplanned,
    epics: items.filter((item) => item.kind === "epic"), deliveries: items.filter((item) => item.kind === "delivery"),
    current: sprints.find((sprint) => sprint.state === "current") ?? null,
    next: sprints.find((sprint) => sprint.state === "next") ?? null,
    overdue: sprints.filter((sprint) => sprint.state === "overdue")
  };
}

// ---- Informes: indicadores de cumplimiento ----
function taskFinishedAt(task) {
  const entry = [...(task.history ?? [])].reverse().find((item) => item.finished);
  return entry ? localDate(new Date(entry.at)) : "";
}

// Cumplimiento de plazos: de las tareas terminadas con vencimiento, cuántas se cerraron a tiempo.
function deadlineCompliance(board, tasks) {
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  let measured = 0;
  let onTime = 0;
  for (const task of tasks) {
    if (!stages.get(task.stage)?.complete || !task.due) continue;
    const finished = taskFinishedAt(task);
    if (!finished) continue;
    measured++;
    if (finished <= task.due) onTime++;
  }
  return { measured, onTime, percent: measured ? Math.round(onTime / measured * 100) : null };
}

// Índice de cronograma: avance real ÷ avance esperado según la vida del proyecto (1 = en cronograma).
function scheduleIndex(percent, life) {
  if (!life || life.state === "before" || !life.percent) return null;
  return Math.round(percent / life.percent * 100) / 100;
}

function scheduleLevel(index) {
  if (index === null) return "none";
  return index >= 0.95 ? "ok" : index >= 0.8 ? "warn" : "bad";
}

function strategicReport(boards, today, calendar, now = Date.now()) {
  const sprints = [];
  const items = [];
  for (const board of boards) {
    for (const sprint of board.sprints ?? []) {
      if (sprint.start > today) continue;
      const info = sprintInsights(board, sprint, calendar, now);
      const closed = sprint.end < today;
      const planned = workTasks(board).filter((task) => task.sprintId === sprint.id);
      if (!planned.length) continue;
      const doneTasks = planned.filter((task) => {
        if (!boardStages(board).find((stage) => stage.id === task.stage)?.complete) return false;
        const finished = taskFinishedAt(task);
        return !closed || !finished || finished <= sprint.end;
      });
      // Los sprints son comunes: se suman las tareas de todos los tableros del informe.
      const entry = sprints.find((item) => item.id === sprint.id);
      if (entry) {
        entry.committed += planned.length;
        entry.done += doneTasks.length;
        entry.points += info.done;
        entry.boards.push(board.name);
      } else {
        sprints.push({ id: sprint.id, boards: [board.name], name: sprint.name, start: sprint.start, end: sprint.end, closed,
          committed: planned.length, done: doneTasks.length, points: info.done });
      }
    }
    const sprintName = new Map((board.sprints ?? []).map((sprint) => [sprint.id, sprint.name]));
    for (const task of board.tasks.filter((item) => !item.parentId && taskKind(board, item))) {
      const kind = taskKind(board, task);
      const progress = kind === "epic" ? subtaskProgress(board, task.id) : checklistProgress(task);
      const done = Boolean(boardStages(board).find((stage) => stage.id === task.stage)?.complete);
      const total = progress.total || 1;
      const count = progress.total ? progress.done : done ? 1 : 0;
      items.push({ board: board.name, title: task.title, kind, sprint: sprintName.get(task.sprintId) ?? "", due: task.due || "",
        percent: Math.round(count / total * 100), done, late: !done && task.due && task.due < today, detail: progress.total ? `${progress.done}/${progress.total}` : "" });
    }
  }
  for (const sprint of sprints) {
    sprint.percent = Math.round(sprint.done / sprint.committed * 100);
    sprint.board = sprint.boards.length > 1 ? `${sprint.boards.length} tableros` : sprint.boards[0];
  }
  sprints.sort((a, b) => a.start.localeCompare(b.start));
  const closed = sprints.filter((sprint) => sprint.closed && sprint.committed);
  const reliability = closed.length ? Math.round(closed.reduce((sum, sprint) => sum + Math.min(100, sprint.percent), 0) / closed.length) : null;
  const velocity = closed.length ? closed.reduce((sum, sprint) => sum + sprint.done, 0) / closed.length : null;
  const pointsVelocity = closed.length ? closed.reduce((sum, sprint) => sum + sprint.points, 0) / closed.length : null;
  // Rendimiento semanal: tareas terminadas en cada una de las últimas 8 semanas.
  const weeks = [];
  for (let index = 7; index >= 0; index--) {
    const end = shiftDate(today, -7 * index);
    weeks.push({ start: shiftDate(end, -6), end, done: 0 });
  }
  for (const board of boards) {
    for (const task of workTasks(board)) {
      const finished = taskFinishedAt(task);
      const week = finished && weeks.find((item) => finished >= item.start && finished <= item.end);
      if (week && boardStages(board).find((stage) => stage.id === task.stage)?.complete) week.done++;
    }
  }
  const recent = weeks.slice(4).reduce((sum, week) => sum + week.done, 0);
  const before = weeks.slice(0, 4).reduce((sum, week) => sum + week.done, 0);
  const epics = items.filter((item) => item.kind === "epic");
  const deliveries = items.filter((item) => item.kind === "delivery");
  return { sprints: sprints.slice(-8), reliability, velocity, pointsVelocity, weeks, recent, before, items, epics, deliveries,
    epicsDone: epics.filter((item) => item.percent === 100).length, deliveriesDone: deliveries.filter((item) => item.percent === 100).length };
}

function operationalReport(boards, today) {
  const limit = shiftDate(today, 7);
  const owners = new Map();
  const pending = [];
  let finishedWeek = 0;
  let measured = 0;
  let onTime = 0;
  const weekAgo = shiftDate(today, -6);
  for (const board of boards) {
    const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
    for (const task of workTasks(board)) {
      const done = Boolean(stages.get(task.stage)?.complete);
      const names = taskOwners(task).length ? taskOwners(task) : ["Sin responsable"];
      const finished = done ? taskFinishedAt(task) : "";
      if (finished && finished >= weekAgo) finishedWeek++;
      let state = "done";
      if (!done) state = task.blocked ? "blocked" : task.due && task.due < today ? "late" : task.due && task.due <= limit ? "soon" : "ontime";
      const timely = done && task.due && finished ? finished <= task.due : null;
      if (timely !== null) {
        measured++;
        if (timely) onTime++;
      }
      for (const name of names) {
        const key = normalize(name);
        const owner = owners.get(key) ?? { name, ontime: 0, soon: 0, late: 0, blocked: 0, done: 0, measured: 0, onTime: 0 };
        owner[state]++;
        if (timely !== null) {
          owner.measured++;
          if (timely) owner.onTime++;
        }
        owners.set(key, owner);
      }
      if (!done) pending.push({ board: board.name, parent: parentTask(board, task)?.title ?? "", title: task.title, owners: taskOwners(task).join(", "), stage: stages.get(task.stage)?.name ?? "Sin estado",
        due: task.due || "", state, blocked: task.blocked || "", delay: task.due && task.due < today ? daysBetween(task.due, today) : 0 });
    }
  }
  const order = { blocked: 0, late: 1, soon: 2, ontime: 3 };
  pending.sort((a, b) => order[a.state] - order[b.state] || (a.due || "9999").localeCompare(b.due || "9999"));
  const list = [...owners.values()].map((owner) => ({ ...owner, open: owner.ontime + owner.soon + owner.late + owner.blocked,
    compliance: owner.measured ? Math.round(owner.onTime / owner.measured * 100) : null }))
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const count = (state) => pending.filter((item) => item.state === state).length;
  return { owners: list, pending, late: count("late"), soon: count("soon"), blocked: count("blocked"), open: pending.length,
    finishedWeek, compliance: measured ? Math.round(onTime / measured * 100) : null, measured };
}

// Tareas de trabajo: las que no tienen subtareas (una épica se mide por sus subtareas).
function workTasks(board) {
  const parents = new Set(board.tasks.map((task) => task.parentId).filter(Boolean));
  return board.tasks.filter((task) => !parents.has(task.id));
}

// Avance que debería llevar una tarea hoy según su inicio y vencimiento (null si no tiene vencimiento).
function taskExpected(task, today) {
  if (!task.due) return null;
  if (task.due <= today) return 100;
  const start = task.startDate;
  if (!start || start > today || start >= task.due) return 0;
  return Math.round(daysBetween(start, today) / daysBetween(start, task.due) * 100);
}

// Avance real de una tarea: 100 si está terminada; si no, su lista de chequeo o la posición de su estado.
function taskEarned(board, task) {
  const stages = boardStages(board);
  const stage = stages.find((item) => item.id === task.stage);
  if (stage?.complete) return 100;
  const list = checklistProgress(task);
  if (list.total) return Math.round(list.done / list.total * 100);
  return taskProgress(stage, stages);
}

// Ejecución por tareas: avance real frente al esperado, sumado tarea por tarea (solo tareas con vencimiento).
function taskExecution(board, tasks, today) {
  let dated = 0;
  let expectedSum = 0;
  let earnedSum = 0;
  for (const task of tasks) {
    const expected = taskExpected(task, today);
    if (expected === null) continue;
    dated++;
    expectedSum += expected;
    earnedSum += taskEarned(board, task);
  }
  const index = expectedSum ? Math.round(earnedSum / expectedSum * 100) / 100 : null;
  return { dated, undated: tasks.length - dated, expectedSum, earnedSum, index,
    expected: dated ? Math.round(expectedSum / dated) : 0, earned: dated ? Math.round(earnedSum / dated) : 0 };
}

// Cambia la posición de un tablero en la lista (delta -1 sube, +1 baja). Devuelve true si se movió.
function moveBoard(data, boardId, delta) {
  const from = data.boards.findIndex((board) => board.id === boardId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= data.boards.length) return false;
  const [board] = data.boards.splice(from, 1);
  data.boards.splice(to, 0, board);
  return true;
}

// ---- Administración de sprints (Configuración general) ----
function activeSprint(board) {
  const sprints = board.sprints ?? [];
  return sprints.find((sprint) => sprint.id === board.activeSprintId) ?? null;
}

// Tareas no terminadas de un sprint (incluye subtareas).
function unfinishedInSprint(board, sprintId) {
  if (!sprintId) return [];
  const stages = boardStages(board);
  return board.tasks.filter((task) => task.sprintId === sprintId && !stages.find((stage) => stage.id === task.stage)?.complete);
}

// Semana del calendario que contiene una fecha: inicio y fin según el día de inicio de semana
// (1 = lunes, 0 = domingo) y número de semana ISO 8601 (tomado del lunes de esa semana).
function isoWeek(date) {
  const day = new Date(date + "T00:00:00Z");
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const year = day.getUTCFullYear();
  const week = Math.ceil(((day - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return { week, year };
}

function weekFor(date, weekStart = 1) {
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  const start = shiftDate(date, -((weekday - weekStart + 7) % 7));
  const end = shiftDate(start, 6);
  const { week, year } = isoWeek(weekStart === 0 ? shiftDate(start, 1) : start);
  return { name: `Semana ${week} · ${year}`, start, end };
}

const weekStartOf = (data) => Number(data?.settings?.calendar?.weekStart ?? 1) === 0 ? 0 : 1;

// Sprint vigente: el que contiene la fecha de hoy (si se cruzan, el que empezó más tarde).
function currentSprint(sprints, today) {
  return (sprints ?? []).filter((sprint) => sprint.start <= today && sprint.end >= today)
    .sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
}

// Meta por defecto de un sprint nuevo: 75 % (redondeado hacia arriba) de las tareas no terminadas que llegarían a él:
// las del sprint que termina justo antes (o del vigente); si no hay ninguno, las que están «Sin sprint».
function draftPending(data, start, today = localDate(new Date())) {
  const sprints = data.sprints ?? [];
  const previous = sprints.find((sprint) => sprint.end === shiftDate(start, -1)) ?? currentSprint(sprints, today);
  let pending = 0;
  for (const board of data.boards ?? []) {
    const stages = boardStages(board);
    pending += board.tasks.filter((task) => (task.sprintId || "") === (previous?.id ?? "") && !stages.find((stage) => stage.id === task.stage)?.complete).length;
  }
  return { previous, pending };
}

function draftGoal(data, start, today = localDate(new Date())) {
  const { pending } = draftPending(data, start, today);
  return pending ? String(Math.ceil(pending * 0.75)) : "";
}

// Propuesta de nuevo sprint: la primera semana, desde la actual, que aún no tiene sprint.
function sprintDraft(data, today = localDate(new Date())) {
  const weekStart = weekStartOf(data);
  let day = today;
  for (let index = 0; index < 260; index++) {
    const week = weekFor(day, weekStart);
    if (!(data.sprints ?? []).some((sprint) => sprint.start <= week.end && sprint.end >= week.start)) return { ...week, goal: draftGoal(data, week.start, today) };
    day = shiftDate(week.end, 1);
  }
  return { ...weekFor(today, weekStart), goal: "" };
}

// Crea el sprint semanal para todos los tableros. Las tareas no terminadas pasan solas cuando empieza (ver shareSprints).
function createSprint(data, fields, today = localDate(new Date())) {
  const sprint = { id: crypto.randomUUID(), name: fields.name.trim(), start: fields.start, end: fields.end, goal: fields.goal ?? "" };
  data.sprints = [...(data.sprints ?? []), sprint];
  shareSprints(data, today);
  return { sprint };
}

function sprintProblem(board, fields, editingId = "") {
  if (!fields.name?.trim()) return "Escribe un nombre para el sprint.";
  if (!fields.start || !fields.end) return "Indica las fechas de inicio y fin.";
  if (fields.start > fields.end) return "La fecha final debe ser igual o posterior a la inicial.";
  const others = (board.sprints ?? []).filter((sprint) => sprint.id !== editingId);
  const overlap = others.find((sprint) => sprint.start <= fields.end && sprint.end >= fields.start);
  if (overlap) return `Esa semana ya tiene el sprint «${overlap.name}».`;
  if (nameTaken(others.map((sprint) => sprint.name), fields.name)) return "Ya hay un sprint con ese nombre.";
  return "";
}

// Sprints comunes a todos los tableros: la lista maestra vive en data.sprints y data.activeSprintId,
// y se copia a cada tablero (board.sprints / board.activeSprintId) para las vistas que leen el tablero.
function shareSprints(data, today = localDate(new Date())) {
  let changed = false;
  data.migrations ??= {};
  if (!data.migrations.globalSprints) {
    // Unifica los sprints que existían por tablero: los de igual nombre pasan a ser uno solo.
    const groups = new Map();
    for (const board of data.boards) {
      for (const sprint of board.sprints ?? []) {
        const key = normalize(sprint.name.trim());
        const uses = board.tasks.filter((task) => task.sprintId === sprint.id).length;
        const item = { sprint, board, uses };
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
    }
    const idMap = new Map();
    const master = [];
    for (const items of groups.values()) {
      const chosen = items.find((item) => item.board.id === data.activeId) ?? items.reduce((best, item) => item.uses > best.uses ? item : best);
      const sprint = { ...chosen.sprint };
      master.push(sprint);
      for (const item of items) idMap.set(`${item.board.id}:${item.sprint.id}`, sprint.id);
    }
    for (const board of data.boards) {
      const remap = (id) => id ? idMap.get(`${board.id}:${id}`) ?? id : id;
      for (const task of board.tasks) task.sprintId = remap(task.sprintId) || "";
      for (const events of Object.values(board.sprintWork ?? {})) for (const event of events) if (event.sprint) event.sprint = remap(event.sprint);
    }
    const activeBoard = data.boards.find((board) => board.id === data.activeId) ?? data.boards[0];
    data.sprints = master.sort((a, b) => a.start.localeCompare(b.start));
    data.activeSprintId = activeBoard ? idMap.get(`${activeBoard.id}:${activeBoard.activeSprintId}`) ?? "" : "";
    data.migrations.globalSprints = true;
    changed = true;
  }
  if (!data.migrations.weeklySprints && Array.isArray(data.sprints) && data.sprints.length) {
    // Sprints semanales: cada sprint existente pasa a la semana del calendario de su inicio
    // (el que incluye hoy, a la semana actual); los que caen en la misma semana se unen.
    const weekStart = weekStartOf(data);
    const kept = new Map();
    const idMap = new Map();
    for (const sprint of [...data.sprints].sort((x, y) => x.start.localeCompare(y.start))) {
      const week = weekFor(sprint.start <= today && sprint.end >= today ? today : sprint.start, weekStart);
      const twin = kept.get(week.start);
      if (twin) {
        idMap.set(sprint.id, twin.id);
        continue;
      }
      Object.assign(sprint, week);
      kept.set(week.start, sprint);
    }
    if (idMap.size) {
      data.sprints = data.sprints.filter((sprint) => !idMap.has(sprint.id));
      for (const board of data.boards) {
        for (const task of board.tasks) if (idMap.has(task.sprintId)) task.sprintId = idMap.get(task.sprintId);
        for (const events of Object.values(board.sprintWork ?? {})) for (const event of events) if (idMap.has(event.sprint)) event.sprint = idMap.get(event.sprint);
      }
    }
    data.migrations.weeklySprints = true;
    changed = true;
  }
  if (!Array.isArray(data.sprints) || !data.sprints.length) {
    data.migrations.weeklySprints = true;
    data.sprints = [{ id: crypto.randomUUID(), ...weekFor(today, weekStartOf(data)), goal: "" }];
    changed = true;
  }
  // Solo es vigente el sprint cuyas fechas incluyen hoy; si ninguno, no hay sprint activo.
  const current = currentSprint(data.sprints, today);
  if ((data.activeSprintId ?? "") !== (current?.id ?? "")) {
    data.activeSprintId = current?.id ?? "";
    changed = true;
  }
  // Tareas no terminadas de sprints ya cerrados: pasan al sprint vigente o quedan «Sin sprint».
  // Si entre el fin de su sprint y el vigente hubo días sin sprint, ya habían quedado «Sin sprint».
  const ended = new Map(data.sprints.filter((sprint) => sprint.end < today).map((sprint) => [sprint.id, sprint]));
  for (const board of data.boards) {
    const stages = boardStages(board);
    for (const task of board.tasks) {
      const sprint = ended.get(task.sprintId);
      if (!sprint || stages.find((stage) => stage.id === task.stage)?.complete) continue;
      task.sprintId = current && current.start <= shiftDate(sprint.end, 1) ? current.id : "";
      changed = true;
    }
  }
  const order = data.sprints.map((sprint) => sprint.id).join();
  data.sprints.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  if (data.sprints.map((sprint) => sprint.id).join() !== order) changed = true;
  const ids = new Set(data.sprints.map((sprint) => sprint.id));
  const text = JSON.stringify(data.sprints);
  for (const board of data.boards) {
    for (const task of board.tasks) {
      if (task.sprintId && !ids.has(task.sprintId)) {
        task.sprintId = "";
        changed = true;
      }
    }
    if (JSON.stringify(board.sprints ?? []) !== text || board.activeSprintId !== data.activeSprintId) changed = true;
    board.sprints = data.sprints.map((sprint) => ({ ...sprint }));
    board.activeSprintId = data.activeSprintId;
  }
  return changed;
}

// ---- Alertas de vencimiento para «Estadísticas de los tableros» ----
// Segmentos sin solaparse: vencidas (rojo oscuro, lo más crítico), hoy (rojo),
// mañana (rojo anaranjado), en 2 a 3 días (naranja) y en 4 a 7 días (amarillo).
const dueAlertLevels = [
  { id: "late", label: "Vencidas", hint: "Pendientes con la fecha ya pasada", max: -1 },
  { id: "today", label: "Hoy", hint: "Vencen hoy", max: 0 },
  { id: "tomorrow", label: "Mañana", hint: "Vencen mañana", max: 1 },
  { id: "three", label: "2 a 3 días", hint: "Vencen en 2 a 3 días", max: 3 },
  { id: "seven", label: "Próximos 7 días", hint: "Vencen en 4 a 7 días", max: 7 },
];

function dueAlertLevel(days) {
  return dueAlertLevels.find((level) => days <= level.max)?.id ?? "";
}

// Tareas pendientes de todos los tableros vencidas o que vencen en los próximos 7 días, de la más atrasada a la más lejana.
function dueAlerts(boards, today) {
  const alerts = [];
  for (const board of boards) {
    const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
    for (const task of board.tasks) {
      const stage = stages.get(task.stage);
      if (!task.due || stage?.complete) continue;
      const days = daysBetween(today, task.due);
      const level = dueAlertLevel(days);
      if (level) alerts.push({ board, task, stage, days, level });
    }
  }
  return alerts.sort((a, b) => a.days - b.days || a.board.name.localeCompare(b.board.name, "es") || a.task.title.localeCompare(b.task.title, "es"));
}

// ---- Reuniones de una tarea (Relaciones › Reuniones) ----
// task.meeting = { date, topic, participants: [nombres], commitments: [{ id, text, due, owner, done }] } o null.
// owner: participante responsable del compromiso.
function cleanMeeting(meeting) {
  if (!meeting || typeof meeting !== "object") return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(meeting.date ?? "") ? meeting.date : "";
  const participants = (Array.isArray(meeting.participants) ? meeting.participants : String(meeting.participants ?? "").split(/[,;\n]/))
    .map((name) => String(name).trim().slice(0, 80)).filter(Boolean);
  const commitments = (Array.isArray(meeting.commitments) ? meeting.commitments : [])
    .map((item) => ({ id: String(item.id || crypto.randomUUID()), text: String(item.text ?? "").trim().slice(0, 200),
      due: /^\d{4}-\d{2}-\d{2}$/.test(item.due ?? "") ? item.due : "", owner: String(item.owner ?? "").trim().slice(0, 80), done: Boolean(item.done) }))
    .filter((item) => item.text);
  return { date, topic: String(meeting.topic ?? "").trim().slice(0, 160), participants: [...new Set(participants)], commitments };
}

function commitmentProgress(task) {
  const items = task?.meeting?.commitments ?? [];
  return { done: items.filter((item) => item.done).length, total: items.length };
}

// Compromisos de reuniones de todos los tableros, para «Estadísticas de los tableros».
// level: nivel de dueAlertLevels si está pendiente y vence en 7 días o antes; "later" pendiente más adelante o sin fecha; "done" cumplido.
function meetingCommitments(boards, today) {
  const result = [];
  for (const board of boards) {
    for (const task of board.tasks) {
      for (const commitment of task.meeting?.commitments ?? []) {
        const days = commitment.due ? daysBetween(today, commitment.due) : null;
        const level = commitment.done ? "done" : days === null ? "later" : dueAlertLevel(days) || "later";
        result.push({ board, task, meeting: task.meeting, commitment, days, level });
      }
    }
  }
  const rank = (item) => item.level === "done" ? 2 : item.days === null ? 1 : 0;
  return result.sort((a, b) => rank(a) - rank(b) || (a.days ?? 0) - (b.days ?? 0)
    || a.board.name.localeCompare(b.board.name, "es") || a.commitment.text.localeCompare(b.commitment.text, "es"));
}

// ---- Dashboard con varios tableros ----
// Une los tableros elegidos en un tablero virtual (solo lectura) para el Dashboard.
// Los estados con el mismo nombre se agrupan; cada tarea recuerda su tablero (boardId, boardName).
function combineBoards(boards, name = "") {
  if (boards.length === 1) return boards[0];
  const stages = [];
  const byKey = new Map();
  const stageMap = new Map();
  for (const board of boards) {
    for (const stage of boardStages(board)) {
      const key = normalize(stage.name ?? "") + (stage.complete ? "|done" : "");
      let merged = byKey.get(key);
      if (!merged) {
        merged = { ...stage, id: "m" + stages.length };
        byKey.set(key, merged);
        stages.push(merged);
      }
      stageMap.set(board.id + "\u0000" + stage.id, merged.id);
    }
  }
  // Los terminados van al final, como en cada tablero.
  stages.sort((left, right) => Number(Boolean(left.complete)) - Number(Boolean(right.complete)));
  const mapStage = (board, id) => stageMap.get(board.id + "\u0000" + id) ?? id;
  const tasks = [];
  const sprintWork = {};
  const owners = new Map();
  const priorities = [];
  for (const board of boards) {
    for (const task of board.tasks) {
      tasks.push({ ...task, stage: mapStage(board, task.stage), boardId: board.id, boardName: board.name,
        history: (task.history ?? []).map((entry) => ({ ...entry, stage: mapStage(board, entry.stage) })) });
    }
    for (const [id, events] of Object.entries(board.sprintWork ?? {})) {
      sprintWork[id] = events.map((entry) => ({ ...entry, stage: mapStage(board, entry.stage) }));
    }
    for (const owner of board.owners ?? []) if (!owners.has(normalize(owner.name))) owners.set(normalize(owner.name), owner);
    for (const priority of boardPriorities(board)) if (!priorities.includes(priority)) priorities.push(priority);
  }
  const dates = (key) => boards.map((board) => board[key]).filter(Boolean).sort();
  const sprints = new Map();
  for (const board of boards) for (const sprint of board.sprints ?? []) if (!sprints.has(sprint.id)) sprints.set(sprint.id, sprint);
  return {
    id: "combined:" + boards.map((board) => board.id).join(","), combined: true,
    name: name || `${boards.length} tableros`, boardNames: boards.map((board) => board.name),
    stages, tasks, sprintWork, owners: [...owners.values()], priorities,
    sprints: [...sprints.values()], activeSprintId: boards[0]?.activeSprintId,
    start: dates("start")[0], end: dates("end").at(-1)
  };
}

// ---- src/storage.js ----
// Almacenamiento: IndexedDB con respaldo en localStorage.

const sizeFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function formatBytes(bytes) {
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

async function openStorage() {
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

// ---- src/charts.js ----
// Vistas del dashboard: burndown, burnup, CFD, roadmap y Gantt.


function renderSprintChart(board, sprint, view, calendar) {
  const panel = get("report-content");
  if (!sprint) {
    panel.append(element("p", "chart-note", "Crea o selecciona un sprint (arriba, en «Sprint») para ver el gráfico."));
    return;
  }
  if (view === "cfd") renderCfdReport(panel, board, sprint, calendar);
  else renderSprintReport(panel, board, sprint, view, calendar);
}

// ---- Burndown y Burnup: indicadores, estado, gráfico con ayuda y detalle ----
const svgNs = "http://www.w3.org/2000/svg";
const chartInk = { remaining: "#6346ca", done: "#00876c", scope: "#c2570c", guide: "#7b8190", grid: "#e3e6ee", off: "#f1f2f6", text: "#4b5262" };
const chartLongDay = new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "numeric", month: "short" });
const chartShortDay = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const pts = (value) => value == null ? "—" : durationNumber.format(value) + " pts";
const asDay = (value) => new Date(value + "T00:00:00");

function svg(tag, attributes = {}, text) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function niceStep(max) {
  const raw = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= raw) ?? raw;
}

const statusText = {
  done: ["ok", "✓", "Sprint completado"],
  ontrack: ["ok", "●", "Va a tiempo"],
  risk: ["warn", "▲", "En riesgo"],
  stalled: ["warn", "▲", "Sin avance"],
  starting: ["info", "○", "Recién iniciado"],
  pending: ["info", "○", "Aún no empieza"],
  late: ["bad", "✕", "Sprint vencido"]
};

function statusSentence(info, sprint) {
  const end = chartShortDay.format(asDay(sprint.end));
  const rate = durationNumber.format(info.velocity);
  if (info.status === "done") return "Todo el trabajo comprometido está terminado.";
  if (info.status === "ontrack") return `Al ritmo actual (${rate} pts por día hábil) el trabajo termina el ${chartShortDay.format(asDay(info.projectedEnd))}, antes del cierre del ${end}.`;
  if (info.status === "risk") {
    const need = Number.isFinite(info.required) ? `Para cerrar a tiempo se necesitan ${durationNumber.format(info.required)} pts por día hábil.` : "Ya no quedan días hábiles en el sprint.";
    return info.projectedEnd
      ? `Al ritmo actual (${rate} pts por día hábil) terminaría el ${chartShortDay.format(asDay(info.projectedEnd))}, después del cierre del ${end}. ${need}`
      : `Al ritmo actual no se alcanza a terminar. ${need}`;
  }
  if (info.status === "stalled") return `Aún no se completan puntos en este sprint. Quedan ${pts(info.remaining)} y ${info.leftWorking} días hábiles.`;
  if (info.status === "starting") return `El sprint está en su primer día hábil. Quedan ${pts(info.remaining)} por completar.`;
  if (info.status === "late") return `El sprint cerró el ${end} con ${pts(info.remaining)} pendientes. Muévelos al siguiente sprint o re-planifica.`;
  return `El sprint empieza el ${chartShortDay.format(asDay(sprint.start))}.`;
}

function kpiTile(label, value, help, tone = "") {
  const tile = element("div", "sprint-kpi" + (tone ? " " + tone : ""));
  tile.append(element("span", "sprint-kpi-label", label), element("strong", "sprint-kpi-value", value), element("small", "sprint-kpi-help", help));
  return tile;
}

function renderSprintReport(panel, board, sprint, view, calendar) {
  const info = sprintInsights(board, sprint, calendar);
  if (!info.observed) {
    panel.append(element("p", "chart-note", "El sprint aún no tiene trabajo registrado para este periodo. Asigna tareas al sprint desde sus tarjetas (Planificación › Sprint) y estímalas con puntos."));
    return;
  }
  const burndown = view === "burndown";
  // Si el trabajo se cargó el primer día, «Inicio» quedaría en cero: la línea real empieza ese día.
  const lateStart = !info.days[0].scope && info.opening > 0;
  const real = (fn) => info.days.map((day, index) => day.scope === null || (index === 0 && lateStart) ? null : fn(day));
  const intro = element("p", "chart-note", burndown
    ? "Burndown: cuánto trabajo (en puntos de historia) falta por terminar cada día del sprint, comparado con un ritmo ideal."
    : "Burnup: cuánto trabajo se ha completado cada día frente al alcance comprometido. Muestra si el alcance crece y cuándo se alcanzará.");

  const kpis = element("div", "sprint-kpis");
  const change = info.scopeChange;
  kpis.append(
    kpiTile("Completado", `${info.percent} %`, `${pts(info.done)} de ${pts(info.scope)}`, info.percent === 100 ? "ok" : ""),
    kpiTile("Restante", pts(info.remaining), "Puntos aún sin terminar"),
    kpiTile("Alcance", pts(info.scope), change ? `${change > 0 ? "+" : "−"}${durationNumber.format(Math.abs(change))} pts desde el inicio` : "Sin cambios desde el inicio", change > 0 ? "warn" : ""),
    kpiTile("Ritmo actual", durationNumber.format(info.velocity) + " pts/día", "Promedio por día hábil transcurrido"),
    kpiTile("Ritmo necesario", Number.isFinite(info.required) ? durationNumber.format(info.required) + " pts/día" : "—", "Para terminar al cierre del sprint", info.required > info.velocity * 1.15 && info.remaining ? "warn" : ""),
    kpiTile("Días hábiles", `${info.leftWorking} de ${info.totalWorking}`, "Restantes, sin fines de semana ni festivos"),
    kpiTile("Cierre proyectado", info.remaining === 0 ? "Terminado" : info.projectedEnd ? chartShortDay.format(asDay(info.projectedEnd)) : "Sin proyección", `Cierre del sprint: ${chartShortDay.format(asDay(sprint.end))}`, info.status === "risk" || info.status === "late" ? "warn" : "")
  );

  const [tone, icon, label] = statusText[info.status];
  const status = element("p", "sprint-status " + tone);
  status.setAttribute("role", "status");
  status.append(element("strong", "", `${icon} ${label}.`), " " + statusSentence(info, sprint));

  const series = burndown ? [
    { key: "ideal", name: "Ritmo ideal", color: chartInk.guide, dash: "7 6", values: info.ideal },
    { key: "remaining", name: "Restante", color: chartInk.remaining, values: real((day) => day.scope - day.done) },
    { key: "projection", name: "Proyección", color: chartInk.remaining, dash: "2 5", faint: true, values: info.remaining ? info.projection : info.days.map(() => null) }
  ] : [
    { key: "scope", name: "Alcance", color: chartInk.scope, values: real((day) => day.scope) },
    { key: "ideal", name: "Ritmo ideal", color: chartInk.guide, dash: "7 6", values: info.ideal.map((value) => info.initialRemaining - value + (info.days[0].scope === null ? 0 : info.days[0].done)) },
    { key: "done", name: "Completado", color: chartInk.done, area: true, values: real((day) => day.done) },
    { key: "projection", name: "Proyección", color: chartInk.done, dash: "2 5", faint: true, values: info.remaining ? info.projection.map((value) => value === null ? null : info.done + (info.remaining - value)) : info.days.map(() => null) }
  ];
  const figure = drawSprintSvg(info, series, burndown);

  const legend = element("ul", "chart-legend");
  for (const item of series) {
    if (!item.values.some((value) => value !== null)) continue;
    const entry = element("li", "", item.name);
    const swatch = element("span", "chart-line-swatch");
    swatch.style.borderTopColor = item.color;
    swatch.style.borderTopStyle = item.dash ? (item.dash.startsWith("2") ? "dotted" : "dashed") : "solid";
    entry.prepend(swatch);
    legend.append(entry);
  }
  const off = element("li", "", "Día no hábil");
  off.prepend(element("span", "chart-swatch chart-swatch-off"));
  legend.append(off);

  const help = element("details", "chart-help");
  help.append(element("summary", "", "ⓘ ¿Cómo leer este gráfico?"));
  const tips = element("ul");
  const lines = burndown ? [
    "La línea morada es el trabajo que falta. Debe bajar hasta cero el último día del sprint.",
    "La línea gris punteada es el ritmo ideal: baja solo en días hábiles (los fines de semana y festivos, sombreados, quedan planos).",
    "Si la línea morada está por encima de la gris, el equipo va atrasado; si está por debajo, va adelantado.",
    "Los puntos tenues desde «Hoy» proyectan el ritmo actual: donde tocan cero es el cierre probable.",
    "Si la línea sube, se agregó trabajo o se reestimó una tarea durante el sprint."
  ] : [
    "La línea naranja es el alcance comprometido; la verde, el trabajo completado.",
    "El sprint termina bien cuando la línea verde alcanza a la naranja antes del cierre.",
    "Si la naranja sube, entró trabajo nuevo al sprint (cambio de alcance); el burnup lo hace visible, el burndown no tanto.",
    "La línea gris es el ritmo ideal de avance; los puntos tenues proyectan el ritmo actual desde «Hoy».",
    "Pasa el cursor (o usa las flechas ← →) sobre el gráfico para ver los valores de cada día."
  ];
  tips.append(...lines.map((line) => element("li", "", line)));
  if (info.unestimated) tips.append(element("li", "chart-help-warn", `${info.unestimated} ${info.unestimated === 1 ? "tarea del sprint no tiene" : "tareas del sprint no tienen"} puntos y no cuentan en el gráfico. Asígnales puntos en Planificación.`));
  help.append(tips);

  panel.append(intro, status, kpis, figure, legend, help, sprintDailyTable(info, series), sprintTaskTable(info));
}

function drawSprintSvg(info, series, burndown) {
  const { days } = info;
  const width = 860, height = 330;
  const left = 46, right = width - 118, top = 18, bottom = height - 42;
  const max = Math.max(1, ...series.flatMap((item) => item.values.filter((value) => value !== null)));
  const step = niceStep(max);
  const ceiling = Math.ceil(max / step) * step;
  const x = (index) => left + index * (right - left) / Math.max(1, days.length - 1);
  const y = (value) => bottom - value / ceiling * (bottom - top);
  const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "sprint-svg", role: "img",
    "aria-label": `${burndown ? "Burndown" : "Burnup"} del sprint. Restante ${pts(info.remaining)} de ${pts(info.scope)}. Datos en la tabla diaria.` });
  const column = (right - left) / Math.max(1, days.length - 1);
  for (const [index, day] of days.entries()) {
    if (!day.date || info.working[index]) continue;
    chart.append(svg("rect", { x: x(index) - column / 2, y: top, width: column, height: bottom - top, fill: chartInk.off }));
  }
  for (let level = 0; level <= ceiling + 1e-9; level += step) {
    chart.append(svg("line", { x1: left, x2: right, y1: y(level), y2: y(level), stroke: level ? chartInk.grid : "#b9bfcc", "stroke-width": 1 }));
    chart.append(svg("text", { x: left - 8, y: y(level) + 4, "text-anchor": "end", class: "sprint-svg-tick" }, durationNumber.format(level)));
  }
  chart.append(svg("text", { x: 4, y: top - 6, class: "sprint-svg-tick" }, "pts"));
  const labelEvery = Math.ceil(days.length / 8);
  for (const [index, day] of days.entries()) {
    if (index % labelEvery && index !== days.length - 1) continue;
    chart.append(svg("text", { x: x(index), y: bottom + 18, "text-anchor": "middle", class: "sprint-svg-tick" }, day.date ? chartShortDay.format(asDay(day.date)) : "Inicio"));
  }
  if (info.todayIndex >= 0 && info.todayIndex < days.length - 1) {
    const at = x(info.todayIndex);
    chart.append(svg("line", { x1: at, x2: at, y1: top, y2: bottom, stroke: "#30364a", "stroke-width": 1, "stroke-dasharray": "3 3" }));
    chart.append(svg("text", { x: at + 4, y: top + 10, class: "sprint-svg-today" }, "Hoy"));
  }
  const ends = [];
  for (const item of series) {
    const pointsList = item.values.flatMap((value, index) => value === null ? [] : [[x(index), y(value)]]);
    if (pointsList.length < 1) continue;
    const path = pointsList.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
    if (item.area && pointsList.length > 1) {
      chart.append(svg("path", { d: `${path} L${pointsList.at(-1)[0].toFixed(1)},${bottom} L${pointsList[0][0].toFixed(1)},${bottom} Z`, fill: item.color, opacity: 0.1 }));
    }
    chart.append(svg("path", { d: path, fill: "none", stroke: item.color, "stroke-width": item.dash ? 2 : 2.5, "stroke-dasharray": item.dash ?? "", "stroke-linecap": "round", "stroke-linejoin": "round", opacity: item.faint ? 0.75 : 1 }));
    if (!item.dash) {
      const [px, py] = pointsList.at(-1);
      chart.append(svg("circle", { cx: px, cy: py, r: 4, fill: item.color, stroke: "#fff", "stroke-width": 2 }));
    }
    const lastIndex = item.values.findLastIndex((value) => value !== null);
    ends.push({ y: pointsList.at(-1)[1], x: pointsList.at(-1)[0], text: `${item.name} ${durationNumber.format(item.values[lastIndex])}`, color: item.color, key: item.key });
  }
  // Etiquetas al final de cada línea, separadas para que no se monten.
  ends.sort((a, b) => a.y - b.y);
  for (let index = 1; index < ends.length; index++) ends[index].y = Math.max(ends[index].y, ends[index - 1].y + 15);
  for (const end of ends) {
    chart.append(svg("text", { x: Math.max(end.x, right) + 8, y: end.y + 4, class: "sprint-svg-end", fill: chartInk.text }, end.text));
  }
  // Capa interactiva: cursor, flechas y tooltip.
  const cursor = svg("line", { y1: top, y2: bottom, stroke: "#30364a", "stroke-width": 1, opacity: 0 });
  const dots = series.map((item) => svg("circle", { r: 4.5, fill: item.color, stroke: "#fff", "stroke-width": 2, opacity: 0 }));
  const hit = svg("rect", { x: left - column / 2, y: top, width: right - left + column, height: bottom - top, fill: "transparent" });
  chart.append(cursor, ...dots, hit);
  const box = element("div", "sprint-figure");
  box.tabIndex = 0;
  box.setAttribute("aria-label", "Gráfico del sprint. Usa las flechas izquierda y derecha para recorrer los días.");
  const tip = element("div", "sprint-tip");
  tip.hidden = true;
  const inner = element("div", "sprint-figure-inner");
  inner.append(chart, tip);
  box.append(inner);
  let active = -1;
  const show = (index) => {
    active = Math.max(0, Math.min(days.length - 1, index));
    const day = days[active];
    cursor.setAttribute("x1", x(active));
    cursor.setAttribute("x2", x(active));
    cursor.setAttribute("opacity", 0.5);
    tip.replaceChildren(element("strong", "", day.date ? chartLongDay.format(asDay(day.date)) : "Inicio del sprint"));
    if (day.date && !info.working[active]) tip.append(element("small", "", "Día no hábil"));
    for (const [position, item] of series.entries()) {
      const value = item.values[active];
      dots[position].setAttribute("opacity", value === null ? 0 : 1);
      if (value === null) continue;
      dots[position].setAttribute("cx", x(active));
      dots[position].setAttribute("cy", y(value));
      const row = element("span", "sprint-tip-row");
      const swatch = element("i");
      swatch.style.background = item.color;
      row.append(swatch, `${item.name}: `, element("b", "", pts(value)));
      tip.append(row);
    }
    tip.hidden = false;
    const room = inner.clientWidth;
    const px = x(active) * room / width;
    tip.style.left = (px + 12 + tip.offsetWidth > room - 4 ? Math.max(4, px - tip.offsetWidth - 12) : px + 12) + "px";
  };
  const hide = () => {
    tip.hidden = true;
    cursor.setAttribute("opacity", 0);
    for (const dot of dots) dot.setAttribute("opacity", 0);
  };
  hit.addEventListener("pointermove", (event) => {
    const rect = chart.getBoundingClientRect();
    const local = (event.clientX - rect.left) / rect.width * width;
    show(Math.round((local - left) / column));
  });
  hit.addEventListener("pointerleave", hide);
  box.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    show((active < 0 ? Math.max(0, info.todayIndex) : active) + (event.key === "ArrowRight" ? 1 : -1));
  });
  box.addEventListener("blur", hide);
  return box;
}

function reportStatus(tone, icon, label, text) {
  const status = element("p", "sprint-status " + tone);
  status.setAttribute("role", "status");
  status.append(element("strong", "", `${icon} ${label}.`), " " + text);
  return status;
}

function reportHelp(title, lines, warning = "") {
  const help = element("details", "chart-help");
  help.append(element("summary", "", "ⓘ " + title));
  const list = element("ul");
  list.append(...lines.map((line) => element("li", "", line)));
  if (warning) list.append(element("li", "chart-help-warn", warning));
  help.append(list);
  return help;
}

// ---- Flujo acumulado ----
const stagePalette = ["#6346ca", "#c2570c", "#216bbb", "#bd4576"];

function renderCfdReport(panel, board, sprint, calendar) {
  const info = cfdInsights(board, sprint, calendar);
  if (!info.observed) {
    panel.append(element("p", "chart-note", "El sprint aún no tiene trabajo registrado. Asigna tareas al sprint para ver cómo fluyen entre estados."));
    return;
  }
  const stageList = boardStages(board);
  const colorOf = new Map();
  let open = 0;
  for (const id of info.order) {
    const stage = stageList.find((item) => item.id === id);
    colorOf.set(id, stage?.color || (info.doneIds.has(id) ? "#00876c" : stagePalette[open++ % stagePalette.length]));
  }
  panel.append(element("p", "chart-note", "Flujo acumulado: cuántas tareas hay en cada estado al cierre de cada día del sprint. Muestra si el trabajo avanza de forma pareja o se atasca en algún estado."));
  const rate = durationNumber.format(info.throughput);
  if (!info.total) panel.append(reportStatus("info", "○", "Sin tareas", "El sprint no tiene tareas asignadas hoy."));
  else if (info.done === info.total) panel.append(reportStatus("ok", "✓", "Todo terminado", "Todas las tareas del sprint están en un estado terminado."));
  else if (info.growth) panel.append(reportStatus("warn", "▲", "Se acumula trabajo", `«${info.growth.name}» creció en ${info.growth.change} ${info.growth.change === 1 ? "tarea" : "tareas"} en los últimos días hábiles. Revisa si hay un cuello de botella antes de empezar más trabajo.`));
  else if (info.throughput > 0) panel.append(reportStatus("ok", "●", "Flujo estable", `Se terminan en promedio ${rate} tareas por día hábil y ningún estado se está acumulando.`));
  else panel.append(reportStatus("warn", "▲", "Sin tareas terminadas", "Aún no se termina ninguna tarea en este sprint."));
  const kpis = element("div", "sprint-kpis");
  kpis.append(
    kpiTile("Terminadas", `${info.done} de ${info.total}`, `${info.percent} % del sprint`, info.total && info.done === info.total ? "ok" : ""),
    kpiTile("En curso", String(info.wip), "Tareas empezadas sin terminar (trabajo en curso)", info.wip > Math.max(3, info.done) ? "warn" : ""),
    kpiTile("Por empezar", String(info.waiting), "Tareas en el primer estado"),
    kpiTile("Rendimiento", rate + " /día", "Tareas terminadas por día hábil"),
    kpiTile("Tiempo en proceso", info.leadTime === null ? "—" : durationNumber.format(info.leadTime) + " días", "Estimado: pendientes ÷ rendimiento (ley de Little)")
  );
  panel.append(kpis, drawCfdSvg(info, colorOf));
  const legend = element("ul", "chart-legend");
  for (const id of info.order) {
    const entry = element("li", "", info.states.get(id));
    const swatch = element("span", "chart-swatch");
    swatch.style.backgroundColor = colorOf.get(id);
    entry.prepend(swatch);
    legend.append(entry);
  }
  const off = element("li", "", "Día no hábil");
  off.prepend(element("span", "chart-swatch chart-swatch-off"));
  legend.append(off);
  panel.append(legend, reportHelp("¿Cómo leer el flujo acumulado?", [
    "Cada banda es un estado; su grosor es la cantidad de tareas en ese estado ese día.",
    "La banda verde de abajo (terminadas) debe crecer de forma constante.",
    "Si una banda intermedia se ensancha, el trabajo se está acumulando ahí: es un cuello de botella.",
    "Si la parte superior sube, entraron tareas nuevas al sprint.",
    "Bandas paralelas indican un flujo sano. Pasa el cursor (o usa ← →) para ver los números de cada día."
  ]));
  const series = [...info.order].map((id) => ({ name: info.states.get(id), values: info.days.map((day) => day.scope === null ? null : day.counts.get(id) ?? 0) }));
  panel.append(sprintDailyTable({ days: info.days, working: info.working }, series));
}

function drawCfdSvg(info, colorOf) {
  const { days } = info;
  const width = 860, height = 320;
  const left = 40, right = width - 130, top = 16, bottom = height - 42;
  const stack = [...info.order.filter((id) => info.doneIds.has(id)), ...info.order.filter((id) => !info.doneIds.has(id)).reverse()];
  const last = info.todayIndex;
  const totals = days.map((day) => day.scope === null ? null : stack.reduce((sum, id) => sum + (day.counts.get(id) ?? 0), 0));
  const max = Math.max(1, ...totals.filter((value) => value !== null));
  const step = Math.max(1, Math.ceil(niceStep(max)));
  const ceiling = Math.ceil(max / step) * step;
  const x = (index) => left + index * (right - left) / Math.max(1, days.length - 1);
  const y = (value) => bottom - value / ceiling * (bottom - top);
  const column = (right - left) / Math.max(1, days.length - 1);
  const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "sprint-svg", role: "img", "aria-label": `Flujo acumulado. ${info.done} terminadas, ${info.wip} en curso, ${info.waiting} por empezar. Datos en la tabla diaria.` });
  for (const [index, day] of days.entries()) {
    if (day.date && !info.working[index]) chart.append(svg("rect", { x: x(index) - column / 2, y: top, width: column, height: bottom - top, fill: chartInk.off }));
  }
  for (let level = 0; level <= ceiling; level += step) {
    chart.append(svg("line", { x1: left, x2: right, y1: y(level), y2: y(level), stroke: level ? chartInk.grid : "#b9bfcc" }));
    chart.append(svg("text", { x: left - 8, y: y(level) + 4, "text-anchor": "end", class: "sprint-svg-tick" }, String(level)));
  }
  chart.append(svg("text", { x: 2, y: top - 4, class: "sprint-svg-tick" }, "tareas"));
  const labelEvery = Math.ceil(days.length / 8);
  for (const [index, day] of days.entries()) {
    if (index % labelEvery && index !== days.length - 1) continue;
    chart.append(svg("text", { x: x(index), y: bottom + 18, "text-anchor": "middle", class: "sprint-svg-tick" }, day.date ? chartShortDay.format(asDay(day.date)) : "Inicio"));
  }
  // Si el trabajo se cargó el primer día, se omite «Inicio» (quedaría en cero).
  const lateStart = !days[0].scope && days[1]?.scope;
  const indices = days.map((_, index) => index).filter((index) => days[index].scope !== null && !(index === 0 && lateStart));
  const base = days.map(() => 0);
  const labels = [];
  for (const id of stack) {
    const upper = indices.map((index) => [index, base[index] + (days[index].counts.get(id) ?? 0)]);
    const path = upper.map(([index, value], point) => `${point ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ") + " " +
      [...indices].reverse().map((index) => `L${x(index).toFixed(1)},${y(base[index]).toFixed(1)}`).join(" ") + " Z";
    chart.append(svg("path", { d: path, fill: colorOf.get(id), stroke: "#fff", "stroke-width": 1.5, "stroke-linejoin": "round", opacity: 0.92 }));
    if (last >= 0) {
      const count = days[last].counts.get(id) ?? 0;
      if (count) labels.push({ y: y(base[last] + count / 2), text: `${info.states.get(id)} ${count}` });
    }
    for (const [index, value] of upper) base[index] = value;
  }
  if (last >= 0 && last < days.length - 1) {
    chart.append(svg("line", { x1: x(last), x2: x(last), y1: top, y2: bottom, stroke: "#30364a", "stroke-dasharray": "3 3" }));
    chart.append(svg("text", { x: x(last) + 4, y: top + 10, class: "sprint-svg-today" }, "Hoy"));
  }
  labels.sort((a, b) => b.y - a.y);
  for (let index = 1; index < labels.length; index++) labels[index].y = Math.min(labels[index].y, labels[index - 1].y - 15);
  const labelX = Math.max(x(Math.max(0, last)), right) + 8;
  for (const label of labels) chart.append(svg("text", { x: labelX, y: label.y + 4, class: "sprint-svg-end", fill: chartInk.text }, label.text));
  return interactive(chart, { width, left, column, x, days, top, bottom, todayIndex: last, label: "Flujo acumulado",
    rows: (index) => stack.slice().reverse().map((id) => ({ color: colorOf.get(id), name: info.states.get(id), value: days[index].scope === null ? null : String(days[index].counts.get(id) ?? 0) })),
    offDay: (index) => days[index].date && !info.working[index] });
}

// Cursor, flechas y tooltip compartidos por los gráficos.
function interactive(chart, { width, left, column, x, days, top, bottom, todayIndex, label, rows, offDay }) {
  const cursor = svg("line", { y1: top, y2: bottom, stroke: "#30364a", "stroke-width": 1, opacity: 0 });
  const hit = svg("rect", { x: left - column / 2, y: top, width: (days.length - 1) * column + column, height: bottom - top, fill: "transparent" });
  chart.append(cursor, hit);
  const box = element("div", "sprint-figure");
  box.tabIndex = 0;
  box.setAttribute("aria-label", label + ". Usa las flechas izquierda y derecha para recorrer los días.");
  const tip = element("div", "sprint-tip");
  tip.hidden = true;
  const inner = element("div", "sprint-figure-inner");
  inner.append(chart, tip);
  box.append(inner);
  let active = -1;
  const show = (index) => {
    active = Math.max(0, Math.min(days.length - 1, index));
    const day = days[active];
    cursor.setAttribute("x1", x(active));
    cursor.setAttribute("x2", x(active));
    cursor.setAttribute("opacity", 0.5);
    tip.replaceChildren(element("strong", "", day.date ? chartLongDay.format(asDay(day.date)) : "Inicio del sprint"));
    if (offDay(active)) tip.append(element("small", "", "Día no hábil"));
    const list = rows(active).filter((row) => row.value !== null);
    if (!list.length) tip.append(element("small", "", "Sin datos aún"));
    for (const row of list) {
      const line = element("span", "sprint-tip-row");
      const swatch = element("i");
      swatch.style.background = row.color;
      line.append(swatch, `${row.name}: `, element("b", "", row.value));
      tip.append(line);
    }
    tip.hidden = false;
    const room = inner.clientWidth;
    const px = x(active) * room / width;
    tip.style.left = (px + 12 + tip.offsetWidth > room - 4 ? Math.max(4, px - tip.offsetWidth - 12) : px + 12) + "px";
  };
  const hide = () => {
    tip.hidden = true;
    cursor.setAttribute("opacity", 0);
  };
  hit.addEventListener("pointermove", (event) => {
    const rect = chart.getBoundingClientRect();
    show(Math.round(((event.clientX - rect.left) / rect.width * width - left) / column));
  });
  hit.addEventListener("pointerleave", hide);
  box.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    show((active < 0 ? Math.max(0, todayIndex) : active) + (event.key === "ArrowRight" ? 1 : -1));
  });
  box.addEventListener("blur", hide);
  return box;
}

function sprintDailyTable(info, series) {
  const data = element("details", "chart-data");
  const table = element("table");
  table.setAttribute("aria-label", "Datos diarios del gráfico");
  const header = element("tr");
  for (const label of ["Día", ...series.map((item) => item.name)]) {
    const cell = element("th", "", label);
    cell.scope = "col";
    header.append(cell);
  }
  const head = element("thead");
  head.append(header);
  const body = element("tbody");
  body.append(...info.days.map((day, index) => {
    const row = element("tr", day.date && !info.working[index] ? "chart-row-off" : "");
    const label = element("th", "", day.date ? chartLongDay.format(asDay(day.date)) : "Inicio");
    label.scope = "row";
    row.append(label, ...series.map((item) => element("td", "", item.values[index] == null ? "—" : durationNumber.format(item.values[index]))));
    return row;
  }));
  table.append(head, body);
  data.append(element("summary", "", "Ver datos diarios"), table);
  return data;
}

function sprintTaskTable(info) {
  const data = element("details", "chart-data");
  const table = element("table");
  table.setAttribute("aria-label", "Tareas del sprint");
  const head = element("thead");
  const header = element("tr");
  for (const label of ["Tarea", "Estado", "Puntos"]) {
    const cell = element("th", "", label);
    cell.scope = "col";
    header.append(cell);
  }
  head.append(header);
  const body = element("tbody");
  const ordered = [...info.tasks].sort((a, b) => Number(a.done) - Number(b.done) || b.points - a.points);
  body.append(...ordered.map((task) => {
    const row = element("tr", task.done ? "chart-row-done" : "");
    const title = element("th", "", (task.done ? "✓ " : "") + task.title);
    title.scope = "row";
    row.append(title, element("td", "", task.stage), element("td", "", task.estimated ? durationNumber.format(task.points) : "Sin puntos"));
    return row;
  }));
  table.append(head, body);
  const done = info.tasks.filter((task) => task.done).length;
  data.append(element("summary", "", `Tareas del sprint (${done} de ${info.tasks.length} terminadas${info.unestimated ? ` · ${info.unestimated} sin puntos` : ""})`), table);
  return data;
}


const roadmapStates = {
  closed: ["ok", "Cerrado"], overdue: ["bad", "Vencido con pendientes"], current: ["info", "En curso"], next: ["", "Próximo"]
};

function renderRoadmap(board) {
  const panel = get("report-content");
  const today = localDate(new Date());
  const data = roadmapData(board, today);
  if (!data.sprints.length) {
    panel.append(element("p", "chart-note", "Crea un sprint (botón «Nuevo sprint») para organizar la hoja de ruta."));
    return;
  }
  panel.append(element("p", "chart-note", "Roadmap: los sprints del tablero en el tiempo, con su avance y las épicas y entregas planificadas en cada uno."));
  if (data.overdue.length) {
    panel.append(reportStatus("bad", "✕", "Sprints vencidos", `${data.overdue.map((item) => "«" + item.name + "»").join(", ")} ${data.overdue.length === 1 ? "terminó" : "terminaron"} con tareas pendientes. Muévelas al sprint actual o al siguiente.`));
  } else if (data.current) {
    panel.append(reportStatus(data.current.percent >= 50 ? "ok" : "info", "●", `En curso: ${data.current.name}`,
      `Lleva ${data.current.percent} % de avance y cierra el ${chartShortDay.format(asDay(data.current.end))}.${data.next ? ` Sigue «${data.next.name}» desde el ${chartShortDay.format(asDay(data.next.start))}.` : " No hay un siguiente sprint planificado."}`));
  } else if (data.next) {
    panel.append(reportStatus("info", "○", "Sin sprint en curso", `El próximo es «${data.next.name}», desde el ${chartShortDay.format(asDay(data.next.start))}.`));
  } else {
    panel.append(reportStatus("info", "○", "Sin sprints futuros", "Todos los sprints están cerrados. Crea el siguiente para seguir planificando."));
  }
  const epicsDone = data.epics.filter((item) => item.percent === 100).length;
  const deliveriesDone = data.deliveries.filter((item) => item.percent === 100).length;
  const kpis = element("div", "sprint-kpis");
  kpis.append(
    kpiTile("Sprints", String(data.sprints.length), `${data.sprints.filter((item) => item.state === "closed").length} cerrados · ${data.sprints.filter((item) => item.state === "next").length} próximos`),
    kpiTile("Épicas", `${epicsDone} de ${data.epics.length}`, "Completas (todas sus subtareas terminadas)"),
    kpiTile("Entregas", `${deliveriesDone} de ${data.deliveries.length}`, "Completas (toda su lista de chequeo)"),
    kpiTile("Sin sprint", String(data.unplanned), "Tareas abiertas sin planificar", data.unplanned ? "warn" : "")
  );
  panel.append(kpis, drawRoadmapTimeline(data, today));
  const list = element("ol", "roadmap");
  for (const sprint of data.sprints) {
    const [tone, label] = roadmapStates[sprint.state];
    const item = element("li", "roadmap-sprint roadmap-" + sprint.state);
    const head = element("div", "roadmap-head");
    head.append(element("h3", "", sprint.name), element("span", "roadmap-badge " + tone, label),
      element("span", "roadmap-dates", `${chartShortDay.format(asDay(sprint.start))} – ${chartShortDay.format(asDay(sprint.end))}`));
    item.append(head, progressBar(sprint.percent, sprint.points ? `${durationNumber.format(sprint.pointsDone)} de ${durationNumber.format(sprint.points)} pts · ${sprint.done} de ${sprint.tasks} tareas` : `${sprint.done} de ${sprint.tasks} tareas`));
    if (sprint.items.length) {
      const items = element("ul", "roadmap-items");
      for (const entry of sprint.items) {
        const row = element("li", "roadmap-item");
        row.append(element("span", "badge badge-kind", kindLabels[entry.kind]), element("span", "roadmap-item-title", entry.title),
          progressBar(entry.percent, `${entry.done}/${entry.total} ${entry.unit}`, true));
        items.append(row);
      }
      item.append(items);
    }
    if (sprint.others) item.append(element("p", "roadmap-others", `${sprint.others} ${sprint.others === 1 ? "tarea más" : "tareas más"} sin tipo (ni épica ni entrega).`));
    if (!sprint.tasks) item.append(element("p", "roadmap-others", "Sin tareas asignadas."));
    list.append(item);
  }
  panel.append(list, reportHelp("¿Cómo leer el roadmap?", [
    "La línea de tiempo muestra cada sprint como una barra; la parte rellena es su avance y la línea vertical marca hoy.",
    "El avance se mide en puntos de historia; si el sprint no tiene puntos, en tareas terminadas.",
    "Las épicas avanzan con sus subtareas y las entregas con su lista de chequeo (márcalas en Relaciones del editor de tareas).",
    "«Sin sprint» son tareas abiertas que aún no están planificadas en ningún sprint."
  ]));
}

function progressBar(percent, text, small = false) {
  const wrap = element("div", "progress-line" + (small ? " small" : ""));
  const bar = element("span", "progress-track");
  const fill = element("span", "progress-fill" + (percent === 100 ? " complete" : ""));
  fill.style.width = percent + "%";
  bar.append(fill);
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuenow", String(percent));
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-label", text);
  wrap.append(bar, element("span", "progress-text", `${percent} % · ${text}`));
  return wrap;
}

function drawRoadmapTimeline(data, today) {
  const first = data.sprints[0].start < today ? data.sprints[0].start : today;
  const lastEnd = data.sprints.reduce((max, sprint) => sprint.end > max ? sprint.end : max, today);
  const span = Math.max(1, daysBetween(first, lastEnd) + 1);
  const width = 860, rowHeight = 30, top = 26, left = 130, right = width - 60;
  const height = top + data.sprints.length * rowHeight + 10;
  const x = (date) => left + daysBetween(first, date) / span * (right - left);
  const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "sprint-svg roadmap-svg", role: "img", "aria-label": "Línea de tiempo de los sprints" });
  // Meses como referencia.
  for (let date = first.slice(0, 8) + "01"; date <= lastEnd; date = shiftDate(date, 32).slice(0, 8) + "01") {
    if (date < first) {
      chart.append(svg("text", { x: left + 3, y: 12, class: "sprint-svg-tick" }, monthName.format(asDay(first)).replace(".", "")));
      continue;
    }
    chart.append(svg("line", { x1: x(date), x2: x(date), y1: top - 6, y2: height - 6, stroke: chartInk.grid }));
    chart.append(svg("text", { x: x(date) + 3, y: 12, class: "sprint-svg-tick" }, monthName.format(asDay(date)).replace(".", "")));
  }
  for (const [row, sprint] of data.sprints.entries()) {
    const yTop = top + row * rowHeight;
    const start = x(sprint.start);
    const end = x(shiftDate(sprint.end, 1));
    const color = sprint.state === "overdue" ? "#a3243b" : sprint.state === "closed" ? "#00876c" : "#6346ca";
    chart.append(svg("text", { x: left - 8, y: yTop + 15, "text-anchor": "end", class: "sprint-svg-end", fill: chartInk.text }, sprint.name.length > 16 ? sprint.name.slice(0, 15) + "…" : sprint.name));
    chart.append(svg("rect", { x: start, y: yTop + 4, width: Math.max(3, end - start), height: 16, rx: 4, fill: color, opacity: 0.18 }));
    chart.append(svg("rect", { x: start, y: yTop + 4, width: Math.max(0, (end - start) * sprint.percent / 100), height: 16, rx: 4, fill: color }));
    chart.append(svg("text", { x: end + 6, y: yTop + 16, class: "sprint-svg-tick" }, sprint.percent + " %"));
  }
  const now = x(today);
  chart.append(svg("line", { x1: now, x2: now, y1: top - 8, y2: height - 4, stroke: "#30364a", "stroke-dasharray": "3 3" }));
  chart.append(svg("text", { x: now + 4, y: top - 10 + 8, class: "sprint-svg-today" }, "Hoy"));
  const box = element("div", "sprint-figure");
  const inner = element("div", "sprint-figure-inner");
  inner.append(chart);
  box.append(inner);
  return box;
}

const ganttZooms = new Map([
  ["day", { label: "Día", width: 34, tiers: ["month", "day"] }],
  ["week", { label: "Semana", width: 16, tiers: ["month", "week"] }],
  ["month", { label: "Mes", width: 5, tiers: ["year", "month"] }],
  ["quarter", { label: "Trimestre", width: 2, tiers: ["year", "quarter"] }]
]);
const ganttGroups = new Map([["owner", "Responsable"], ["epic", "Épica o entrega"], ["stage", "Estado"], ["none", "Sin agrupar"]]);
let linkObserver;
let ganttView = { boardId: "", zoom: "week", group: "owner", owner: "", completed: true, scroll: null };
const monthName = new Intl.DateTimeFormat("es-CO", { month: "short" });
const shortDateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const shortDate = { format: (date) => shortDateFormat.format(date).replace(" de ", " ").replace(".", "") };
const fullDate = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });
const asDate = (value) => new Date(value + "T00:00:00");

let ganttCalendar = null;
const ganttWeekStart = () => Number(ganttCalendar?.weekStart ?? 1);
function ganttSegments(origin, days, unit) {
  const segments = [];
  let current;
  for (let offset = 0; offset < days; offset++) {
    const date = asDate(shiftDate(origin, offset));
    let key;
    let label;
    if (unit === "day") {
      key = offset;
      label = String(date.getDate());
    } else if (unit === "week") {
      const monday = shiftDate(origin, offset - (date.getDay() - ganttWeekStart() + 7) % 7);
      key = monday;
      label = shortDate.format(asDate(monday)).replace(".", "");
    } else if (unit === "month") {
      key = `${date.getFullYear()}-${date.getMonth()}`;
      label = monthName.format(date).replace(".", "");
    } else if (unit === "quarter") {
      key = `${date.getFullYear()}-${Math.floor(date.getMonth() / 3)}`;
      label = `T${Math.floor(date.getMonth() / 3) + 1}`;
    } else {
      key = date.getFullYear();
      label = String(key);
    }
    if (current?.key === key) current.length++;
    else {
      current = { key, label, start: offset, length: 1, weekend: unit === "day" && !isWorkingDay(shiftDate(origin, offset), ganttCalendar),
        holiday: unit === "day" ? ganttCalendar?.holidays?.find((item) => item.date === shiftDate(origin, offset))?.name ?? "" : "" };
      segments.push(current);
    }
  }
  if (unit === "month") {
    for (const segment of segments) segment.label += " " + String(segment.key).split("-")[0];
  }
  return segments;
}

function ganttLegend() {
  const legend = element("ul", "chart-legend gx-legend");
  for (const [status, label] of Object.entries(statusLabels)) {
    const item = element("li", "", label);
    const swatch = element("span", `chart-swatch gx-swatch gx-${status}`);
    item.prepend(swatch);
    legend.append(item);
  }
  const dependency = element("li", "", "Dependencia");
  dependency.prepend(element("span", "gx-link-swatch"));
  const conflict = element("li", "", "Dependencia en conflicto");
  conflict.prepend(element("span", "gx-link-swatch gx-link-swatch-conflict"));
  legend.append(dependency, conflict);
  const milestone = element("li", "", "Hito (solo vencimiento)");
  milestone.prepend(element("span", "gx-milestone-swatch"));
  legend.append(milestone);
  return legend;
}

function renderGantt(board, { openTask, reschedule, calendar }) {
  ganttCalendar = calendar ?? null;
  const panel = get("report-content");
  if (ganttView.boardId !== board.id) ganttView = { ...ganttView, boardId: board.id, owner: "", scroll: null };
  const zoom = ganttZooms.get(ganttView.zoom);
  const refresh = (focusSelector) => {
    const scroller = panel.querySelector(".gx-scroll");
    if (scroller) ganttView.scroll = scroller.scrollLeft;
    panel.replaceChildren();
    renderGantt(board, { openTask, reschedule, calendar });
    if (focusSelector) panel.querySelector(focusSelector)?.focus();
  };

  const toolbar = element("div", "gx-toolbar");
  const zooms = element("div", "gx-zoom");
  zooms.setAttribute("role", "group");
  zooms.setAttribute("aria-label", "Escala de tiempo");
  for (const [key, item] of ganttZooms) {
    const option = button("", item.label, () => {
      ganttView.zoom = key;
      ganttView.scroll = null;
      refresh(`.gx-zoom [data-zoom="${key}"]`);
    });
    option.dataset.zoom = key;
    option.setAttribute("aria-pressed", String(key === ganttView.zoom));
    zooms.append(option);
  }
  const groupLabel = element("label", "gx-field", "Agrupar por");
  const groupPicker = element("select");
  groupPicker.id = "gantt-group";
  // Con varios tableros, el Gantt también se puede agrupar por tablero.
  const groupOptions = board.combined ? [["board", "Tablero"], ...ganttGroups] : [...ganttGroups];
  if (!groupOptions.some(([value]) => value === ganttView.group)) ganttView.group = "owner";
  groupPicker.append(...groupOptions.map(([value, label]) => new Option(label, value, false, value === ganttView.group)));
  groupPicker.addEventListener("change", () => {
    ganttView.group = groupPicker.value;
    refresh("#gantt-group");
  });
  groupLabel.append(groupPicker);
  const owners = new Map(board.tasks.flatMap((task) => taskOwners(task).length ? taskOwners(task).map((name) => [normalize(name), name]) : [["", "Sin responsable"]]));
  const ownerLabel = element("label", "gx-field", "Responsable");
  const ownerPicker = element("select");
  ownerPicker.id = "gantt-owner";
  ownerPicker.append(new Option("Todos", ""), ...Array.from(owners, ([key, name]) => new Option(name, ":" + key)));
  if (ganttView.owner && !owners.has(ganttView.owner.slice(1))) ganttView.owner = "";
  ownerPicker.value = ganttView.owner;
  ownerPicker.addEventListener("change", () => {
    ganttView.owner = ownerPicker.value;
    refresh("#gantt-owner");
  });
  ownerLabel.append(ownerPicker);
  const completedLabel = element("label", "gantt-check", "Mostrar terminadas");
  const completed = element("input");
  completed.type = "checkbox";
  completed.id = "gantt-completed";
  completed.checked = ganttView.completed;
  completed.addEventListener("change", () => {
    ganttView.completed = completed.checked;
    refresh("#gantt-completed");
  });
  completedLabel.prepend(completed);
  const todayButton = button("quiet gx-today-button", "Hoy", () => {
    const scroller = panel.querySelector(".gx-scroll");
    const line = Number(panel.querySelector(".gx")?.style.getPropertyValue("--gx-today").replace("px", ""));
    if (scroller && Number.isFinite(line)) scroller.scrollTo({ left: Math.max(0, line - 120), behavior: "smooth" });
  });
  toolbar.append(zooms, groupLabel, ownerLabel, completedLabel, todayButton);
  panel.append(toolbar);

  const today = localDate(new Date());
  const stages = boardStages(board);
  const stageById = new Map(stages.map((stage) => [stage.id, stage]));
  const items = [];
  for (const task of board.tasks) {
    const stage = stageById.get(task.stage);
    if (ganttView.owner && !(taskOwners(task).length ? taskOwners(task).map(normalize) : [""]).includes(ganttView.owner.slice(1))) continue;
    if (!ganttView.completed && stage?.complete) continue;
    const start = task.startDate || task.due || "";
    const end = task.due || task.startDate || "";
    items.push({ task, stage, start, end, dated: Boolean(start), milestone: !task.startDate && Boolean(task.due),
      status: taskStatus(task, stage, today), progress: taskProgress(stage, stages) });
  }
  if (!items.length) {
    panel.append(element("p", "chart-note", board.tasks.length ? "No hay actividades que coincidan con la vista actual." : "El tablero aún no tiene tareas."));
    return;
  }
  const links = dependencyLinks(board);
  const dated = items.filter((item) => item.dated);
  let first = dated.reduce((min, item) => item.start < min ? item.start : min, today);
  let last = dated.reduce((max, item) => item.end > max ? item.end : max, today);
  first = shiftDate(first, ganttView.zoom === "day" ? -3 : -7);
  last = shiftDate(last, ganttView.zoom === "day" ? 10 : ganttView.zoom === "week" ? 21 : 45);
  const firstDate = asDate(first);
  if (ganttView.zoom === "day" || ganttView.zoom === "week") first = shiftDate(first, -((firstDate.getDay() - ganttWeekStart() + 7) % 7));
  else first = localDate(new Date(firstDate.getFullYear(), ganttView.zoom === "quarter" ? Math.floor(firstDate.getMonth() / 3) * 3 : firstDate.getMonth(), 1));
  const dayWidth = zoom.width;
  const leftRem = matchMedia("(max-width: 540px)").matches ? 10.5 : matchMedia("(max-width: 900px)").matches ? 15
    : matchMedia("(max-width: 1200px)").matches ? 24 : 29;
  const available = panel.clientWidth - leftRem * parseFloat(getComputedStyle(document.documentElement).fontSize) - 4;
  const minimumDays = Math.ceil(available / dayWidth);
  if (daysBetween(first, last) + 1 < minimumDays) last = shiftDate(first, minimumDays - 1);
  const days = daysBetween(first, last) + 1;
  const offset = (value) => daysBetween(first, value) * dayWidth;

  const gantt = element("div", "gx");
  gantt.style.setProperty("--gx-day", dayWidth + "px");
  gantt.style.setProperty("--gx-width", days * dayWidth + "px");
  gantt.style.setProperty("--gx-today", offset(today) + dayWidth / 2 + "px");
  gantt.style.setProperty("--gx-weekend-offset", -((asDate(first).getDay() + 6) % 7) * dayWidth + "px");
  gantt.classList.add("gx-zoom-" + ganttView.zoom);
  if (ganttView.zoom === "day" || ganttView.zoom === "week") {
    const stops = [];
    for (let index = 0; index < days; index++) {
      const date = shiftDate(first, index);
      if (isWorkingDay(date, ganttCalendar)) continue;
      const holiday = ganttCalendar?.holidays?.some((item) => item.date === date);
      const color = holiday ? "#fdeee3" : "#f3f2fa";
      stops.push(`transparent ${index * dayWidth}px`, `${color} ${index * dayWidth}px ${(index + 1) * dayWidth}px`, `transparent ${(index + 1) * dayWidth}px`);
    }
    gantt.style.setProperty("--gx-nonworking", stops.length ? `linear-gradient(90deg, ${stops.join(", ")})` : "none");
  }
  const scroller = element("div", "gx-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", "Diagrama de Gantt. Arrastra una barra para cambiar sus fechas o usa las flechas sobre ella.");

  const head = element("div", "gx-row gx-head");
  const columns = element("div", "gx-cells");
  for (const label of ["Tarea", "Resp.", "Inicio", "Fin", "Días", "Avance"]) columns.append(element("span", "gx-col", label));
  const timeHead = element("div", "gx-lane gx-timehead");
  for (const unit of zoom.tiers) {
    const tier = element("div", "gx-tier");
    for (const segment of ganttSegments(first, days, unit)) {
      const cell = element("span", segment.holiday ? "gx-weekend-label gx-holiday-label" : segment.weekend ? "gx-weekend-label" : "", segment.label);
      if (segment.holiday) cell.title = "Festivo: " + segment.holiday;
      cell.style.width = segment.length * dayWidth + "px";
      tier.append(cell);
    }
    timeHead.append(tier);
  }
  timeHead.append(element("span", "gx-today-label", "Hoy"));
  head.append(columns, timeHead);
  const body = element("div", "gx-body");
  scroller.append(head, body);

  const groupKey = (item) => ganttView.group === "board" ? (item.task.boardName || "") : ganttView.group === "owner" ? (taskOwners(item.task).join(", ") || "Sin responsable")
    : ganttView.group === "epic" ? (epicName(board, item.task) || "Sin épica")
      : ganttView.group === "stage" ? (item.stage?.name ?? "Sin estado") : "";
  const groups = new Map();
  for (const item of items) {
    const key = groupKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const ordered = ganttView.group === "stage"
    ? [...groups].sort((a, b) => stages.findIndex((s) => s.name === a[0]) - stages.findIndex((s) => s.name === b[0]))
    : [...groups].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [name, groupItems] of ordered) {
    groupItems.sort((a, b) => (a.dated ? a.start : "9999") .localeCompare(b.dated ? b.start : "9999"));
    if (ganttView.group !== "none") {
      const row = element("div", "gx-row gx-group");
      const cells = element("div", "gx-cells");
      const profile = board.owners?.find((owner) => normalize(owner.name) === normalize(name.split(", ")[0]));
      const title = element("strong", "gx-group-name", name);
      if (profile) title.style.setProperty("--gx-owner", profile.color);
      const doneCount = groupItems.filter((item) => item.status === "done").length;
      cells.append(title, element("span", "gx-group-count", `${groupItems.length} ${groupItems.length === 1 ? "tarea" : "tareas"} · ${doneCount} ${doneCount === 1 ? "terminada" : "terminadas"}`));
      const lane = element("div", "gx-lane");
      const datedItems = groupItems.filter((item) => item.dated);
      if (datedItems.length) {
        const start = datedItems.reduce((min, item) => item.start < min ? item.start : min, datedItems[0].start);
        const end = datedItems.reduce((max, item) => item.end > max ? item.end : max, datedItems[0].end);
        const summary = element("span", "gx-summary");
        summary.style.left = offset(start) + "px";
        summary.style.width = (daysBetween(start, end) + 1) * dayWidth + "px";
        summary.title = `${name}: ${fullDate.format(asDate(start))} – ${fullDate.format(asDate(end))}`;
        lane.append(summary);
      }
      row.append(cells, lane);
      body.append(row);
    }
    const byId = new Map(groupItems.map((item) => [item.task.id, item]));
    const nested = nestedOrder(board, groupItems.map((item) => item.task)).map((task) => byId.get(task.id));
    for (const item of nested) body.append(ganttRow(board, item, { offset, dayWidth, first, openTask, reschedule, refresh, links }));
  }
  gantt.append(scroller);
  panel.append(gantt, ganttLegend(),
    element("p", "chart-note", "Arrastra una barra para moverla o sus extremos para cambiar inicio y fin. Con el teclado: flechas para mover un día y Mayús + flechas para cambiar el fin. Pulsa una barra o un título para editar la tarea."));
  requestAnimationFrame(() => {
    scroller.scrollLeft = ganttView.scroll ?? Math.max(0, offset(today) - 160);
    drawDependencies(body, links);
  });
  linkObserver?.disconnect();
  linkObserver = new ResizeObserver(() => drawDependencies(body, links));
  linkObserver.observe(body);
}

function drawDependencies(body, links) {
  body.querySelector(".gx-links")?.remove();
  if (!body.isConnected || !links.length) return;
  const origin = body.getBoundingClientRect();
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.classList.add("gx-links");
  svg.setAttribute("width", body.scrollWidth);
  svg.setAttribute("height", body.scrollHeight);
  svg.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS(svgNs, "defs");
  for (const kind of ["ok", "conflict"]) {
    const marker = document.createElementNS(svgNs, "marker");
    marker.id = "gx-arrow-" + kind;
    for (const [key, value] of Object.entries({ viewBox: "0 0 8 8", refX: "7", refY: "4", markerWidth: "7", markerHeight: "7", orient: "auto" })) marker.setAttribute(key, value);
    const head = document.createElementNS(svgNs, "path");
    head.setAttribute("d", "M0 0 L8 4 L0 8 z");
    head.setAttribute("class", "gx-arrow-" + kind);
    marker.append(head);
    defs.append(marker);
  }
  svg.append(defs);
  for (const link of links) {
    const from = body.querySelector(`[data-task-id="${CSS.escape(link.from.id)}"]`);
    const to = body.querySelector(`[data-task-id="${CSS.escape(link.to.id)}"]`);
    if (!from || !to) continue;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const x1 = a.right - origin.left;
    const y1 = a.top + a.height / 2 - origin.top;
    const x2 = b.left - origin.left - 1;
    const y2 = b.top + b.height / 2 - origin.top;
    const middle = y1 + (y2 > y1 ? 1 : -1) * Math.min(Math.abs(y2 - y1) / 2, 20);
    const d = x2 - x1 >= 16
      ? `M${x1} ${y1} H${x1 + 8} V${y2} H${x2}`
      : `M${x1} ${y1} H${x1 + 8} V${middle} H${x2 - 10} V${y2} H${x2}`;
    const path = document.createElementNS(svgNs, "path");
    path.setAttribute("d", d);
    const kind = link.conflict ? "conflict" : "ok";
    path.setAttribute("class", "gx-link gx-link-" + kind);
    path.setAttribute("marker-end", `url(#gx-arrow-${kind})`);
    const title = document.createElementNS(svgNs, "title");
    title.textContent = `${link.from.title} → ${link.to.title}${link.conflict ? " (empieza antes de que termine la anterior)" : ""}`;
    path.append(title);
    svg.append(path);
  }
  body.append(svg);
}

function ganttRow(board, item, { offset, dayWidth, first, openTask, reschedule, refresh, links }) {
  const { task, stage, status } = item;
  const conflicts = links.filter((link) => link.to.id === task.id && link.conflict);
  const parent = parentTask(board, task);
  const row = element("div", `gx-row gx-task gx-${status}${parent ? " gx-sub" : ""}`);
  const cells = element("div", "gx-cells");
  const title = button("gx-title", task.title, () => openTask(task.stage, task));
  if (parent) {
    title.prepend(element("span", "gx-sub-mark", "↳ "));
    title.title = `Subtarea de «${parent.title}»`;
  }
  const detail = element("small", "", `${stage?.name ?? "Sin estado"} · ${statusLabels[status]}`);
  if (board.combined && task.boardName && ganttView.group !== "board") detail.prepend(element("span", "gx-board-tag", task.boardName));
  title.append(detail);
  if (conflicts.length) {
    const warning = element("small", "gx-conflict", `⚠ Conflicto con «${conflicts[0].from.title}»`);
    title.append(warning);
  }
  const owner = element("span", "gx-owner");
  const names = taskOwners(task);
  for (const name of names.slice(0, names.length > 3 ? 2 : 3)) {
    const avatar = element("span", "avatar", initials(name));
    const profile = board.owners?.find((entry) => normalize(entry.name) === normalize(name));
    if (profile) avatar.style.backgroundColor = profile.color;
    avatar.title = name;
    avatar.setAttribute("aria-label", "Responsable: " + name);
    owner.append(avatar);
  }
  if (names.length > 3) {
    const more = element("span", "avatar avatar-more", "+" + (names.length - 2));
    more.title = names.slice(2).join(", ");
    owner.append(more);
  }
  if (!names.length) owner.append(element("span", "gx-muted", "—"));
  const startCell = element("span", "gx-date", item.dated ? shortDate.format(asDate(item.start)) : "—");
  const endCell = element("span", "gx-date", item.dated ? shortDate.format(asDate(item.end)) : "—");
  const duration = element("span", "gx-num", item.dated ? String(daysBetween(item.start, item.end) + 1) : "—");
  const progress = element("span", "gx-progress-cell");
  const meter = element("span", "gx-meter");
  const fill = element("span", "");
  fill.style.width = item.progress + "%";
  meter.append(fill);
  progress.append(meter, element("span", "gx-num", item.progress + " %"));
  cells.append(title, owner, startCell, endCell, duration, progress);

  const lane = element("div", "gx-lane");
  if (!item.dated) {
    lane.classList.add("gx-undated");
    const hint = element("span", "gx-hint", "Sin fechas · pulsa aquí para programar");
    lane.append(hint);
    lane.addEventListener("click", (event) => {
      const day = Math.floor((event.clientX - lane.getBoundingClientRect().left) / dayWidth);
      const date = shiftDate(first, Math.max(0, day));
      reschedule(task.id, date, date);
    });
    row.append(cells, lane);
    return row;
  }
  const left = offset(item.start);
  const width = (daysBetween(item.start, item.end) + 1) * dayWidth;
  const bar = element("button", item.milestone ? "gx-milestone" : "gx-bar");
  bar.type = "button";
  bar.dataset.taskId = task.id;
  bar.style.left = (item.milestone ? left + dayWidth / 2 : left) + "px";
  if (!item.milestone) {
    bar.style.width = Math.max(width, 6) + "px";
    const done = element("span", "gx-bar-progress");
    done.style.width = item.progress + "%";
    bar.append(done, element("span", "gx-grip gx-grip-start"), element("span", "gx-grip gx-grip-end"));
  }
  const dates = item.start === item.end ? fullDate.format(asDate(item.start)) : `${fullDate.format(asDate(item.start))} – ${fullDate.format(asDate(item.end))}`;
  bar.title = `${task.title}\n${dates} · ${statusLabels[status]} · ${item.progress} %`;
  bar.setAttribute("aria-label", `${task.title}: ${dates}, ${statusLabels[status]}`);
  const label = element("span", "gx-label", task.title);
  label.style.left = (item.milestone ? left + dayWidth / 2 + 14 : left + Math.max(width, 6) + 8) + "px";
  lane.append(bar, label);
  row.append(cells, lane);

  const apply = (moveStart, moveEnd) => {
    let start = task.startDate ? shiftDate(task.startDate, moveStart) : "";
    let end = task.due ? shiftDate(task.due, moveEnd) : "";
    if (!task.startDate && !task.due) return;
    if (start && end && start > end) return;
    if (!task.due) end = "";
    reschedule(task.id, start, end, `[data-task-id="${CSS.escape(task.id)}"]`);
  };
  let drag;
  let suppress = false;
  bar.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const mode = event.target.classList.contains("gx-grip-start") ? "start" : event.target.classList.contains("gx-grip-end") ? "end" : "move";
    bar.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, mode, delta: 0, pointer: event.pointerId };
  });
  bar.addEventListener("pointermove", (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const delta = Math.round((event.clientX - drag.x) / dayWidth);
    if (Math.abs(event.clientX - drag.x) > 4) bar.classList.add("gx-dragging");
    if (delta === drag.delta) return;
    drag.delta = delta;
    const shiftStart = drag.mode !== "end" ? delta : 0;
    const shiftEnd = drag.mode !== "start" ? delta : 0;
    const newLeft = left + shiftStart * dayWidth;
    const newWidth = width + (shiftEnd - shiftStart) * dayWidth;
    if (newWidth < dayWidth && !item.milestone) return;
    bar.style.left = (item.milestone ? newLeft + dayWidth / 2 : newLeft) + "px";
    if (!item.milestone) bar.style.width = newWidth + "px";
    label.style.left = (item.milestone ? newLeft + dayWidth / 2 + 14 : newLeft + newWidth + 8) + "px";
    const start = shiftDate(item.start, shiftStart);
    const end = shiftDate(item.end, shiftEnd);
    label.textContent = `${task.title} · ${start === end ? shortDate.format(asDate(start)) : shortDate.format(asDate(start)) + " – " + shortDate.format(asDate(end))}`;
  });
  const finish = (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const { mode, delta } = drag;
    const moved = bar.classList.contains("gx-dragging");
    drag = null;
    bar.classList.remove("gx-dragging");
    if (!moved) return;
    suppress = true;
    setTimeout(() => { suppress = false; }, 0);
    if (!delta) return;
    if (item.milestone) apply(0, delta);
    else apply(mode !== "end" ? delta : 0, mode !== "start" ? delta : 0);
  };
  bar.addEventListener("pointerup", finish);
  bar.addEventListener("pointercancel", (event) => {
    drag = null;
    bar.classList.remove("gx-dragging");
    if (event.pointerId) refresh();
  });
  bar.addEventListener("click", () => {
    if (!suppress) openTask(task.stage, task);
  });
  bar.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" ? -1 : 1;
    if (item.milestone) apply(0, step);
    else if (event.shiftKey) apply(0, step);
    else apply(step, step);
  });
  return row;
}

// ---- src/reports.js ----
// Informes: Gerencial (cumplimiento de las tareas), Estratégico (sprints, épicas y entregas) y Operativo (equipo y tareas).

const rpNs = "http://www.w3.org/2000/svg";
const rpInk = { real: "#6346ca", done: "#00876c", soon: "#d4a100", late: "#b3263e", blocked: "#6346ca", pending: "#7b8190",
  track: "#eef0f5", grid: "#e3e6ee", text: "#4b5262", strong: "#1f2430" };
const rpDay = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const rpDate = (value) => value ? rpDay.format(new Date(value + "T00:00:00")) : "—";
const rpPercent = (value) => value === null || value === undefined ? "—" : value + " %";
const rpCut = (text, size) => text.length > size ? text.slice(0, size - 1) + "…" : text;
const levelInfo = {
  ok: ["ok", "✓", "En cronograma"],
  warn: ["warn", "▲", "Leve atraso"],
  bad: ["bad", "✕", "Atrasado"],
  none: ["info", "○", "Sin fechas"]
};

function rpSvg(tag, attributes = {}, text) {
  const node = document.createElementNS(rpNs, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}
function rpTip(node, text) {
  node.append(rpSvg("title", {}, text));
  return node;
}
function rpStep(max) {
  const raw = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= raw) ?? raw;
}
function rpFigure(title, chart, legend = [], note = "") {
  const figure = element("figure", "rp-figure");
  figure.append(element("figcaption", "rp-title", title));
  if (legend.length) {
    const list = element("div", "rp-legend");
    for (const [color, label, mark = "box"] of legend) {
      const item = element("span", "rp-key");
      const swatch = element("i", "rp-swatch " + mark);
      swatch.style.setProperty("--swatch", color);
      item.append(swatch, label);
      list.append(item);
    }
    figure.append(list);
  }
  const wrap = element("div", "rp-chart");
  wrap.append(chart);
  figure.append(wrap);
  if (note) figure.append(element("p", "rp-note", note));
  return figure;
}
// Ancho real disponible (en píxeles) para dibujar sin escalar el texto; mínimo 560 (en teléfono se desplaza).
function rpWidth() {
  const body = document.getElementById("report-body");
  return Math.max(560, Math.min(1800, (body?.clientWidth || 680) - 26));
}
function rpCanvas(width, height, label) {
  const canvas = rpSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label, class: "rp-svg" });
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.maxWidth = width + "px";
  return canvas;
}
function rpBar(x, y, width, height, color, tip) {
  const radius = Math.min(4, width / 2, height / 2);
  return rpTip(rpSvg("rect", { x, y, width: Math.max(0, width), height: Math.max(0, height), rx: radius, fill: color, class: "rp-mark" }), tip);
}

function cell(tag, text, className = "") {
  return element(tag, className, text);
}
function reportTable(headers, rows, caption) {
  const table = element("table", "report-table");
  table.append(element("caption", "", caption));
  const head = element("tr");
  head.append(...headers.map(([label, className]) => { const th = cell("th", label, className); th.scope = "col"; return th; }));
  table.append(element("thead"), element("tbody"));
  table.tHead.append(head);
  table.tBodies[0].append(...rows);
  const wrap = element("div", "report-scroll");
  wrap.append(table);
  return wrap;
}
function rpSection(title, ...children) {
  const section = element("section", "report-section");
  section.append(element("h3", "", title), ...children);
  return section;
}
function rpKpis(items) {
  const row = element("div", "sprint-kpis report-kpi-row");
  row.append(...items.map(([label, value, help, tone]) => kpiTile(label, value, help, tone)));
  return row;
}
function rpLevel(level) {
  const [tone, icon, label] = levelInfo[level] ?? levelInfo.none;
  return element("span", "rp-level " + tone, `${icon} ${label}`);
}
function rpMeter(percent) {
  const bar = element("span", "report-progress");
  const meter = element("span", "report-meter");
  const fill = element("span");
  fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
  meter.append(fill);
  bar.append(meter, element("span", "num", percent + " %"));
  return bar;
}
const toneFor = (value, good, fair) => value === null ? "" : value >= good ? "ok" : value >= fair ? "warn" : "bad";

// ---- Gráficas ----
// Avance real (barra) frente al avance esperado hoy (marca), sumado tarea por tarea según su inicio y vencimiento.
function bulletChart(rows) {
  const width = rpWidth();
  const left = 190;
  const right = 170;
  const rowHeight = 34;
  const top = 22;
  const height = top + rows.length * rowHeight + 6;
  const plot = width - left - right;
  const canvas = rpCanvas(width, height, "Avance real frente al esperado según las fechas de las tareas");
  for (const tick of [0, 25, 50, 75, 100]) {
    const x = left + plot * tick / 100;
    canvas.append(rpSvg("line", { x1: x, x2: x, y1: top - 4, y2: height - 4, stroke: rpInk.grid, "stroke-width": 1 }),
      rpSvg("text", { x, y: 12, "text-anchor": "middle", class: "rp-axis" }, tick + " %"));
  }
  rows.forEach((row, index) => {
    const y = top + index * rowHeight;
    const run = row.execution;
    const expected = run.dated && run.expectedSum ? run.expected : null;
    canvas.append(rpTip(rpSvg("text", { x: left - 8, y: y + 17, "text-anchor": "end", class: "rp-label" + (row.total ? " strong" : "") }, rpCut(row.name, 22)), row.name));
    canvas.append(rpSvg("rect", { x: left, y: y + 7, width: plot, height: 14, rx: 4, fill: rpInk.track }));
    const tip = `${row.name}: avance real ${run.earned} %` + (expected === null ? " (ninguna tarea debía avanzar aún)" : ` · esperado hoy ${expected} %`) + ` · ${run.dated} tareas con fecha`;
    if (run.earned > 0) canvas.append(rpBar(left, y + 7, plot * run.earned / 100, 14, rpInk.real, tip));
    if (expected !== null) {
      const x = left + plot * expected / 100;
      canvas.append(rpTip(rpSvg("line", { x1: x, x2: x, y1: y + 2, y2: y + 26, stroke: rpInk.strong, "stroke-width": 2.5, "stroke-linecap": "round" }), tip));
    }
    const [, icon] = levelInfo[row.level] ?? levelInfo.none;
    const text = !run.dated ? "tareas sin fecha" : expected === null ? `${run.earned} % · sin exigencia aún` : `${icon} ${run.earned} % de ${expected} %`;
    canvas.append(rpSvg("text", { x: left + plot + 10, y: y + 18, class: "rp-value" }, text));
  });
  return rpFigure("Avance real frente al esperado hoy, según las fechas de las tareas", canvas,
    [[rpInk.real, "Avance real de las tareas"], [rpInk.strong, "Avance que deberían llevar hoy", "line"]],
    "Cada tarea con vencimiento aporta lo que debería llevar hoy (100 % si ya venció; proporcional si está entre su inicio y su vencimiento). ✓ ≥ 0,95 · ▲ 0,80–0,94 · ✕ < 0,80.");
}

// Barra 100 % con la composición de las tareas.
function compositionBar(parts, title, label) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const width = rpWidth();
  const height = 46;
  const canvas = rpCanvas(width, height, label);
  let x = 0;
  for (const part of parts) {
    if (!part.value) continue;
    const size = width * part.value / total;
    const share = Math.round(part.value / total * 100);
    canvas.append(rpBar(x, 4, size - 2, 26, part.color, `${part.label}: ${part.value} (${share} %)`));
    if (size > 70) canvas.append(rpSvg("text", { x: x + 8, y: 22, class: "rp-in" }, `${part.value} · ${share} %`));
    x += size;
  }
  canvas.append(rpSvg("text", { x: 0, y: 44, class: "rp-axis" }, `${total} tareas`));
  return rpFigure(title, canvas, parts.map((part) => [part.color, `${part.label} (${part.value})`]));
}

// Columnas agrupadas: comprometido frente a terminado por sprint.
function sprintColumns(sprints) {
  const width = rpWidth();
  const height = 230;
  const margin = { top: 24, right: 10, bottom: 42, left: 44 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const max = Math.max(1, ...sprints.map((sprint) => Math.max(sprint.committed, sprint.done)));
  const step = Math.max(1, Math.ceil(rpStep(max)));
  const top = Math.ceil(max / step) * step;
  const scaleY = (value) => margin.top + plotHeight - plotHeight * value / top;
  const canvas = rpCanvas(width, height, "Tareas planificadas y terminadas por sprint");
  for (let value = 0; value <= top + 0.001; value += step) {
    const y = scaleY(value);
    canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, stroke: rpInk.grid }),
      rpSvg("text", { x: margin.left - 6, y: y + 4, "text-anchor": "end", class: "rp-axis" }, durationNumber.format(value)));
  }
  const slot = plotWidth / sprints.length;
  const bar = Math.min(28, (slot - 14) / 2);
  sprints.forEach((sprint, index) => {
    const center = margin.left + slot * index + slot / 2;
    const label = `${sprint.name}${sprint.board ? " · " + sprint.board : ""}`;
    const tip = `${label}: ${sprint.committed} tareas planificadas, ${sprint.done} terminadas (${sprint.percent} %)${sprint.closed ? "" : " · en curso"}`;
    canvas.append(rpBar(center - bar - 1, scaleY(sprint.committed), bar, scaleY(0) - scaleY(sprint.committed), rpInk.real, tip),
      rpBar(center + 1, scaleY(sprint.done), bar, scaleY(0) - scaleY(sprint.done), rpInk.done, tip),
      rpSvg("text", { x: center, y: scaleY(Math.max(sprint.committed, sprint.done)) - 6, "text-anchor": "middle", class: "rp-value" }, sprint.percent + " %"),
      rpTip(rpSvg("text", { x: center, y: height - 24, "text-anchor": "middle", class: "rp-label" }, rpCut(sprint.name, 14)), label),
      rpSvg("text", { x: center, y: height - 10, "text-anchor": "middle", class: "rp-axis" }, sprint.closed ? rpDate(sprint.end) : "en curso"));
  });
  canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: scaleY(0), y2: scaleY(0), stroke: rpInk.text }));
  return rpFigure("Tareas planificadas frente a terminadas por sprint", canvas,
    [[rpInk.real, "Planificadas en el sprint"], [rpInk.done, "Terminadas dentro del sprint"]], "El porcentaje sobre cada par es el cumplimiento del sprint.");
}

// Columnas del rendimiento semanal con su promedio.
function weeklyColumns(weeks) {
  const width = rpWidth();
  const height = 200;
  const margin = { top: 18, right: 10, bottom: 30, left: 36 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const max = Math.max(1, ...weeks.map((week) => week.done));
  const step = Math.max(1, Math.ceil(rpStep(max)));
  const top = Math.ceil(max / step) * step;
  const scaleY = (value) => margin.top + plotHeight - plotHeight * value / top;
  const canvas = rpCanvas(width, height, "Tareas terminadas por semana");
  for (let value = 0; value <= top; value += step) {
    const y = scaleY(value);
    canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, stroke: rpInk.grid }),
      rpSvg("text", { x: margin.left - 6, y: y + 4, "text-anchor": "end", class: "rp-axis" }, value));
  }
  const slot = plotWidth / weeks.length;
  const bar = Math.min(40, slot - 12);
  weeks.forEach((week, index) => {
    const center = margin.left + slot * index + slot / 2;
    const tip = `Semana del ${rpDate(week.start)} al ${rpDate(week.end)}: ${week.done} ${week.done === 1 ? "tarea terminada" : "tareas terminadas"}`;
    canvas.append(rpBar(center - bar / 2, scaleY(week.done), bar, scaleY(0) - scaleY(week.done), rpInk.done, tip),
      rpSvg("text", { x: center, y: height - 10, "text-anchor": "middle", class: "rp-axis" }, rpDate(week.end)));
    if (week.done) canvas.append(rpSvg("text", { x: center, y: scaleY(week.done) - 5, "text-anchor": "middle", class: "rp-value" }, week.done));
  });
  const average = weeks.reduce((sum, week) => sum + week.done, 0) / weeks.length;
  if (average > 0) {
    const y = scaleY(average);
    canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, stroke: rpInk.strong, "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
      rpSvg("text", { x: margin.left + 4, y: y - 5, class: "rp-value" }, "Promedio " + durationNumber.format(average)));
  }
  canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: scaleY(0), y2: scaleY(0), stroke: rpInk.text }));
  return rpFigure("Tareas terminadas por semana (últimas 8)", canvas,
    [[rpInk.done, "Terminadas en la semana"], [rpInk.strong, "Promedio de las 8 semanas", "dash"]]);
}

// Barras apiladas por responsable: a tiempo, vence pronto, vencida y bloqueada.
const loadParts = [["ontime", "A tiempo", rpInk.done], ["soon", "Vence en 7 días", rpInk.soon], ["late", "Vencida", rpInk.late], ["blocked", "Bloqueada", rpInk.blocked]];
function ownerBars(owners) {
  const width = rpWidth();
  const left = 150;
  const right = 120;
  const rowHeight = 30;
  const top = 6;
  const height = top + owners.length * rowHeight + 4;
  const plot = width - left - right;
  const max = Math.max(1, ...owners.map((owner) => owner.open));
  const canvas = rpCanvas(width, height, "Tareas abiertas por responsable según su situación");
  owners.forEach((owner, index) => {
    const y = top + index * rowHeight;
    canvas.append(rpTip(rpSvg("text", { x: left - 8, y: y + 17, "text-anchor": "end", class: "rp-label" }, rpCut(owner.name, 20)), owner.name));
    let x = left;
    for (const [key, label, color] of loadParts) {
      if (!owner[key]) continue;
      const size = plot * owner[key] / max;
      canvas.append(rpBar(x, y + 5, size - 2, 18, color, `${owner.name} · ${label}: ${owner[key]}`));
      if (size > 22) canvas.append(rpSvg("text", { x: x + (size - 2) / 2, y: y + 18, "text-anchor": "middle", class: key === "soon" ? "rp-in dark" : "rp-in" }, owner[key]));
      x += size;
    }
    const compliance = owner.compliance === null ? "sin cierres" : `cumple ${owner.compliance} %`;
    canvas.append(rpSvg("text", { x: x + 8, y: y + 18, class: "rp-value" }, `${owner.open} · ${compliance}`));
  });
  return rpFigure("Carga y cumplimiento por responsable", canvas, loadParts.map(([, label, color]) => [color, label]),
    "Cumple = tareas terminadas a tiempo ÷ tareas terminadas con fecha de vencimiento.");
}

// ---- Informe gerencial ----
function renderManagementReport(body, report, projects, totals, today) {
  const index = totals.index;
  const compliance = totals.measured ? Math.round(totals.onTime / totals.measured * 100) : null;
  const late = projects.filter((project) => project.scheduleLevel === "bad");
  const tone = !totals.total ? "info" : totals.level === "bad" || totals.blocks ? "bad" : totals.level === "warn" || totals.overdue || late.length ? "warn" : "ok";
  const sentence = !totals.total ? ["info", "○", "Sin tareas", "Crea tareas en los tableros para ver el informe."]
    : tone === "ok" ? ["ok", "✓", "Tareas al día", `Las tareas llevan el avance esperado según sus fechas; ${totals.percent} % terminadas.`]
      : [tone, tone === "bad" ? "✕" : "▲", tone === "bad" ? "Requiere decisión" : "Atención",
        [index !== null && index < 0.95 ? `las tareas llevan ${totals.earned} % de avance cuando deberían llevar ${totals.expected} %` : "",
          totals.overdue ? `${totals.overdue} ${totals.overdue === 1 ? "tarea vencida" : "tareas vencidas"}` : "",
          totals.blocks ? `${totals.blocks} ${totals.blocks === 1 ? "tarea bloqueada" : "tareas bloqueadas"}` : "",
          late.length ? `atraso concentrado en ${late.map((project) => project.name).join(", ")}` : ""].filter(Boolean).join("; ").replace(/^./, (letter) => letter.toUpperCase()) + "."];
  body.append(reportStatus(...sentence));
  body.append(rpKpis([
    ["Tareas terminadas", totals.percent + " %", `${totals.done} de ${totals.total} tareas`, ""],
    ["Índice de cumplimiento", index === null ? "—" : String(index).replace(".", ","), `avance real ÷ esperado de ${totals.dated} tareas con fecha`, toneFor(index, 0.95, 0.8)],
    ["Cumplimiento de plazos", rpPercent(compliance), totals.measured ? `${totals.onTime} de ${totals.measured} cerradas a tiempo` : "aún sin cierres con fecha", toneFor(compliance, 90, 75)],
    ["Vencidas", String(totals.overdue), "tareas abiertas con fecha pasada", totals.overdue ? "warn" : "ok"],
    ["Bloqueadas", String(totals.blocks), "tareas detenidas", totals.blocks ? "warn" : "ok"],
    ["Sin fecha", String(totals.total - totals.dated), "tareas que no se pueden medir", totals.total - totals.dated ? "warn" : ""]
  ]));
  const charts = element("div", "rp-grid");
  const rows = projects.filter((project) => project.total).map((project) => ({ name: project.name, execution: project.execution, level: project.scheduleLevel }));
  if (rows.length > 1) rows.unshift({ name: "Todas las tareas", total: true, level: totals.level,
    execution: { dated: totals.dated, expected: totals.expected, earned: totals.earned, expectedSum: totals.expected * totals.dated } });
  if (rows.length) charts.append(bulletChart(rows));
  if (totals.total) charts.append(compositionBar([
    { label: "Terminadas", value: totals.done, color: rpInk.done },
    { label: "En curso", value: totals.progress, color: rpInk.real },
    { label: "Sin iniciar", value: totals.pending, color: rpInk.pending }
  ], "Estado de las tareas", "Tareas terminadas, en curso y sin iniciar"));
  body.append(rpSection("Cumplimiento de las tareas", charts));
  body.append(reportHelp("¿Cómo leer el informe gerencial?", [
    "Responde: ¿las tareas avanzan al ritmo que exigen sus fechas y qué decisión se necesita? El tablero solo agrupa.",
    "Se cuentan las tareas de trabajo: las subtareas y las tareas sin subtareas. Una épica se mide por sus subtareas.",
    "Avance real de una tarea: 100 % si está terminada; si no, su lista de chequeo o el estado en que va. Avance esperado: 100 % si ya venció; si está entre su inicio y su vencimiento, la proporción de días transcurridos.",
    "Índice de cumplimiento = suma del avance real ÷ suma del avance esperado. 0,95 o más: al día; 0,80–0,94: leve atraso; menos de 0,80: atrasado.",
    "Cumplimiento de plazos = tareas terminadas a tiempo ÷ tareas terminadas que tenían vencimiento."
  ], "Las tareas sin fecha de vencimiento no entran en el índice: asígnales fecha para medirlas."));

  const lateTasks = projects.flatMap((project) => project.lateTasks.map((task) => ({ ...task, board: project.name }))).sort((a, b) => b.delay - a.delay);
  body.append(rpSection("Tareas vencidas", lateTasks.length ? reportTable([["Tarea"], ["Responsables"], ["Estado"], ["Venció"], ["Atraso", "num"]],
    lateTasks.slice(0, 40).map((task) => {
      const row = element("tr");
      const title = element("th", "", task.title);
      title.scope = "row";
      title.append(element("small", "report-sub", task.board + (task.parent ? " · subtarea de " + task.parent : "")));
      row.append(title, cell("td", task.owner || "Sin responsable"), cell("td", task.stage), cell("td", rpDate(task.due), "warn"), cell("td", task.delay + " d", "num warn"));
      return row;
    }), "Ordenadas por días de atraso.") : element("p", "report-empty", "No hay tareas vencidas.")));

  const blocks = projects.flatMap((project) => project.blocks.map((block) => ({ ...block, project: project.name })));
  body.append(rpSection("Tareas bloqueadas", blocks.length ? reportTable([["Tarea"], ["Motivo del bloqueo"], ["Responsables"], ["Estado"], ["Vencimiento"]],
    blocks.map((block) => {
      const row = element("tr");
      const title = element("th", "", block.title);
      title.scope = "row";
      title.append(element("small", "report-sub", block.project + (block.parent ? " · subtarea de " + block.parent : "")));
      row.append(title, cell("td", block.reason), cell("td", block.owner || "Sin responsable"), cell("td", block.stage),
        cell("td", rpDate(block.due), block.due && block.due < today ? "warn" : ""));
      return row;
    }), "Tareas abiertas con un motivo de bloqueo registrado.") : element("p", "report-empty", "No hay tareas bloqueadas.")));

  const groupRows = projects.map((project) => {
    const row = element("tr");
    const name = element("th", "", project.name);
    name.scope = "row";
    if (project.sprint) name.append(element("small", "report-sub", "Sprint activo: " + project.sprint));
    const progress = element("td");
    progress.append(rpMeter(project.percent));
    const schedule = element("td");
    schedule.append(rpLevel(project.scheduleLevel));
    if (project.scheduleIndex !== null) schedule.append(element("small", "report-sub", "Índice " + String(project.scheduleIndex).replace(".", ",")));
    row.append(name, progress, schedule, cell("td", rpPercent(project.compliance.percent), "num"),
      cell("td", project.total, "num"), cell("td", project.pending, "num"), cell("td", project.progress, "num"), cell("td", project.done, "num"),
      cell("td", project.overdue, "num" + (project.overdue ? " warn" : "")), cell("td", project.blocks.length, "num" + (project.blocks.length ? " warn" : "")));
    return row;
  });
  const status = rpSection("Tareas agrupadas por tablero",
    reportTable([["Tablero"], ["Terminadas"], ["Cumplimiento"], ["Plazos", "num"], ["Tareas", "num"], ["Sin iniciar", "num"], ["En curso", "num"], ["Terminadas", "num"], ["Vencidas", "num"], ["Bloqueadas", "num"]],
      groupRows, "Indicadores calculados con las tareas de cada tablero. Plazos: % de tareas terminadas a tiempo."));
  const detail = element("div", "report-stages");
  for (const project of projects) {
    if (!project.total) continue;
    const line = element("p");
    line.append(element("strong", "", project.name + ": "), project.stages.map((stage) => `${stage.name} ${stage.count}`).join(" · "));
    detail.append(line);
  }
  if (detail.childElementCount) status.append(element("h4", "", "Tareas por estado"), detail);
  body.append(status);
}

// ---- Informe estratégico ----
function renderStrategicReport(body, data) {
  const trend = data.before ? Math.round((data.recent - data.before) / data.before * 100) : null;
  const trendText = trend === null ? (data.recent ? "sin datos previos" : "sin cierres") : `${trend >= 0 ? "↑" : "↓"} ${Math.abs(trend)} % frente a las 4 anteriores`;
  const reliability = data.reliability;
  const tone = reliability === null ? "info" : toneFor(reliability, 85, 70);
  const late = data.items.filter((item) => item.late);
  const sentence = reliability === null
    ? ["info", "○", "Sin sprints cerrados", "Cuando cierre el primer sprint con tareas se medirá cuánto de lo planificado se cumple."]
    : [tone, tone === "ok" ? "✓" : tone === "warn" ? "▲" : "✕", tone === "ok" ? "Compromisos confiables" : tone === "warn" ? "Confiabilidad media" : "Compromisos incumplidos",
      `En promedio se terminó el ${reliability} % de las tareas planificadas por sprint` + (late.length ? `; ${late.length} ${late.length === 1 ? "épica o entrega vencida" : "épicas o entregas vencidas"}.` : ".")];
  body.append(reportStatus(...sentence));
  body.append(rpKpis([
    ["Cumplimiento de sprints", rpPercent(reliability), "tareas terminadas ÷ planificadas (sprints cerrados)", toneFor(reliability, 85, 70)],
    ["Tareas por sprint", data.velocity === null ? "—" : durationNumber.format(data.velocity), data.pointsVelocity ? `≈ ${durationNumber.format(data.pointsVelocity)} puntos por sprint` : "promedio de tareas terminadas", ""],
    ["Épicas completadas", `${data.epicsDone} de ${data.epics.length}`, "todas sus subtareas terminadas", data.epics.length && data.epicsDone === data.epics.length ? "ok" : ""],
    ["Entregas completadas", `${data.deliveriesDone} de ${data.deliveries.length}`, "lista de chequeo completa", data.deliveries.length && data.deliveriesDone === data.deliveries.length ? "ok" : ""],
    ["Rendimiento 4 semanas", String(data.recent), trendText, trend === null ? "" : trend >= 0 ? "ok" : "warn"],
    ["Hitos vencidos", String(late.length), "épicas o entregas con fecha pasada", late.length ? "warn" : "ok"]
  ]));
  const charts = element("div", "rp-grid");
  charts.append(data.sprints.length ? sprintColumns(data.sprints) : element("p", "chart-note", "Aún no hay sprints con trabajo registrado."));
  charts.append(weeklyColumns(data.weeks));
  body.append(rpSection("Cumplimiento de compromisos y tendencia", charts));
  body.append(reportHelp("¿Cómo leer el informe estratégico?", [
    "Responde: ¿el equipo cumple lo que promete en cada sprint y avanza hacia sus objetivos (épicas y entregas)?",
    "Cumplimiento de sprints = tareas terminadas dentro del sprint ÷ tareas planificadas en él, promediado en los sprints cerrados. 85 % o más es una planificación confiable.",
    "Tareas por sprint = cuántas tareas cierra el equipo en un sprint; úsalo para planear el siguiente. Se cuentan subtareas, no las épicas que las agrupan.",
    "Rendimiento semanal = tareas cerradas cada semana; la línea punteada es el promedio. Una caída sostenida anticipa retrasos."
  ], "Solo cuentan las tareas asignadas a un sprint (Planificación › Sprint en el editor)."));
  const rows = data.items.sort((a, b) => (a.percent === 100) - (b.percent === 100) || (a.due || "9999").localeCompare(b.due || "9999")).map((item) => {
    const row = element("tr");
    const title = element("th", "", item.title);
    title.scope = "row";
    title.append(element("small", "report-sub", item.board));
    const progress = element("td");
    progress.append(rpMeter(item.percent));
    if (item.detail) progress.append(element("small", "report-sub", (item.kind === "epic" ? "Subtareas " : "Chequeo ") + item.detail));
    const state = element("td");
    const [tone, text] = item.percent === 100 ? ["ok", "✓ Completada"] : item.done ? ["warn", "▲ Cerrada con pendientes"]
      : item.late ? ["bad", "✕ Vencida"] : item.due ? ["info", "● En curso"] : ["none", "○ Sin fecha"];
    state.append(element("span", "rp-level " + tone, text));
    row.append(title, cell("td", item.kind === "epic" ? "Épica" : "Entrega"), progress, state, cell("td", item.sprint || "—"), cell("td", rpDate(item.due), item.late ? "warn" : ""));
    return row;
  });
  body.append(rpSection("Épicas y entregas", rows.length ? reportTable([["Objetivo"], ["Tipo"], ["Avance"], ["Situación"], ["Sprint"], ["Vencimiento"]], rows,
    "Épicas: avance por subtareas terminadas. Entregas: avance por lista de chequeo.") : element("p", "chart-note", "No hay tareas marcadas como Épica o Entrega (Relaciones, en el editor de tareas).")));
  if (data.sprints.length) {
    body.append(rpSection("Detalle por sprint", reportTable([["Sprint"], ["Tablero"], ["Periodo"], ["Planificadas", "num"], ["Terminadas", "num"], ["Puntos", "num"], ["Cumplimiento", "num"]],
      data.sprints.map((sprint) => {
        const row = element("tr");
        row.append(cell("td", sprint.name + (sprint.closed ? "" : " (en curso)")), cell("td", sprint.board), cell("td", `${rpDate(sprint.start)} – ${rpDate(sprint.end)}`),
          cell("td", sprint.committed, "num"), cell("td", sprint.done, "num"), cell("td", durationNumber.format(sprint.points), "num"),
          cell("td", sprint.percent + " %", "num" + (sprint.closed && sprint.percent < 70 ? " warn" : "")));
        return row;
      }), "Últimos 8 sprints con trabajo registrado.")));
  }
}

// ---- Informe operativo ----
const stateLabels = { blocked: "Bloqueada", late: "Vencida", soon: "Vence pronto", ontime: "A tiempo" };
function renderOperationalReport(body, data, today) {
  const tone = !data.open ? "ok" : data.blocked || data.late ? "bad" : data.soon ? "warn" : "ok";
  const parts = [data.late ? `${data.late} ${data.late === 1 ? "tarea vencida" : "tareas vencidas"}` : "", data.blocked ? `${data.blocked} ${data.blocked === 1 ? "bloqueada" : "bloqueadas"}` : "",
    data.soon ? `${data.soon} ${data.soon === 1 ? "vence" : "vencen"} en los próximos 7 días` : ""].filter(Boolean);
  body.append(reportStatus(tone, tone === "ok" ? "✓" : tone === "warn" ? "▲" : "✕", tone === "ok" ? "Operación al día" : tone === "warn" ? "Vencimientos cercanos" : "Atender hoy",
    data.open ? (parts.length ? parts.join("; ") + "." : `${data.open} tareas abiertas, todas dentro de plazo.`) : "No hay tareas abiertas."));
  body.append(rpKpis([
    ["Tareas abiertas", String(data.open), "sin terminar (subtareas incluidas)", ""],
    ["Vencidas", String(data.late), "fecha de vencimiento pasada", data.late ? "warn" : "ok"],
    ["Vencen en 7 días", String(data.soon), "hasta el " + rpDate(addDays(today, 7)), data.soon ? "warn" : ""],
    ["Bloqueadas", String(data.blocked), "con motivo de bloqueo", data.blocked ? "warn" : "ok"],
    ["Cumplimiento del equipo", rpPercent(data.compliance), data.measured ? `de ${data.measured} cerradas con fecha` : "aún sin cierres con fecha", toneFor(data.compliance, 90, 75)],
    ["Terminadas en 7 días", String(data.finishedWeek), "cierres de la última semana", ""]
  ]));
  const people = data.owners.filter((owner) => owner.open);
  body.append(rpSection("Carga del equipo", people.length ? ownerBars(people) : element("p", "report-empty", "Nadie tiene tareas abiertas.")));
  body.append(reportHelp("¿Cómo leer el informe operativo?", [
    "Responde: ¿qué hay que hacer esta semana, quién está sobrecargado y qué está detenido?",
    "Cada barra suma las tareas abiertas de una persona, separadas por situación: a tiempo, vence en 7 días, vencida o bloqueada. Una tarea con varios responsables cuenta para cada uno.",
    "Cumple = tareas terminadas a tiempo ÷ tareas terminadas con fecha. Por debajo de 75 % conviene revisar la carga o las estimaciones.",
    "La lista de pendientes está en orden de urgencia: primero bloqueadas, luego vencidas, después las que vencen pronto."
  ]));
  const rows = data.pending.slice(0, 60).map((item) => {
    const row = element("tr");
    const title = element("th", "", item.title);
    title.scope = "row";
    title.append(element("small", "report-sub", item.board + (item.parent ? " · subtarea de " + item.parent : "")));
    if (item.blocked) title.append(element("small", "report-sub", "Bloqueo: " + item.blocked));
    const state = element("td");
    state.append(element("span", "rp-level " + { blocked: "bad", late: "bad", soon: "warn", ontime: "ok" }[item.state],
      `${{ blocked: "■", late: "✕", soon: "▲", ontime: "✓" }[item.state]} ${stateLabels[item.state]}`));
    row.append(title, state, cell("td", item.owners || "Sin responsable"), cell("td", item.stage), cell("td", rpDate(item.due), item.delay ? "warn" : ""),
      cell("td", item.delay ? item.delay + " d" : "—", "num" + (item.delay ? " warn" : "")));
    return row;
  });
  body.append(rpSection("Tareas pendientes", rows.length ? reportTable([["Tarea"], ["Situación"], ["Responsables"], ["Estado"], ["Vence"], ["Atraso", "num"]], rows,
    data.pending.length > 60 ? `Se muestran las 60 más urgentes de ${data.pending.length}.` : "Ordenadas por urgencia.") : element("p", "report-empty", "No hay tareas pendientes.")));
}
function addDays(day, count) {
  const date = new Date(day + "T00:00:00");
  date.setDate(date.getDate() + count);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

// ---- src/icons.js ----
// Galería de iconos de Pulso: iconos de Lucide (https://lucide.dev), lucide-static v1.89.0.
// Se dibujan en blanco sobre un fondo oscuro. Licencia de Lucide:
// ISC License
//
// Copyright (c) 2026 Lucide Icons and Contributors
//
// Permission to use, copy, modify, and/or distribute this software for any
// purpose with or without fee is hereby granted, provided that the above
// copyright notice and this permission notice appear in all copies.
//
// THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
// WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
// MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
// ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
// WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
// ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
// OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
//
// ---
//
// The following Lucide icons are derived from the Feather project:
//
// airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out
//
// The MIT License (MIT) (for the icons listed above)
//
// Copyright (c) 2013-present Cole Bemis
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

const iconGallery = [
{
"id": "activity",
"label": "Pulso",
"body": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\"/>"
},
{
"id": "layout-dashboard",
"label": "Panel",
"body": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>"
},
{
"id": "kanban",
"label": "Tablero",
"body": "<path d=\"M5 3v14\"/><path d=\"M12 3v8\"/><path d=\"M19 3v18\"/>"
},
{
"id": "list-checks",
"label": "Lista",
"body": "<path d=\"M13 5h8\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"m3 17 2 2 4-4\"/><path d=\"m3 7 2 2 4-4\"/>"
},
{
"id": "circle-check",
"label": "Hecho",
"body": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16 9-5.5 5.5L8 12\"/>"
},
{
"id": "target",
"label": "Objetivo",
"body": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>"
},
{
"id": "rocket",
"label": "Lanzamiento",
"body": "<path d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/><path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09\"/><path d=\"M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05\"/>"
},
{
"id": "briefcase",
"label": "Trabajo",
"body": "<path d=\"M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/><rect width=\"20\" height=\"14\" x=\"2\" y=\"6\" rx=\"2\"/>"
},
{
"id": "building-2",
"label": "Edificio",
"body": "<path d=\"M10 12h4\"/><path d=\"M10 8h4\"/><path d=\"M14 21v-3a2 2 0 0 0-4 0v3\"/><path d=\"M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2\"/><path d=\"M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16\"/>"
},
{
"id": "hammer",
"label": "Obra",
"body": "<path d=\"m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9\"/><path d=\"m18 15 4-4\"/><path d=\"m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5\"/>"
},
{
"id": "compass",
"label": "Rumbo",
"body": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z\"/>"
},
{
"id": "calendar-check",
"label": "Calendario",
"body": "<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"m9 15 2 2 4-4\"/>"
},
{
"id": "clock",
"label": "Tiempo",
"body": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>"
},
{
"id": "zap",
"label": "Energía",
"body": "<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\"/>"
},
{
"id": "flag",
"label": "Hito",
"body": "<path d=\"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528\"/>"
},
{
"id": "layers",
"label": "Capas",
"body": "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>"
},
{
"id": "chart-no-axes-column",
"label": "Gráfico",
"body": "<path d=\"M5 21v-6\"/><path d=\"M12 21V3\"/><path d=\"M19 21V9\"/>"
},
{
"id": "trending-up",
"label": "Crecimiento",
"body": "<path d=\"M16 7h6v6\"/><path d=\"m22 7-8.5 8.5-5-5L2 17\"/>"
},
{
"id": "sparkles",
"label": "Ideas",
"body": "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>"
},
{
"id": "star",
"label": "Estrella",
"body": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z\"/>"
},
{
"id": "gem",
"label": "Gema",
"body": "<path d=\"M10.5 3 8 9l4 13 4-13-2.5-6\"/><path d=\"M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z\"/><path d=\"M2 9h20\"/>"
},
{
"id": "leaf",
"label": "Hoja",
"body": "<path d=\"M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20\"/><path d=\"M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13\"/>"
},
{
"id": "mountain",
"label": "Montaña",
"body": "<path d=\"m8 3 4 8 5-5 5 15H2z\"/>"
},
{
"id": "users",
"label": "Equipo",
"body": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><path d=\"M16 3.128a4 4 0 0 1 0 7.744\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>"
},
{
"id": "music",
"label": "Nota musical",
"body": "<path d=\"M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19\"/><circle cx=\"18\" cy=\"16\" r=\"3\"/><circle cx=\"6\" cy=\"19\" r=\"3\"/>"
},
{
"id": "sliders-vertical",
"label": "Ecualizador",
"body": "<path d=\"M10 8h4\"/><path d=\"M12 21v-9\"/><path d=\"M12 8V3\"/><path d=\"M17 16h4\"/><path d=\"M19 12V3\"/><path d=\"M19 21v-5\"/><path d=\"M3 14h4\"/><path d=\"M5 10V3\"/><path d=\"M5 21v-7\"/>"
},
{
"id": "lightbulb",
"label": "Bombilla",
"body": "<path d=\"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5\"/><path d=\"M9 18h6\"/><path d=\"M10 22h4\"/>"
},
{
"id": "puzzle",
"label": "Rompecabezas",
"body": "<path d=\"M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z\"/>"
}
];

// Iconos de versiones anteriores de Pulso.
const legacyIcons = { wave: "activity", note: "music", equalizer: "sliders-vertical" };

const iconBackgrounds = [
  ["#181b2c", "Azul noche"], ["#0e3b2e", "Verde bosque"], ["#1d3557", "Azul marino"], ["#3b1f4a", "Ciruela"],
  ["#4a1d24", "Vino"], ["#2b2b2b", "Grafito"], ["#123c46", "Petróleo"], ["#3d2b1f", "Café"]
];

function iconSvg(id, background = "#181b2c") {
  const name = legacyIcons[id] ?? id;
  const icon = iconGallery.find((item) => item.id === name) ?? iconGallery[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${background}"/>` +
    `<g transform="translate(5 5) scale(.9167)" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon.body}</g></svg>`;
}

// ---- src/sync.js ----
// Guardar datos: archivo .json vinculado en el equipo (también en la carpeta de Google Drive para escritorio).
// La configuración de guardado vive en localStorage (por navegador), no dentro de los datos.

const syncKey = "pulso.sync";

function syncState() {
  try {
    return { ...JSON.parse(localStorage.getItem(syncKey) || "{}") };
  } catch {
    return {};
  }
}

function updateSyncState(patch) {
  const next = { ...syncState(), ...patch };
  try {
    localStorage.setItem(syncKey, JSON.stringify(next));
  } catch {
    // Sin localStorage el guardado sigue funcionando; solo no se recuerda la configuración.
  }
  return next;
}

// ---- Archivo en el equipo ----

const canLinkFile = typeof window.showSaveFilePicker === "function";

const canPickFolder = typeof window.showDirectoryPicker === "function";

// startIn: carpeta o archivo donde abre la ventana (la ubicación actual de los datos).
function pickSaveFile(startIn) {
  return window.showSaveFilePicker({
    id: "pulso-datos",
    ...(startIn ? { startIn } : {}),
    suggestedName: "pulso-datos.json",
    types: [{ description: "Datos de Pulso (JSON)", accept: { "application/json": [".json"] } }]
  });
}

async function writeFileHandle(handle, text) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

async function filePermission(handle, ask = false) {
  const options = { mode: "readwrite" };
  if (await handle.queryPermission?.(options) === "granted") return true;
  if (!ask || !handle.requestPermission) return false;
  return (await handle.requestPermission(options)) === "granted";
}

function pickFolder(startIn) {
  return window.showDirectoryPicker({ id: "pulso-carpeta", mode: "readwrite", ...(startIn ? { startIn } : {}) });
}

async function folderHasFile(folder, name) {
  try {
    await folder.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

// ---- src/richtext.js ----
// Editor de texto con formato para la descripción de las tareas (negrita, listas, títulos, enlaces…).

// Etiquetas permitidas y su equivalente limpio. Las demás se quitan y se conserva su texto.
const richTags = {
  B: "strong", STRONG: "strong", I: "em", EM: "em", U: "u", S: "s", STRIKE: "s", DEL: "s",
  P: "p", DIV: "p", BR: "br", UL: "ul", OL: "ol", LI: "li", H1: "h3", H2: "h3", H3: "h3", H4: "h4", H5: "h4", H6: "h4",
  BLOCKQUOTE: "blockquote", PRE: "pre", CODE: "code", A: "a"
};
const droppedTags = new Set(["SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "NOSCRIPT", "SVG", "MATH", "META", "LINK", "TITLE", "HEAD", "IMG", "VIDEO", "AUDIO", "CANVAS", "INPUT", "BUTTON", "SELECT", "TEXTAREA"]);

function sanitizeRichText(html) {
  const source = new DOMParser().parseFromString(`<body>${html ?? ""}</body>`, "text/html").body;
  const output = document.createElement("div");
  const copy = (from, to) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) { to.append(node.textContent); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE || droppedTags.has(node.tagName)) continue;
      let name = richTags[node.tagName];
      // Google Docs envuelve todo lo pegado en <b style="font-weight:normal">.
      if (name === "strong" && /font-weight:\s*(normal|400)/i.test(node.getAttribute("style") ?? "")) name = undefined;
      if (!name) { copy(node, to); continue; }
      const clean = document.createElement(name);
      if (name === "a") {
        const href = (node.getAttribute("href") ?? "").trim();
        if (!/^(https?:|mailto:)/i.test(href)) { copy(node, to); continue; }
        clean.setAttribute("href", href);
        clean.setAttribute("target", "_blank");
        clean.setAttribute("rel", "noopener noreferrer");
      }
      copy(node, clean);
      to.append(clean);
    }
  };
  copy(source, output);
  // Un párrafo vacío conserva su línea al volver a abrir la tarea.
  for (const block of output.querySelectorAll("p,h3,h4,li")) if (!block.childNodes.length) block.append(document.createElement("br"));
  return output.innerHTML;
}

function plainToHtml(text) {
  const holder = document.createElement("div");
  for (const [index, line] of String(text ?? "").split(/\r?\n/).entries()) {
    if (index) holder.append(document.createElement("br"));
    holder.append(line);
  }
  return holder.innerHTML;
}

// HTML seguro para mostrar una descripción, sea antigua (texto plano) o con formato.
function descriptionHtml(value) {
  return isRichText(value) ? sanitizeRichText(value) : plainToHtml(value);
}

const richCommands = [
  { cmd: "bold", label: "B", title: "Negrita (Ctrl+B)", style: "font-weight:700" },
  { cmd: "italic", label: "I", title: "Cursiva (Ctrl+I)", style: "font-style:italic" },
  { cmd: "underline", label: "U", title: "Subrayado (Ctrl+U)", style: "text-decoration:underline" },
  { cmd: "strikeThrough", label: "S", title: "Tachado", style: "text-decoration:line-through" },
  { sep: true },
  { cmd: "formatBlock", value: "h3", label: "T", title: "Título", style: "font-weight:700" },
  { cmd: "formatBlock", value: "p", label: "¶", title: "Texto normal" },
  { cmd: "formatBlock", value: "blockquote", label: "❝", title: "Cita" },
  { sep: true },
  { cmd: "insertUnorderedList", label: "•≡", title: "Lista con viñetas" },
  { cmd: "insertOrderedList", label: "1≡", title: "Lista numerada" },
  { cmd: "outdent", label: "⇤", title: "Reducir sangría" },
  { cmd: "indent", label: "⇥", title: "Aumentar sangría" },
  { sep: true },
  { cmd: "createLink", label: "🔗", title: "Insertar enlace" },
  { cmd: "unlink", label: "⛓̸", title: "Quitar enlace" },
  { cmd: "removeFormat", label: "Tx", title: "Quitar formato", style: "text-decoration:line-through" },
  { sep: true },
  { cmd: "undo", label: "↶", title: "Deshacer (Ctrl+Z)" },
  { cmd: "redo", label: "↷", title: "Rehacer (Ctrl+Y)" }
];
const stateCommands = new Set(["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"]);

// Conecta la barra de herramientas y el área editable con el campo oculto del formulario.
function setupRichEditor({ editor, toolbar, field }) {
  const sync = () => {
    const html = editor.textContent.trim() || editor.querySelector("li") ? sanitizeRichText(editor.innerHTML) : "";
    field.value = html;
  };
  const refresh = () => {
    for (const control of toolbar.querySelectorAll("[data-cmd]")) {
      if (!stateCommands.has(control.dataset.cmd)) continue;
      let active = false;
      try { active = editor.contains(document.getSelection()?.anchorNode) && document.queryCommandState(control.dataset.cmd); } catch { active = false; }
      control.setAttribute("aria-pressed", String(active));
    }
  };
  const run = (cmd, value) => {
    editor.focus();
    if (cmd === "createLink") {
      const selected = document.getSelection()?.toString().trim();
      const address = window.prompt("Dirección del enlace (https://…)", /^https?:\/\//i.test(selected ?? "") ? selected : "https://");
      if (!address || !/^(https?:\/\/|mailto:)\S+/i.test(address.trim())) return;
      if (!selected) document.execCommand("insertText", false, address.trim());
      if (!selected) {
        const range = document.getSelection().getRangeAt(0);
        range.setStart(range.endContainer, Math.max(0, range.endOffset - address.trim().length));
      }
      document.execCommand("createLink", false, address.trim());
      for (const link of editor.querySelectorAll("a")) { link.target = "_blank"; link.rel = "noopener noreferrer"; }
    } else if (cmd === "formatBlock") {
      document.execCommand("formatBlock", false, `<${value}>`);
    } else {
      document.execCommand(cmd, false, value ?? null);
    }
    sync();
    refresh();
  };

  toolbar.replaceChildren(...richCommands.map((item) => {
    if (item.sep) {
      const sep = document.createElement("span");
      sep.className = "rich-sep";
      sep.setAttribute("aria-hidden", "true");
      return sep;
    }
    const control = document.createElement("button");
    control.type = "button";
    control.className = "quiet rich-btn";
    control.dataset.cmd = item.cmd;
    if (item.value) control.dataset.value = item.value;
    control.textContent = item.label;
    control.title = item.title;
    control.setAttribute("aria-label", item.title);
    if (item.style) control.style.cssText = item.style;
    if (stateCommands.has(item.cmd)) control.setAttribute("aria-pressed", "false");
    return control;
  }));
  // mousedown evita que el botón robe la selección del texto.
  toolbar.addEventListener("mousedown", (event) => { if (event.target.closest("[data-cmd]")) event.preventDefault(); });
  toolbar.addEventListener("click", (event) => {
    const control = event.target.closest("[data-cmd]");
    if (control) run(control.dataset.cmd, control.dataset.value);
  });
  editor.addEventListener("input", sync);
  editor.addEventListener("keyup", refresh);
  editor.addEventListener("mouseup", refresh);
  editor.addEventListener("focus", () => { try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* sin soporte */ } });
  editor.addEventListener("paste", (event) => {
    const data = event.clipboardData;
    if (!data) return;
    event.preventDefault();
    const html = data.getData("text/html");
    const content = html ? sanitizeRichText(html) : plainToHtml(data.getData("text/plain"));
    document.execCommand("insertHTML", false, content);
    sync();
  });
  // Los enlaces se abren con Ctrl/Cmd + clic, como en los editores de texto.
  editor.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (link && (event.ctrlKey || event.metaKey)) { event.preventDefault(); window.open(link.href, "_blank", "noopener"); }
  });
  return {
    set(value) {
      editor.innerHTML = value ? descriptionHtml(value) : "";
      sync();
      refresh();
    }
  };
}

// ---- src/app.js ----
// Interfaz principal de Pulso: estado de la sesión, tablero, diálogos y eventos.
const daysUntil = (from, to) => Math.max(0, Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000));
const shortDay = (value) => dateFormat.format(new Date(value + "T00:00:00"));
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const taskDialog = get("task-dialog");
const settingsDialog = get("settings-dialog");
const settingsForm = get("settings-form");
const appSettings = () => workspace?.settings ?? defaultSettings;
const taskForm = get("task-form");
const descriptionEditor = setupRichEditor({ editor: get("description-editor"), toolbar: get("description-toolbar"), field: taskForm.elements.description });
const boardDialog = get("board-dialog");
const boardForm = get("board-form");
const dashboardForm = get("dashboard-form");
function appIconSource(name, background = appSettings().iconBg) {
  return "data:image/svg+xml," + encodeURIComponent(iconSvg(name, background || "#181b2c"));
}








let workspace;
let storage;
let saveError = false;
let persistenceRequested = false;
const channel = "BroadcastChannel" in window ? new BroadcastChannel("pulso") : null;






let saving = Promise.resolve();
function persist(data) {
  const text = JSON.stringify(data);
  saving = saving.then(() => storage.save(text)).then(() => {
    if (saveError) get("status").textContent = "";
    saveError = false;
    channel?.postMessage(text);
    checkStorage(text.length);
    scheduleAutosave();
  }, () => {
    saveError = true;
    get("status").textContent = "No se pudo guardar el último cambio. Descarga una copia de los tableros y revisa el espacio del navegador.";
  });
  if (!persistenceRequested) {
    persistenceRequested = true;
    navigator.storage?.persist?.().catch(() => {});
  }
  return saving;
}

async function checkStorage(dataSize) {
  const label = get("local");
  let text = `Guardado en este navegador · ${formatBytes(dataSize)}`;
  let warning = "";
  if (storage.kind === "localstorage") {
    if (dataSize * 2 > 4 * 1024 * 1024) warning = "Los datos se acercan al límite del navegador (unos 5 MB). Descarga una copia de los tableros.";
  } else {
    const estimate = await navigator.storage?.estimate?.().catch(() => null);
    if (estimate?.quota && estimate.usage / estimate.quota > 0.8) {
      warning = `El espacio del navegador para Pulso está al ${Math.round(estimate.usage / estimate.quota * 100)} %. Descarga una copia de los tableros.`;
    }
  }
  const backups = { ...appSettings().backups, lastExport: lastBackupDay() };
  const reminder = Number(backups.reminderDays ?? 0);
  if (!warning && reminder > 0) {
    const today = localDate(new Date());
    const due = !backups.lastExport || daysUntil(backups.lastExport, today) >= reminder;
    if (due) {
      text += " · Copia pendiente";
      warning = backups.lastExport ? `Han pasado ${daysUntil(backups.lastExport, today)} días desde la última copia. Usa «Guardar datos» en el menú lateral.`
        : "Aún no has guardado una copia de los tableros. Usa «Guardar datos» en el menú lateral.";
      label.textContent = text;
      label.classList.add("local-warning");
      label.title = warning;
      return;
    }
  }
  label.textContent = text + syncSummary();
  label.classList.toggle("local-warning", Boolean(warning));
  label.title = warning;
  if (warning && !saveError) get("status").textContent = warning;
}

async function start() {
  const main = document.querySelector("main");
  main.inert = true;
  try {
    storage = await openStorage();
    let saved = await storage.load();
    let migrated = false;
    if (saved == null && storage.kind === "indexeddb") {
      saved = localStorage.getItem(storageKey);
      migrated = saved != null;
    }
    workspace = saved ? JSON.parse(saved) : initialWorkspace();
    if (workspace.version !== 1 || !workspace.boards.some((board) => board.id === workspace.activeId)) {
      throw new Error("Formato desconocido");
    }
    if (prepareWorkspace(workspace) || !saved || migrated) await storage.save(JSON.stringify(workspace));
    main.inert = false;
    checkStorage(JSON.stringify(workspace).length);
    restoreFileLink();
  } catch {
    workspace = initialWorkspace();
    get("status").textContent = "Pulso no pudo abrir los datos guardados. Revisa los permisos del navegador y recarga la página, o importa una copia.";
    document.querySelector("header").after(get("status"));
  }
  render();
}

let activeStage = "todo";
let editingTask;
let renamingBoard;
let stageDrafts = [];
let removedStages = [];
const currentBoard = () => workspace.boards.find((board) => board.id === workspace.activeId);

function commit(update) {
  let next;
  try {
    const now = new Date().toISOString();
    next = structuredClone(workspace);
    observeHistory(next, now);
    prepareSprints(next);
    prepareSettings(next);
    update(next);
    shareSprints(next);
    shareOwners(next);
    prepareSettings(next);
    recordSprintWork(next, now);
  } catch {
    get("status").textContent = "No se guardó el cambio porque los datos cambiaron. Recarga la página e inténtalo de nuevo.";
    return false;
  }
  workspace = next;
  if (!saveError) get("status").textContent = "";
  persist(workspace);
  return true;
}


function moveTask(boardId, taskId, stageId, beforeId = null, focus = false) {
  let moved;
  let stage;
  let changedStage;
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    moved = board?.tasks.find((item) => item.id === taskId);
    stage = board && boardStages(board).find((item) => item.id === stageId);
    if (!moved || !stage) throw new Error("La tarea o el estado ya no existe");
    changedStage = moved.stage !== stage.id;
    recordStage(moved, stage.id, boardStages(board), moved.history);
    if (beforeId !== taskId) placeTask(board, taskId, beforeId);
  })) return;
  activeStage = stage.id;
  render();
  get("move-status").textContent = changedStage ? `«${moved.title}» se movió a «${stage.name}».` : `«${moved.title}» cambió de posición en «${stage.name}».`;
  if (focus) document.querySelector(`.task-tile[data-task-id="${CSS.escape(taskId)}"] .drag-handle`)?.focus();
}

function enableDrag(handle, tile, { title, stageId, boardId, onDrop, onTap, reorder = false, mouseOnly = false }) {
  let gesture;
  let suppressClick = false;

  function clearMarkers() {
    gesture?.target?.classList.remove("drop-target");
    gesture?.marker?.classList.remove("drop-before", "drop-after");
  }

  function placeGhost(event) {
    gesture.ghost.style.transform = `translate(${event.clientX + 12}px, ${event.clientY + 12}px)`;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const target = under?.closest("[data-drop-stage]");
    clearMarkers();
    gesture.target = reorder ? target : (target?.dataset.dropStage !== stageId ? target : null);
    gesture.before = null;
    gesture.marker = null;
    if (reorder && target?.classList.contains("column")) {
      const over = under.closest(".task-tile[data-task-id]");
      if (over && over !== tile) {
        const box = over.getBoundingClientRect();
        const upper = event.clientY < box.top + box.height / 2;
        let next = upper ? over : over.nextElementSibling;
        if (next === tile) next = next.nextElementSibling;
        gesture.before = next?.dataset?.taskId ?? null;
        gesture.marker = over;
        over.classList.add(upper ? "drop-before" : "drop-after");
      } else if (target.dataset.dropStage === stageId && !over) {
        gesture.before = null;
      } else if (over === tile) {
        gesture.target = null;
      }
    }
    gesture.target?.classList.add("drop-target");
  }

  function panStages() {
    const event = gesture.position;
    const strip = get("stages");
    const bounds = strip.getBoundingClientRect();
    if (event.clientY >= bounds.top && event.clientY <= bounds.bottom &&
        event.clientX >= bounds.left && event.clientX <= bounds.right) {
      const edge = 30;
      if (event.clientX < bounds.left + edge) strip.scrollLeft -= 7;
      else if (event.clientX > bounds.right - edge) strip.scrollLeft += 7;
      placeGhost(event);
    }
    const columns = get("columns");
    const area = columns.getBoundingClientRect();
    if (columns.scrollWidth > columns.clientWidth && event.clientY >= area.top && event.clientY <= area.bottom) {
      if (event.clientX < area.left + 40) columns.scrollLeft -= 10;
      else if (event.clientX > area.right - 40) columns.scrollLeft += 10;
    }
    gesture.frame = requestAnimationFrame(panStages);
  }

  function finish(event, drop = false) {
    if (gesture?.pointer !== event.pointerId) return;
    if (drop && gesture.ghost) placeGhost(event);
    const { ghost, target, frame, before } = gesture;
    clearMarkers();
    gesture = null;
    if (frame !== undefined) cancelAnimationFrame(frame);
    ghost?.remove();
    tile.classList.remove("drag-source");
    if (ghost) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    if (drop && !ghost) onTap?.();
    if (drop && target && currentBoard().id === boardId) {
      onDrop(target.dataset.dropStage, before);
    }
  }

  handle.addEventListener("click", (event) => {
    if (!suppressClick) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  }, true);
  handle.addEventListener("pointerdown", (event) => {
    if (gesture || !event.isPrimary || event.button !== 0) return;
    if (mouseOnly && event.pointerType !== "mouse") return;
    handle.setPointerCapture(event.pointerId);
    gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
  });
  handle.addEventListener("pointermove", (event) => {
    if (gesture?.pointer !== event.pointerId) return;
    gesture.position = event;
    if (!gesture.ghost) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
      gesture.ghost = element("div", "drag-ghost", title);
      gesture.ghost.setAttribute("aria-hidden", "true");
      document.body.append(gesture.ghost);
      tile.classList.add("drag-source");
      gesture.frame = requestAnimationFrame(panStages);
    }
    placeGhost(event);
  });
  handle.addEventListener("pointerup", (event) => finish(event, true));
  handle.addEventListener("pointercancel", finish);
  handle.addEventListener("lostpointercapture", finish);
}

function card(task, stage, today, stageTasks) {
  const board = currentBoard();
  const tile = element("div", "task-tile");
  tile.dataset.taskId = task.id;
  tile.classList.toggle("needs-attention", taskNeedsAttention(task, stage, today));
  const node = button("card", "", () => openTask(task.stage, task));
  if (task.priority) {
    const label = element("span", "card-label", task.priority);
    label.dataset.priority = task.priority;
    label.title = "Prioridad " + task.priority;
    node.append(label);
  }
  node.append(element("span", "card-title", task.title));
  if (task.blocked) node.append(element("span", "task-blocked", "Bloqueada · " + task.blocked));
  const meta = element("span", "meta");
  const state = dueState(task, stage, today, Number(appSettings().alerts.soonDays ?? 2));
  if (task.due) {
    const date = element("time", "badge due" + (state ? " due-" + state : ""));
    date.dateTime = task.due;
    const prefix = { late: "Vencida · ", soon: "Pronto · ", done: "✓ " }[state] ?? "";
    date.textContent = prefix + dateFormat.format(new Date(task.due + "T00:00:00")).replace(/ de \d{4}$/, "");
    date.title = "Vencimiento: " + dateFormat.format(new Date(task.due + "T00:00:00"));
    meta.append(date);
  }
  if (descriptionText(task.description)) {
    const description = element("span", "badge", "≡");
    description.title = "Tiene descripción";
    description.setAttribute("aria-label", "Tiene descripción");
    meta.append(description);
  }
  if (task.points !== "" && task.points != null) meta.append(element("span", "badge", task.points + " pts"));
  const kind = taskKind(board, task);
  if (kind) meta.append(element("span", "badge badge-kind", kindLabels[kind]));
  else if (task.epic) meta.append(element("span", "badge badge-epic", task.epic));
  const lifeInfo = appSettings().alerts.showLife !== false && state !== "done" ? taskLife(board, task, today) : null;
  if (lifeInfo?.margin != null) {
    const late = lifeInfo.margin < 0;
    const badge = element("span", "badge badge-life" + (late ? " badge-life-late" : ""), `⏳ ${lifeInfo.margin} d`);
    badge.title = late ? `Vence ${plural(-lifeInfo.margin, "día")} después del fin del tablero`
      : `Vida remanente del tablero al vencer: ${plural(lifeInfo.margin, "día")}`;
    badge.setAttribute("aria-label", badge.title);
    meta.append(badge);
  }
  const children = subtaskProgress(board, task.id);
  if (children.total) {
    const badge = element("span", "badge badge-sub" + (children.done === children.total ? " badge-complete" : ""), `↳ ${children.done}/${children.total}`);
    badge.title = `Subtareas terminadas: ${children.done} de ${children.total}`;
    badge.setAttribute("aria-label", badge.title);
    meta.append(badge);
  }
  const checks = checklistProgress(task);
  if (checks.total) {
    const badge = element("span", "badge badge-check" + (checks.done === checks.total ? " badge-complete" : ""), `☑ ${checks.done}/${checks.total}`);
    badge.title = `Lista de chequeo: ${checks.done} de ${checks.total}`;
    badge.setAttribute("aria-label", badge.title);
    meta.append(badge);
  }
  const waiting = pendingPredecessors(board, task);
  if (waiting.length) {
    const badge = element("span", "badge badge-wait", `⛓ Espera ${waiting.length}`);
    badge.title = "Depende de: " + waiting.map((item) => item.title).join(", ");
    meta.append(badge);
  }
  const names = taskOwners(task);
  if (names.length) {
    const group = element("span", "avatars");
    group.setAttribute("role", "img");
    group.setAttribute("aria-label", (names.length > 1 ? "Responsables: " : "Responsable: ") + ownerNames(names));
    group.title = group.getAttribute("aria-label");
    for (const name of names.slice(0, names.length > 3 ? 2 : 3)) {
      const profile = board.owners?.find((item) => normalize(item.name) === normalize(name));
      const avatar = element("span", "avatar", initials(name));
      avatar.setAttribute("aria-hidden", "true");
      if (profile) avatar.style.backgroundColor = profile.color;
      group.append(avatar);
    }
    if (names.length > 3) {
      const more = element("span", "avatar avatar-more", "+" + (names.length - 2));
      more.setAttribute("aria-hidden", "true");
      group.append(more);
    }
    meta.append(group);
  }
  if (meta.childElementCount) node.append(meta);
  const handle = button("drag-handle", "⠿", (event) => {
    if (event.detail === 0) openTask(task.stage, task);
  });
  handle.setAttribute("aria-label", `Mover tarea: ${task.title}`);
  handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown ArrowLeft ArrowRight");
  handle.title = "Arrastra para mover. Con el teclado: flechas arriba y abajo para ordenar, izquierda y derecha para cambiar de estado.";
  handle.addEventListener("keydown", (event) => {
    const stages = boardStages(board);
    const position = stageTasks.findIndex((item) => item.id === task.id);
    if (event.key === "ArrowUp" && position > 0) {
      moveTask(board.id, task.id, stage.id, stageTasks[position - 1].id, true);
    } else if (event.key === "ArrowDown" && position < stageTasks.length - 1) {
      moveTask(board.id, task.id, stage.id, stageTasks[position + 2]?.id ?? null, true);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const destination = stages[stages.findIndex((item) => item.id === stage.id) + (event.key === "ArrowLeft" ? -1 : 1)];
      if (destination) moveTask(board.id, task.id, destination.id, null, true);
    } else return;
    event.preventDefault();
  });
  tile.append(node, handle);
  const options = {
    title: task.title, stageId: task.stage, boardId: board.id, reorder: true,
    onDrop: (destination, before) => moveTask(board.id, task.id, destination, before)
  };
  enableDrag(handle, tile, { ...options, onTap: () => openTask(task.stage, task) });
  enableDrag(node, tile, { ...options, mouseOnly: true });
  return tile;
}

let composerStage = null;

function composer(stage) {
  const form = element("form", "composer");
  const input = element("textarea");
  input.rows = 2;
  input.maxLength = 120;
  input.required = true;
  input.placeholder = "Escribe un título para la tarea…";
  input.setAttribute("aria-label", `Título de la nueva tarea en ${stage.name}`);
  const actions = element("div", "composer-actions");
  const save = element("button", "primary", "Añadir tarea");
  const cancel = button("quiet close", "×", () => {
    composerStage = null;
    render();
    document.querySelector(`#column-${CSS.escape(stage.id)} .add`)?.focus();
  });
  cancel.setAttribute("aria-label", "Cancelar");
  const more = button("quiet", "Más detalles…", () => {
    const title = input.value.trim();
    composerStage = null;
    openTask(stage.id);
    taskForm.elements.title.value = title;
  });
  actions.append(save, cancel, more);
  form.append(input, actions);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel.click();
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const board = currentBoard();
    const task = { id: crypto.randomUUID(), title, description: "", stage: stage.id, due: "", startDate: "", priority: "",
      owner: "", blocked: "", sprintId: defaultSprintFor(board), points: "", epic: "", dependsOn: [] };
    if (!commit((next) => {
      const stored = next.boards.find((item) => item.id === board.id);
      if (task.sprintId && !stored.sprints?.some((sprint) => sprint.id === task.sprintId)) task.sprintId = "";
      recordStage(task, stage.id, boardStages(stored));
      stored.tasks.push(task);
    })) return;
    activeStage = stage.id;
    render();
    document.querySelector(`#column-${CSS.escape(stage.id)} .composer textarea`)?.focus();
    get("move-status").textContent = `Tarea «${title}» añadida a «${stage.name}».`;
  });
  return form;
}


function renderSummary(activeBoard) {
  const today = localDate(new Date());
  const alerts = dueAlerts(workspace.boards, today);
  const commitments = meetingCommitments(workspace.boards, today);
  const countFor = (level, board) => alerts.filter((item) => item.level === level && (!board || item.board === board)).length;
  const rows = workspace.boards.map((board) => {
    const completedIds = new Set(boardStages(board).filter((stage) => stage.complete).map((stage) => stage.id));
    const completed = board.tasks.filter((task) => completedIds.has(task.stage)).length;
    const row = element("tr");
    const name = element("th", "", board.name);
    name.scope = "row";
    if (board.id === activeBoard.id) name.setAttribute("aria-current", "true");
    row.append(name, element("td", "", board.tasks.length), element("td", "", completed),
      ...dueAlertLevels.map((level) => {
        const count = countFor(level.id, board);
        const cell = element("td", "due-col " + level.id + (count ? " has" : ""), count ? String(count) : "–");
        cell.title = `${level.hint}: ${count}`;
        return cell;
      }), commitmentCell(commitments.filter((item) => item.board === board)));
    return row;
  });
  get("board-summary").replaceChildren(...rows);

  // Avisos visibles aunque el panel esté cerrado.
  get("due-badges").replaceChildren(...dueAlertLevels.filter((level) => countFor(level.id)).map((level) => {
    const badge = element("span", "due-badge " + level.id, `${level.label}: ${countFor(level.id)}`);
    badge.title = `${level.hint}: ${countFor(level.id)} tarea(s) pendientes`;
    return badge;
  }));
  const lateCommitments = commitments.filter((item) => item.level === "late").length;
  if (lateCommitments) {
    const badge = element("span", "due-badge late commit-badge", `Compromisos vencidos: ${lateCommitments}`);
    badge.title = `${lateCommitments} compromiso(s) de reuniones sin cumplir con la fecha ya pasada`;
    get("due-badges").append(badge);
  }
  renderProximity(alerts, commitments, today);
}




function commitmentCell(items) {
  const pending = items.filter((item) => item.level !== "done").length;
  const late = items.filter((item) => item.level === "late").length;
  const cell = element("td", "commit-col" + (late ? " has-late" : ""), items.length ? `${pending}/${items.length}` : "–");
  cell.title = items.length ? `${pending} pendientes de ${items.length} compromisos${late ? `, ${late} vencidos` : ""}` : "Sin compromisos de reuniones";
  return cell;
}

// Barra de filtros de «Estadísticas de los tableros»: qué ver (tareas, compromisos o ambos) y proximidad (días restantes).
const proximityKinds = [
  { id: "tasks", label: "Tareas", hint: "Tareas pendientes con vencimiento" },
  { id: "commitments", label: "Compromisos de reuniones", hint: "Compromisos registrados en las reuniones de las tareas" },
  { id: "all", label: "Ambos", hint: "Tareas y compromisos juntos" },
];
const proximityRanges = [
  { id: "late", label: "Vencidos", test: (days) => days !== null && days < 0 },
  { id: "0", label: "Hoy", test: (days) => days === 0 },
  { id: "1", label: "Mañana", test: (days) => days === 1 },
  { id: "3", label: "Vencidos y próximos 3 días", test: (days) => days !== null && days <= 3 },
  { id: "7", label: "Vencidos y próximos 7 días", test: (days) => days !== null && days <= 7 },
  { id: "15", label: "Vencidos y próximos 15 días", test: (days) => days !== null && days <= 15 },
  { id: "30", label: "Vencidos y próximos 30 días", test: (days) => days !== null && days <= 30 },
  { id: "pending", label: "Todos los pendientes", test: () => true },
  { id: "done", label: "Cumplidos (solo compromisos)", test: () => true, done: true },
];
let proximity = { kind: "all", range: "7" };
try { proximity = { ...proximity, ...JSON.parse(localStorage.getItem("pulso.proximity") ?? "{}") }; } catch { /* Sin almacenamiento. */ }

function renderProximity(alerts, commitments, today) {
  if (!proximityKinds.some((item) => item.id === proximity.kind)) proximity.kind = "all";
  if (!proximityRanges.some((item) => item.id === proximity.range)) proximity.range = "7";
  if (proximity.kind === "tasks" && proximity.range === "done") proximity.range = "pending";
  const save = () => {
    try { localStorage.setItem("pulso.proximity", JSON.stringify(proximity)); } catch { /* Sin almacenamiento. */ }
    renderProximity(alerts, commitments, today);
  };
  get("proximity-kind").replaceChildren(...proximityKinds.map((kind) => {
    const choice = button("due-segment kind-" + kind.id, kind.label, () => { proximity.kind = kind.id; save(); });
    choice.title = kind.hint;
    choice.setAttribute("aria-pressed", String(proximity.kind === kind.id));
    return choice;
  }));
  const rangePicker = get("proximity-range");
  rangePicker.replaceChildren(...proximityRanges.filter((range) => proximity.kind !== "tasks" || !range.done).map((range) => new Option(range.label, range.id)));
  rangePicker.value = proximity.range;
  rangePicker.onchange = () => { proximity.range = rangePicker.value; save(); };

  const range = proximityRanges.find((item) => item.id === proximity.range);
  const items = [];
  if (proximity.kind !== "commitments" && !range.done) {
    for (const board of workspace.boards) {
      const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
      for (const task of board.tasks) {
        const stage = stages.get(task.stage);
        if (stage?.complete) continue;
        const days = task.due ? daysBetween(today, task.due) : null;
        if (range.test(days)) items.push({ kind: "task", board, task, stage, days, due: task.due, done: false, title: task.title });
      }
    }
  }
  if (proximity.kind !== "tasks") {
    for (const item of commitments) {
      if (Boolean(range.done) !== (item.level === "done") || !range.test(item.days)) continue;
      items.push({ kind: "commitment", board: item.board, task: item.task, days: item.days, due: item.commitment.due, done: item.level === "done",
        title: item.commitment.text, owner: item.commitment.owner, meeting: item.meeting });
    }
  }
  items.sort((a, b) => (a.days === null) - (b.days === null) || (a.days ?? 0) - (b.days ?? 0)
    || a.board.name.localeCompare(b.board.name, "es") || a.title.localeCompare(b.title, "es"));

  const done = commitments.filter((item) => item.level === "done").length;
  const taskCount = items.filter((item) => item.kind === "task").length;
  const commitmentCount = items.length - taskCount;
  get("proximity-total").textContent = [proximity.kind !== "commitments" && !range.done ? `${taskCount} ${taskCount === 1 ? "tarea" : "tareas"}` : "",
    proximity.kind !== "tasks" ? `${commitmentCount} ${commitmentCount === 1 ? "compromiso" : "compromisos"}` : "",
    proximity.kind !== "tasks" && commitments.length ? `${done}/${commitments.length} compromisos cumplidos (${Math.round(done / commitments.length * 100)} %)` : ""].filter(Boolean).join(" · ");

  const day = (date) => dateFormat.format(new Date(date + "T00:00:00")).replace(/ de \d{4}$/, "");
  const levelOf = (item) => item.done ? "done" : item.days === null ? "later" : dueAlertLevel(item.days) || "later";
  const tagOf = (item) => item.done ? "Cumplido" : item.days === null ? "Sin fecha" : item.days < 0 ? `Vencido ${-item.days} d` : item.days === 0 ? "Hoy" : `${item.days} ${item.days === 1 ? "día" : "días"}`;
  const when = (item) => !item.due ? "sin fecha" : item.done ? `fecha ${day(item.due)}`
    : item.days < 0 ? `venció hace ${-item.days} ${item.days === -1 ? "día" : "días"} · ${day(item.due)}`
    : item.days === 0 ? "vence hoy" : item.days === 1 ? "vence mañana" : `vence en ${item.days} días · ${day(item.due)}`;
  const list = get("proximity-list");
  list.replaceChildren(...items.slice(0, 40).map((item) => {
    const row = element("li");
    const level = levelOf(item);
    const open = button("due-row " + level, "", () => {
      if (!selectBoard(item.board.id)) return;
      render();
      const task = currentBoard().tasks.find((candidate) => candidate.id === item.task.id);
      if (task) openTask(task.stage, task);
    });
    const title = element("strong", "");
    title.append(element("span", "proximity-kind " + item.kind, item.kind === "task" ? "Tarea" : "Compromiso"), document.createTextNode(item.title));
    const details = item.kind === "task"
      ? [when(item), item.board.name, item.stage?.name, taskOwners(item.task).join(", ") || "Sin responsable"]
      : [when(item), item.owner ? "👤 " + item.owner : "sin participante", item.task.title,
        [item.meeting.topic, item.meeting.date ? "reunión " + day(item.meeting.date) : ""].filter(Boolean).join(" · "), item.board.name];
    open.append(element("span", "due-tag " + level, tagOf(item)), title, element("small", "", details.filter(Boolean).join(" · ")));
    row.append(open);
    return row;
  }));
  if (!items.length) {
    list.append(element("li", "dashboard-empty", proximity.kind === "commitments" && !commitments.length
      ? "Aún no hay compromisos. Activa Relaciones › Reuniones en una tarea para registrarlos."
      : "Nada en este filtro."));
  }
  if (items.length > 40) list.append(element("li", "dashboard-empty", `Y ${items.length - 40} más.`));
}


let dashboardPeriodKey;
let draftingSprintFor;
// Sprint que se está viendo en el dashboard (null = el vigente). No cambia el sprint vigente.
let viewSprintId = null;
function dashboardSprint(board) {
  if (viewSprintId === null) return selectedSprint(board);
  return board.sprints?.find((item) => item.id === viewSprintId);
}
let reportView = "kanban";

// Tableros que muestra el Dashboard: "one" (el tablero actual), "some" (los elegidos) o "all" (todos).
let dashboardBoards = { mode: "one", ids: [] };
try {
  const saved = JSON.parse(localStorage.getItem("pulso.dashboardBoards") || "null");
  if (saved && ["one", "some", "all"].includes(saved.mode)) dashboardBoards = { mode: saved.mode, ids: Array.isArray(saved.ids) ? saved.ids : [] };
} catch {
  // Sin almacenamiento: se muestra el tablero actual.
}
function saveDashboardBoards() {
  try {
    localStorage.setItem("pulso.dashboardBoards", JSON.stringify(dashboardBoards));
  } catch {
    // Sin almacenamiento: la selección solo dura esta sesión.
  }
}
function dashboardSelection(board) {
  if (dashboardBoards.mode === "all" && workspace.boards.length > 1) return workspace.boards;
  if (dashboardBoards.mode === "some") {
    const chosen = workspace.boards.filter((item) => dashboardBoards.ids.includes(item.id));
    if (chosen.length) return chosen;
  }
  return [board];
}
function dashboardView(board) {
  const boards = dashboardSelection(board);
  const all = boards.length === workspace.boards.length && boards.length > 1;
  return combineBoards(boards, all ? "Todos los tableros" : boards.map((item) => item.name).join(" + "));
}
function renderDashboardBoards(board) {
  const boards = workspace.boards;
  const chosen = new Set(dashboardSelection(board).map((item) => item.id));
  const all = chosen.size === boards.length;
  get("dashboard-boards-text").textContent = all && boards.length > 1 ? `Todos los tableros (${boards.length})`
    : chosen.size === 1 ? boards.find((item) => chosen.has(item.id))?.name ?? board.name : `${chosen.size} tableros`;
  const list = get("dashboard-boards-list");
  const box = (value, text, checked, className = "") => {
    const label = element("label", className);
    const input = element("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = checked;
    label.append(input, text);
    return label;
  };
  list.replaceChildren(list.querySelector("legend"),
    ...(boards.length > 1 ? [box("*", "Todos los tableros", all, "dash-boards-all")] : []),
    ...boards.map((item) => box(item.id, item.name, chosen.has(item.id))));
}
// Abre una tarea mostrada en el Dashboard: si es de otro tablero, cambia a ese tablero primero.
function openDashboardTask(_stage, shown) {
  const owner = workspace.boards.find((item) => item.tasks.some((task) => task.id === shown.id));
  if (!owner) return;
  if (owner.id !== currentBoard().id) {
    selectBoard(owner.id);
    render();
  }
  const task = currentBoard().tasks.find((item) => item.id === shown.id);
  if (task) openTask(task.stage, task);
}

function renderBoardBrief(board) {
  const sprint = selectedSprint(board);
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const tasks = sprint ? board.tasks.filter((task) => task.sprintId === sprint.id) : board.tasks;
  const finished = tasks.filter((task) => stages.get(task.stage)?.complete).length;
  const today = localDate(new Date());
  const active = board.tasks.filter((task) => !stages.get(task.stage)?.complete);
  const blocked = active.filter((task) => task.blocked);
  const overdue = active.filter((task) => task.due && task.due < today)
    .sort((left, right) => left.due.localeCompare(right.due));
  const first = blocked[0] ?? overdue[0];

  const sprintName = sprint?.name;
  get("brief-sprint").textContent = sprintName && !/^sprint\b/i.test(sprintName) ? `Sprint · ${sprintName}` : sprintName || "Avance del tablero";
  get("brief-count").textContent = `${finished}/${tasks.length} terminadas`;
  const goal = get("brief-goal");
  goal.hidden = !sprint?.goal;
  goal.textContent = sprint?.goal ? `Meta ${sprint.goal}` : "";
  const progress = get("progress");
  progress.max = tasks.length || 1;
  progress.value = finished;

  const alerts = [];
  if (blocked.length) alerts.push(blocked.length === 1 ? "1 bloqueada" : `${blocked.length} bloqueadas`);
  if (overdue.length) alerts.push(overdue.length === 1 ? "1 vencida" : `${overdue.length} vencidas`);
  const alert = get("brief-alert");
  alert.classList.toggle("brief-alert-active", Boolean(first));
  alert.textContent = alerts.length ? "En el tablero · " + alerts.join(" · ") : "Sin tareas bloqueadas ni vencidas";

  const attention = get("board-attention");
  attention.replaceChildren();
  if (first) {
    const action = button("attention-task", first.title, () => openTask(first.stage, first));
    action.append(element("span", "", `${first.blocked ? "Bloqueada" : "Vencida"} · ${taskOwners(first).join(", ") || "Sin responsable"}`));
    attention.append(action);
  }
}









function renderDashboard(activeBoard) {
  renderBoardBrief(activeBoard);
  renderDashboardBoards(activeBoard);
  const board = dashboardView(activeBoard);
  const drafting = draftingSprintFor === activeBoard.id;
  const sprint = drafting ? undefined : dashboardSprint(activeBoard);
  const period = sprint ?? (drafting ? sprintDraft(workspace, localDate(new Date())) : { ...defaultPeriod(), name: "" });
  get("sprint-picker").replaceChildren(new Option(board.combined ? "Todos los sprints (sin filtrar)" : "Todo el tablero (sin sprint)", ""), ...(activeBoard.sprints ?? [])
    .map((item) => new Option(item.name + (item.id === activeBoard.activeSprintId ? " (vigente)" : ""), item.id, false, item.id === sprint?.id)));
  const periodKey = JSON.stringify([activeBoard.id, period, draftingSprintFor]);
  if (periodKey !== dashboardPeriodKey) {
    for (const key of ["name", "start", "end", "goal"]) dashboardForm.elements[key].value = period[key];
    dashboardPeriodKey = periodKey;
    get("dashboard-error").textContent = "";
  }
  get("dashboard-overview").hidden = reportView !== "kanban";
  document.body.classList.toggle("gantt-wide", reportView === "gantt" && get("dashboard").open);
  get("report-content").replaceChildren();
  if (reportView === "roadmap") renderRoadmap(board);
  else if (reportView === "gantt") renderGantt(board, { openTask: openDashboardTask, reschedule: rescheduleTask, calendar: appSettings().calendar });
  else if (reportView !== "kanban") renderSprintChart(board, sprint, reportView, appSettings().calendar);
  const today = localDate(new Date());
  get("dashboard-board").textContent = board.name;
  get("dashboard-scope").textContent = sprint ? `${sprint.name} · ${dateFormat.format(new Date(sprint.start + "T00:00:00"))} – ${dateFormat.format(new Date(sprint.end + "T00:00:00"))}` : (board.combined ? "Todas las tareas de los tableros elegidos" : "Todo el tablero") + " · últimos 14 días para las métricas del periodo";
  const summary = dashboardSummary(board, sprint, today);
  const kpis = [
    ["Tareas", summary.total, sprint ? "en el sprint" : board.combined ? "en los tableros" : "en el tablero", ""],
    ["Terminadas", `${summary.percent} %`, `${summary.done} de ${summary.total}`, "good"],
    ["Vencidas", summary.late, summary.late ? "requieren atención" : "ninguna", summary.late ? "critical" : ""],
    ["Bloqueadas", summary.blocked, summary.blocked ? "con motivo registrado" : "ninguna", summary.blocked ? "warning" : ""],
    ["Puntos", `${durationNumber.format(summary.pointsDone)} / ${durationNumber.format(summary.points)}`, "completados / total", ""]
  ];
  get("dashboard-kpis").replaceChildren(...kpis.map(([label, value, note, tone]) => {
    const tile = element("div", "kpi" + (tone ? " kpi-" + tone : ""));
    tile.append(element("dt", "", label), element("dd", "kpi-value", value), element("dd", "kpi-note", note));
    return tile;
  }));
  const ownerList = [...summary.owners.values()].sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));
  const busiest = Math.max(1, ...ownerList.map((owner) => owner.active + owner.done));
  const ownerRows = ownerList.map((owner) => {
    const row = element("tr", owner.late ? "dashboard-overdue" : "");
    const name = element("th", "", owner.name);
    name.scope = "row";
    const load = element("td", "load-cell");
    const bar = element("span", "load-bar");
    bar.title = `${owner.active} activas (${owner.late} vencidas) · ${owner.done} terminadas`;
    for (const [className, value] of [["load-late", owner.late], ["load-active", owner.active - owner.late], ["load-done", owner.done]]) {
      if (!value) continue;
      const part = element("span", className);
      part.style.width = `calc(${value / busiest * 100}% - 2px)`;
      bar.append(part);
    }
    load.append(bar);
    row.append(name, element("td", "", owner.active), element("td", "", owner.late), element("td", "", owner.done), load);
    return row;
  });
  if (!ownerRows.length) {
    const row = element("tr");
    const cell = element("td", "dashboard-empty", "Aún no hay tareas.");
    cell.colSpan = 5;
    row.append(cell);
    ownerRows.push(row);
  }
  get("dashboard-owners").replaceChildren(...ownerRows);
  const tasks = sprint ? board.tasks.filter((task) => task.sprintId === sprint.id) : board.tasks;
  const { created, finished, averageCycle } = periodMetrics(tasks, period);
  const metrics = [
    ["Creadas en el periodo", created],
    ["Terminadas en el periodo", finished],
    ["Meta", period.goal ? `${finished} de ${period.goal} · ${finished >= period.goal ? "Cumplida" : "Pendiente"}` : "Sin definir"],
    ["Tiempo medio hasta el primer cierre", averageCycle === null ? "—" : formatDuration(averageCycle)]
  ];
  get("dashboard-metrics").replaceChildren(...metrics.map(([label, value]) => {
    const metric = element("div", "dashboard-metric");
    metric.append(element("dt", "", label), element("dd", "", value));
    return metric;
  }));
  const delays = stageDelays(board, today);
  const slowest = delays.filter((item) => item.active && item.averageHours !== null).sort((a, b) => b.averageHours - a.averageHours)[0];
  const rows = delays.map(({ stage, active, overdue, averageHours }) => {
    const row = element("tr", overdue ? "dashboard-overdue" : "");
    const name = element("th", "", stage.name);
    if (slowest && stage.id === slowest.stage.id && delays.filter((item) => item.active).length > 1) {
      const badge = element("span", "badge badge-slow", "más lento");
      badge.title = "Las tareas pasan más tiempo en este estado: revisa si es un cuello de botella.";
      name.append(" ", badge);
    }
    name.scope = "row";
    row.append(name, element("td", "", active), element("td", "", overdue), element("td", "", averageHours === null ? "—" : formatDuration(averageHours)));
    return row;
  });
  if (!rows.length) {
    const row = element("tr");
    const cell = element("td", "dashboard-empty", "Todos los estados cuentan como terminados.");
    cell.colSpan = 4;
    row.append(cell);
    rows.push(row);
  }
  get("dashboard-delays").replaceChildren(...rows);
  renderOverviewInsights(board, sprint, summary, tasks, today, slowest);
  const legacy = board.tasks.some((task) => task.history[0]?.kind === "observed");
  get("dashboard-note").textContent = legacy ? "Para las tareas anteriores, el tiempo se mide desde que Pulso empezó a observarlas." : "";
}

function renderOverviewInsights(board, sprint, summary, tasks, today, slowest) {
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const limit = shiftDate(today, 7);
  const open = tasks.filter((task) => !stages.get(task.stage)?.complete);
  const soon = open.filter((task) => task.due && task.due >= today && task.due <= limit && !task.blocked);
  const scope = sprint ? `el sprint «${sprint.name}»` : board.combined ? "los tableros elegidos" : "el tablero";
  let status;
  if (!summary.total) status = reportStatus("info", "○", "Sin tareas", `Aún no hay tareas en ${scope}.`);
  else if (summary.done === summary.total) status = reportStatus("ok", "✓", "Todo terminado", `Las ${summary.total} tareas de ${scope} están terminadas.`);
  else {
    const issues = [summary.late && `${summary.late} ${summary.late === 1 ? "vencida" : "vencidas"}`, summary.blocked && `${summary.blocked} ${summary.blocked === 1 ? "bloqueada" : "bloqueadas"}`].filter(Boolean);
    const text = `${summary.percent} % terminado (${summary.done} de ${summary.total} tareas). ` +
      (issues.length ? `Hay ${issues.join(" y ")}. ` : "Nada vencido ni bloqueado. ") +
      (soon.length ? `${soon.length} ${soon.length === 1 ? "vence" : "vencen"} en los próximos 7 días.` : "Nada vence en los próximos 7 días.") +
      (slowest ? ` El estado más lento es «${slowest.stage.name}».` : "");
    status = issues.length ? reportStatus(summary.late ? "bad" : "warn", "▲", "Requiere atención", text) : reportStatus("ok", "●", "En orden", text);
  }
  get("overview-status").replaceChildren(status);
  const reasons = [];
  for (const task of open) {
    const stage = stages.get(task.stage);
    if (task.blocked) reasons.push({ task, order: 0, tone: "bad", label: "Bloqueada", detail: task.blocked });
    else if (task.due && task.due < today) reasons.push({ task, order: 1, tone: "bad", label: "Vencida", detail: `venció el ${shortDay(task.due)}` });
    else if (task.due && task.due <= limit) reasons.push({ task, order: 2, tone: "warn", label: "Vence pronto", detail: task.due === today ? "vence hoy" : `vence el ${shortDay(task.due)}` });
    if (reasons.at(-1)?.task === task) reasons.at(-1).stage = stage?.name ?? "";
  }
  reasons.sort((a, b) => a.order - b.order || (a.task.due || "9999").localeCompare(b.task.due || "9999"));
  const list = get("dashboard-attention");
  list.replaceChildren(...reasons.slice(0, 8).map((item) => {
    const row = element("li");
    const open = button("attention-row", "", () => openDashboardTask(item.task.stage, item.task));
    open.append(element("span", "attention-tag " + item.tone, item.label), element("strong", "", item.task.title),
      element("small", "", [item.detail, item.task.boardName, item.stage, taskOwners(item.task).join(", ") || "Sin responsable"].filter(Boolean).join(" · ")));
    row.append(open);
    return row;
  }));
  if (!reasons.length) list.append(element("li", "dashboard-empty", "Nada bloqueado, vencido ni por vencer en los próximos 7 días."));
  if (reasons.length > 8) list.append(element("li", "dashboard-empty", `Y ${reasons.length - 8} más. Usa el filtro «Solo vencidas o bloqueadas» del tablero.`));
  get("attention-count").textContent = reasons.length ? `(${reasons.length})` : "";
  get("overview-help").replaceChildren(reportHelp("¿Cómo leer el resumen?", [
    "Los indicadores de arriba cubren el sprint seleccionado o, sin sprint, todo el tablero.",
    "En la lista «Tableros» marcas un tablero, varios o todos: Resumen, Gantt, Burndown, Burnup, Flujo acumulado y Roadmap suman sus tareas. Los estados con el mismo nombre se agrupan.",
    "«Requiere atención» lista primero lo bloqueado, luego lo vencido y lo que vence en 7 días. Pulsa una fila para abrir la tarea.",
    "«Periodo» cuenta las tareas creadas y terminadas entre las fechas del sprint (o los últimos 14 días).",
    "«Carga por responsable»: la barra muestra en rojo lo vencido, en morado lo activo y en verde lo terminado. Una tarea con varios responsables cuenta para cada uno.",
    "«Atrasos por estado» muestra cuánto tiempo llevan las tareas en cada estado; el marcado «más lento» suele ser el cuello de botella."
  ]));
}

function rescheduleTask(taskId, startDate, due, focusSelector) {
  const boardId = workspace.boards.find((item) => item.tasks.some((task) => task.id === taskId))?.id ?? currentBoard().id;
  let title;
  if (!commit((next) => {
    const task = next.boards.find((item) => item.id === boardId)?.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("La tarea ya no existe");
    if (startDate && due && startDate > due) throw new Error("Fechas inválidas");
    task.startDate = startDate;
    task.due = due;
    title = task.title;
  })) return;
  render();
  const label = startDate && due && startDate !== due ? `${startDate} a ${due}` : due || startDate;
  get("move-status").textContent = `«${title}» ahora va de ${label}.`;
  if (focusSelector) get("report-content").querySelector(focusSelector)?.focus();
}

function moveColumn(boardId, stageId, targetId) {
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    const stages = [...boardStages(board)];
    const index = stages.findIndex((stage) => stage.id === stageId);
    const destination = stages.findIndex((stage) => stage.id === targetId);
    if (index < 0 || destination < 0 || index === destination) return;
    const [stage] = stages.splice(index, 1);
    stages.splice(destination, 0, stage);
    board.stages = stages;
  })) return;
  render();
  const column = get("column-" + stageId);
  column.querySelector(".column-move")?.focus({ preventScroll: true });
  get("move-status").textContent = "Orden de columnas actualizado.";
}

const treeOpen = new Set();
let treeStarted = false;
const narrowScreen = window.matchMedia("(max-width: 800px)");

function setSidebar(open) {
  if (narrowScreen.matches) {
    document.body.classList.toggle("sidebar-open", open);
    get("sidebar-backdrop").hidden = !open;
    get("sidebar").inert = !open;
  } else {
    document.body.classList.toggle("sidebar-collapsed", !open);
    try {
      localStorage.setItem("pulso.sidebar", open ? "open" : "rail");
    } catch {
      // Sin almacenamiento: el estado del menú solo dura esta sesión.
    }
    get("sidebar").inert = false;
  }
  get("menu-toggle").setAttribute("aria-expanded", String(open));
}

function sidebarIsOpen() {
  return narrowScreen.matches ? document.body.classList.contains("sidebar-open") : !document.body.classList.contains("sidebar-collapsed");
}

function closeSidebarOnPhone() {
  if (narrowScreen.matches) setSidebar(false);
}

function treeNode(key, className, summaryContent, children, onSelect) {
  const node = element("details", className);
  node.open = treeOpen.has(key);
  const summary = element("summary");
  summary.dataset.treeKey = key;
  summary.append(...summaryContent);
  summary.addEventListener("click", (event) => {
    if (onSelect?.(event) === false) event.preventDefault();
  });
  node.addEventListener("toggle", () => {
    if (node.open) treeOpen.add(key);
    else treeOpen.delete(key);
  });
  node.append(summary, children);
  return node;
}

function renderSidebar(activeBoard, today) {
  if (!treeStarted) {
    treeOpen.add("b:" + activeBoard.id);
    treeStarted = true;
  }
  const focused = document.activeElement?.closest?.("#board-tree [data-tree-key]")?.dataset.treeKey;
  const tree = workspace.boards.map((board) => {
    const stages = boardStages(board);
    const done = board.tasks.filter((task) => stages.find((stage) => stage.id === task.stage)?.complete).length;
    const stageList = element("ul");
    for (const stage of stages) {
      const tasks = board.tasks.filter((task) => task.stage === stage.id && isTopLevel(board, task));
      const taskList = element("ul");
      const treeTask = (task, className) => {
        const action = button(className, task.title, () => {
          selectBoard(board.id);
          if (isTopLevel(board, task)) activeStage = task.stage;
          render();
          closeSidebarOnPhone();
          openTask(task.stage, workspace.boards.find((item) => item.id === board.id).tasks.find((item) => item.id === task.id));
        });
        action.dataset.treeKey = "t:" + task.id;
        action.title = task.title;
        action.classList.toggle("needs-attention", taskNeedsAttention(task, stages.find((item) => item.id === task.stage), today));
        return action;
      };
      for (const task of tasks) {
        const item = element("li");
        item.append(treeTask(task, "tree-task"));
        const children = subtasksOf(board, task.id);
        if (children.length) {
          const nested = element("ul", "tree-subtasks");
          nested.setAttribute("aria-label", "Subtareas de " + task.title);
          for (const child of children) {
            const childItem = element("li");
            const action = treeTask(child, "tree-task tree-sub");
            action.prepend(element("span", "tree-sub-mark", "↳ "));
            childItem.append(action);
            nested.append(childItem);
          }
          item.append(nested);
        }
        taskList.append(item);
      }
      if (!tasks.length) taskList.append(element("li", "tree-empty", "Sin tareas"));
      const stageItem = element("li");
      stageItem.append(treeNode(`s:${board.id}:${stage.id}`, "tree-stage",
        [element("span", "tree-name", stage.name), element("span", "tree-count", tasks.length)], taskList, () => {
          if (board.id !== workspace.activeId || activeStage !== stage.id) {
            treeOpen.add(`s:${board.id}:${stage.id}`);
            selectBoard(board.id);
            activeStage = stage.id;
            render();
            return false;
          }
        }));
      stageList.append(stageItem);
    }
    const node = treeNode("b:" + board.id, "tree-board",
      [element("span", "tree-name", board.name), element("span", "tree-count", `${done}/${board.tasks.length}`)], stageList, () => {
        if (board.id !== workspace.activeId) {
          treeOpen.add("b:" + board.id);
          selectBoard(board.id);
          render();
          return false;
        }
      });
    const summary = node.querySelector("summary");
    summary.title = `${board.name} · ${done} de ${board.tasks.length} tareas terminadas`;
    if (workspace.boards.length > 1) {
      const order = element("span", "tree-order");
      const position = workspace.boards.indexOf(board);
      for (const [delta, icon, label] of [[-1, "▲", "Subir"], [1, "▼", "Bajar"]]) {
        const control = button("tree-move", icon, (event) => {
          event.preventDefault();
          event.stopPropagation();
          reorderBoard(board.id, delta);
        });
        control.dataset.treeKey = `${delta < 0 ? "up" : "down"}:${board.id}`;
        control.setAttribute("aria-label", `${label} el tablero ${board.name}`);
        control.title = `${label} tablero`;
        control.disabled = delta < 0 ? position === 0 : position === workspace.boards.length - 1;
        order.append(control);
      }
      summary.append(order);
    }
    if (board.id === activeBoard.id) summary.setAttribute("aria-current", "true");
    return node;
  });
  get("board-tree").replaceChildren(...tree);
  if (focused) {
    const target = get("board-tree").querySelector(`[data-tree-key="${CSS.escape(focused)}"]`);
    target?.closest(".tree-order")?.parentElement.classList.add("ordering");
    // Si el botón quedó desactivado (primer o último lugar), el foco pasa al otro botón del mismo tablero.
    const fallback = target?.disabled ? target.parentElement.querySelector(".tree-move:not(:disabled)") : null;
    (fallback ?? target)?.focus();
  }
}

function reorderBoard(boardId, delta) {
  if (commit((next) => moveBoard(next, boardId, delta)) !== false) render();
}

function render(focusStage = false) {
  const board = currentBoard();
  const icon = appIconSource(appSettings().appIcon);
  get("app-mark").src = icon;
  get("app-favicon").href = icon;
  applyAppearance(appSettings());
  const stages = boardStages(board);
  if (!stages.some((stage) => stage.id === activeStage)) activeStage = stages[0].id;
  const filters = currentFilters(board);
  const today = localDate(new Date());
  renderSummary(board);
  renderSidebar(board, today);
  renderRail(board);
  renderDashboard(board);
  get("boards").replaceChildren(...workspace.boards.map((item) => new Option(item.name, item.id, false, item.id === board.id)));
  get("board-title").textContent = board.name;
  const life = boardLife(board, today);
  const lifeLine = get("board-life");
  lifeLine.replaceChildren();
  if (life) {
    const status = life.state === "before" ? `empieza en ${plural(daysUntil(today, life.start), "día")}`
      : life.state === "ended" ? "periodo terminado" : `${life.remaining === 1 ? "queda 1 día" : `quedan ${life.remaining} días`} · ${life.percent} % transcurrido`;
    const meter = element("span", "life-meter");
    const fill = element("span");
    fill.style.width = life.percent + "%";
    meter.append(fill);
    meter.setAttribute("aria-hidden", "true");
    lifeLine.append(`Vida: ${shortDay(life.start)} – ${shortDay(life.end)} · ${status}`, meter);
    lifeLine.classList.toggle("life-ended", life.state === "ended");
  } else {
    lifeLine.append("Sin periodo de vida · defínelo en Configurar tablero");
    lifeLine.classList.remove("life-ended");
  }
  get("stages").replaceChildren();
  get("columns").replaceChildren();
  for (const [position, stage] of stages.entries()) {
    const stageTasks = board.tasks.filter((task) => task.stage === stage.id && isTopLevel(board, task));
    const tasks = stageTasks.filter((task) => matchesFilters(task, stage, filters, today));
    const tab = button("", `${stage.name} · ${tasks.length}`, () => {
      activeStage = stage.id;
      render(true);
    });
    tab.setAttribute("aria-pressed", String(stage.id === activeStage));
    tab.setAttribute("aria-controls", "column-" + stage.id);
    tab.dataset.dropStage = stage.id;
    get("stages").append(tab);
    if (focusStage && stage.id === activeStage) tab.focus();

    const column = element("section", stage.id === activeStage ? "column active" : "column");
    column.id = "column-" + stage.id;
    column.dataset.stage = stage.id;
    column.dataset.dropStage = stage.id;
    column.classList.toggle("complete", Boolean(stage.complete));
    if (stage.color) {
      column.classList.add("custom-color");
      column.style.setProperty("--stage-bg", stage.color);
      column.style.setProperty("--stage-ink", readableInk(stage.color));
    }
    const heading = element("h3", "", stage.name);
    heading.id = "heading-" + stage.id;
    column.setAttribute("aria-labelledby", heading.id);
    const header = element("header", "column-header");
    const controls = element("div", "column-actions");
    controls.append(element("span", "count", tasks.length));
    if (stages.length > 1) {
      const handle = button("column-move drag-handle", "⠿", () => {});
      handle.title = "Arrastra la columna a otro estado o usa las flechas del teclado";
      handle.setAttribute("aria-label", `Reordenar columna ${stage.name}`);
      handle.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
      handle.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const destination = stages[position + (event.key === "ArrowLeft" ? -1 : 1)];
        if (destination) moveColumn(board.id, stage.id, destination.id);
      });
      enableDrag(handle, column, {
        title: stage.name, stageId: stage.id, boardId: board.id,
        onDrop: (destination) => moveColumn(board.id, stage.id, destination)
      });
      controls.append(handle);
    }
    header.append(heading, controls);
    const cards = element("div", "cards");
    cards.append(...tasks.map((task) => card(task, stage, today, stageTasks)));
    if (!tasks.length) cards.append(element("p", "empty", filters.active ? "Sin coincidencias" : "Sin tareas en este estado"));
    if (composerStage === stage.id) {
      const form = composer(stage);
      column.append(header, cards, form);
    } else {
      const add = button("add", "＋ Añadir tarea", () => {
        composerStage = stage.id;
        render();
        document.querySelector(`#column-${CSS.escape(stage.id)} .composer textarea`)?.focus();
      });
      column.append(header, cards, add);
    }
    get("columns").append(column);
  }
  const topTasks = board.tasks.filter((task) => isTopLevel(board, task));
  get("filter-summary").textContent = filters.active ? `Filtros activos · ${topTasks.filter((task) => matchesFilters(task, boardStages(board).find((item) => item.id === task.stage), filters, today)).length} de ${topTasks.length} tareas` : "";
  get("clear-filters").hidden = !filters.active;
}

function currentFilters(board) {
  const owner = get("filter-owner");
  const selected = owner.value;
  const names = new Map();
  for (const item of board.owners ?? []) names.set(normalize(item.name), item.name);
  for (const task of board.tasks) for (const name of taskOwners(task)) if (!names.has(normalize(name))) names.set(normalize(name), name);
  owner.replaceChildren(new Option("Todos", ""), new Option("Sin responsable", "-"),
    ...[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([key, name]) => new Option(name, key)));
  owner.value = [...owner.options].some((option) => option.value === selected) ? selected : "";
  const priorityFilter = get("filter-priority");
  const chosenPriority = priorityFilter.value;
  const priorityNames = [...new Set([...boardPriorities(board), ...board.tasks.map((task) => task.priority).filter(Boolean)])];
  priorityFilter.replaceChildren(new Option("Todas", ""), ...priorityNames.map((name) => new Option(name, name)), new Option("Sin prioridad", "-"));
  priorityFilter.value = [...priorityFilter.options].some((option) => option.value === chosenPriority) ? chosenPriority : "";
  const filters = {
    search: normalize(get("search").value.trim()),
    owner: owner.value,
    priority: get("filter-priority").value,
    attention: get("filter-attention").checked
  };
  filters.active = Boolean(filters.search || filters.owner || filters.priority || filters.attention);
  return filters;
}

function ownerProfile(board, name) {
  return board?.owners?.find((owner) => normalize(owner.name) === normalize(name.trim()));
}

function selectedOwners() {
  return [...get("task-owners").querySelectorAll("input:checked")].map((input) => input.value);
}

function refreshTaskOwners(board, selected = selectedOwners()) {
  const chosen = taskOwners({ owners: selected }).map((name) => ownerProfile(board, name)?.name ?? name);
  const keys = new Set(chosen.map(normalize));
  const entries = (board?.owners ?? []).map((owner) => ({ name: owner.name, color: owner.color, email: owner.email }));
  for (const name of chosen) if (!entries.some((entry) => normalize(entry.name) === normalize(name))) entries.push({ name, extra: true });
  const list = get("task-owners");
  list.replaceChildren(...entries.map((entry) => {
    const label = element("label", "owner-chip");
    const input = element("input");
    input.type = "checkbox";
    input.name = "owners";
    input.value = entry.name;
    input.checked = keys.has(normalize(entry.name));
    const swatch = element("span", "owner-color");
    swatch.style.backgroundColor = entry.color ?? "#8a8f98";
    swatch.setAttribute("aria-hidden", "true");
    label.append(input, swatch, element("span", "", entry.name + (entry.extra ? " (fuera del directorio)" : "")));
    if (entry.email) label.title = entry.email;
    return label;
  }));
  if (!entries.length) list.append(element("span", "muted", "Aún no hay responsables. Créalos con ＋."));
  const emails = chosen.map((name) => ownerProfile(board, name)?.email).filter(Boolean);
  get("task-owner-profile").textContent = chosen.length
    ? `${chosen.length} ${chosen.length === 1 ? "seleccionado" : "seleccionados"}${emails.length ? " · " + emails.join(", ") : ""}`
    : "Sin responsable";
}

function openTask(stage, task) {
  editingTask = { boardId: currentBoard().id, taskId: task?.id, initialOwners: JSON.stringify(taskOwners(task)) };
  taskForm.reset();
  applySectionState();
  checklistDraft = structuredClone(task?.checklist ?? []);
  get("checklist-text").value = "";
  get("subtask-title").value = "";
  get("task-stage").replaceChildren(...boardStages(currentBoard()).map((item) => new Option(item.name, item.id)));
  taskForm.elements.title.setCustomValidity("");
  get("task-heading").textContent = task ? (task.parentId ? "Editar subtarea" : "Editar tarea") : "Nueva tarea";
  get("delete-task").hidden = !task;
  closeMovePanel();
  get("move-task").hidden = !task || Boolean(task.parentId) || workspace.boards.length < 2;
  taskForm.elements.title.value = task?.title ?? "";
  descriptionEditor.set(task?.description ?? "");
  taskForm.elements.stage.value = stage;
  taskForm.elements.due.value = task?.due ?? "";
  taskForm.elements.startDate.value = task?.startDate ?? "";
  taskForm.elements.due.setCustomValidity("");
  populatePriorities(currentBoard(), task?.priority ?? "");
  closeQuickCreate();
  const sprints = currentBoard().sprints ?? [];
  taskForm.elements.sprintId.replaceChildren(new Option("Sin sprint", ""), ...sprints.map((sprint) => new Option(sprint.name, sprint.id)));
  taskForm.elements.sprintId.value = task ? task.sprintId ?? "" : defaultSprintFor(currentBoard());
  populatePoints(task?.points ?? "");
  for (const field of ["blocked", "epic"]) taskForm.elements[field].value = task?.[field] ?? "";
  const kind = taskKind(currentBoard(), task);
  taskForm.elements.kindEpic.checked = kind === "epic";
  taskForm.elements.kindDelivery.checked = kind === "delivery";
  taskForm.elements.kindEpic.disabled = Boolean(task?.parentId);
  taskForm.elements.kindEpic.closest("label").title = task?.parentId ? "Una subtarea no puede ser épica" : "";
  updateRelationsCount();
  refreshTaskOwners(currentBoard(), taskOwners(task));
  updateStatusEmail();
  renderChecklist();
  loadMeeting(task);
  renderSubtasks();
  updateTaskLife();
  updateRelationsCount();
  editingTask.snapshot = taskSnapshot();
  if (!taskDialog.open) taskDialog.showModal();
}

// Secciones plegables del editor: se recuerda cuáles dejó abiertas la persona.
const sectionKey = "pulso.taskSections";
function sectionState() {
  try {
    return JSON.parse(localStorage.getItem(sectionKey)) ?? {};
  } catch {
    return {};
  }
}
const sectionDefaults = new Map([...taskForm.querySelectorAll(".task-section")].map((section) => [section.dataset.section, section.open]));
function applySectionState() {
  const state = sectionState();
  for (const section of taskForm.querySelectorAll(".task-section")) {
    section.open = state[section.dataset.section] ?? sectionDefaults.get(section.dataset.section);
  }
}
for (const section of taskForm.querySelectorAll(".task-section")) {
  section.addEventListener("toggle", () => {
    const state = sectionState();
    state[section.dataset.section] = section.open;
    try {
      localStorage.setItem(sectionKey, JSON.stringify(state));
    } catch {
      // Sin almacenamiento disponible: el estado solo dura esta sesión.
    }
  });
}
taskForm.addEventListener("invalid", (event) => {
  const section = event.target.closest(".task-section");
  if (section) section.open = true;
}, true);

function editingBoard() {
  return workspace.boards.find((item) => item.id === editingTask?.boardId);
}

function editingStoredTask() {
  return editingBoard()?.tasks.find((item) => item.id === editingTask?.taskId);
}

function taskSnapshot() {
  const values = [...new FormData(taskForm)];
  return JSON.stringify([values, cleanChecklist(checklistDraft), meetingDraft]);
}

function taskChanged() {
  return !editingTask?.taskId || taskSnapshot() !== editingTask.snapshot;
}


function updateTaskLife() {
  const hint = get("task-life");
  const board = editingBoard();
  const today = localDate(new Date());
  const info = taskLife(board, { due: taskForm.elements.due.value }, today);
  hint.classList.remove("life-late");
  if (!info) {
    hint.textContent = "Define el inicio y el fin del tablero en Configurar tablero para ver la vida remanente.";
    return;
  }
  const { life, margin } = info;
  const lifeText = life.state === "ended" ? `El tablero terminó el ${shortDay(life.end)}.`
    : `El tablero termina el ${shortDay(life.end)}; le ${life.remaining === 1 ? "queda 1 día" : `quedan ${life.remaining} días`}.`;
  if (margin === null) {
    hint.textContent = lifeText + " Indica el vencimiento para ver la vida remanente de la tarea.";
  } else if (margin < 0) {
    hint.classList.add("life-late");
    hint.textContent = `${lifeText} Esta tarea vence ${plural(-margin, "día")} después del fin del tablero.`;
  } else {
    const working = workingDaysBetween(taskForm.elements.due.value, life.end, appSettings().calendar);
    hint.textContent = `${lifeText} Vida remanente al vencer esta tarea: ${plural(margin, "día")} (${working} ${working === 1 ? "hábil" : "hábiles"}).`;
  }
}
taskForm.elements.due.addEventListener("input", updateTaskLife);

function populatePoints(current) {
  const picker = taskForm.elements.points;
  const value = current === null || current === undefined ? "" : String(current);
  const options = [new Option("Sin puntos", ""), ...storyPoints.map((point) => new Option(String(point), String(point)))];
  if (value && !storyPoints.map(String).includes(value)) options.push(new Option(value + " (valor anterior)", value));
  picker.replaceChildren(...options);
  picker.value = value;
}

function updateRelationsCount() {
  const kind = taskForm.elements.kindEpic.checked ? "Épica" : taskForm.elements.kindDelivery.checked ? "Entrega" : "";
  const labels = [kind, taskForm.elements.hasMeeting.checked ? "Reunión" : ""].filter(Boolean);
  get("relations-count").textContent = labels.length ? `(${labels.join(" · ")})` : "";
  updateKindSections();
}

function updateKindSections() {
  const epic = taskForm.elements.kindEpic.checked;
  const delivery = taskForm.elements.kindDelivery.checked;
  for (const [id, active, hint] of [["subtasks-section", epic, "subtasks-off"], [null, delivery, "checklist-off"]]) {
    const section = id ? get(id) : taskForm.querySelector('[data-section="checklist"]');
    section.classList.toggle("section-off", !active);
    section.querySelector(".section-body").inert = !active;
    get(hint).hidden = active;
  }
}

for (const [name, other] of [["kindEpic", "kindDelivery"], ["kindDelivery", "kindEpic"]]) {
  taskForm.elements[name].addEventListener("change", (event) => {
    if (event.target.checked) taskForm.elements[other].checked = false;
    updateRelationsCount();
  });
}

// Lista de chequeo: se edita como borrador y se guarda con la tarea.
let checklistDraft = [];
function renderChecklist(focusId) {
  const list = get("checklist");
  list.replaceChildren();
  for (const item of checklistDraft) {
    const row = element("li", item.done ? "check-item done" : "check-item");
    const box = element("input");
    box.type = "checkbox";
    box.checked = item.done;
    box.setAttribute("aria-label", "Hecho: " + (item.text || "elemento"));
    box.addEventListener("change", () => {
      item.done = box.checked;
      row.classList.toggle("done", item.done);
      updateChecklistProgress();
    });
    const text = element("input", "check-text");
    text.value = item.text;
    text.maxLength = 200;
    text.setAttribute("aria-label", "Elemento de la lista de chequeo");
    text.addEventListener("input", () => {
      item.text = text.value;
      box.setAttribute("aria-label", "Hecho: " + (item.text || "elemento"));
    });
    text.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        get("checklist-text").focus();
      }
    });
    const remove = button("quiet check-remove", "×", () => {
      const position = checklistDraft.indexOf(item);
      checklistDraft.splice(position, 1);
      renderChecklist(checklistDraft[Math.min(position, checklistDraft.length - 1)]?.id ?? "new");
    });
    remove.setAttribute("aria-label", "Quitar: " + (item.text || "elemento"));
    remove.title = "Quitar elemento";
    row.append(box, text, remove);
    list.append(row);
    if (item.id === focusId) text.focus();
  }
  if (focusId === "new") get("checklist-text").focus();
  updateChecklistProgress();
}

function updateChecklistProgress() {
  const { done, total } = checklistProgress({ checklist: checklistDraft });
  get("checklist-count").textContent = total ? `(${done}/${total})` : "";
  get("checklist-bar").style.width = total ? Math.round(done / total * 100) + "%" : "0";
  get("checklist-bar").parentElement.hidden = !total;
}

function addChecklistItem() {
  const input = get("checklist-text");
  const text = input.value.trim();
  if (!text) {
    input.focus();
    return;
  }
  checklistDraft.push({ id: crypto.randomUUID(), text, done: false });
  input.value = "";
  renderChecklist();
  input.focus();
}
get("add-check").addEventListener("click", addChecklistItem);
get("checklist-text").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addChecklistItem();
});

// Reunión: se activa con Relaciones › Reuniones; los compromisos se editan como borrador y se guardan con la tarea.
let meetingDraft = [];
function loadMeeting(task) {
  const meeting = cleanMeeting(task?.meeting);
  taskForm.elements.hasMeeting.checked = Boolean(meeting);
  taskForm.elements.meetingDate.value = meeting?.date ?? "";
  taskForm.elements.meetingTopic.value = meeting?.topic ?? "";
  taskForm.elements.meetingParticipants.value = meeting?.participants.join(", ") ?? "";
  meetingDraft = structuredClone(meeting?.commitments ?? []);
  get("commitment-text").value = "";
  get("commitment-due").value = "";
  get("meeting-person").value = "";
  renderMeetingPeople();
  renderCommitments();
  refreshParticipantPickers();
  updateMeetingSection();
  updateRelationsCount();
}

function updateMeetingSection() {
  const active = taskForm.elements.hasMeeting.checked;
  const section = get("meeting-section");
  section.hidden = !active;
  section.querySelector(".section-body").inert = !active;
}
taskForm.elements.hasMeeting.addEventListener("change", () => {
  updateMeetingSection();
  updateRelationsCount();
  if (taskForm.elements.hasMeeting.checked) {
    get("meeting-section").open = true;
    if (!taskForm.elements.meetingDate.value) taskForm.elements.meetingDate.focus();
  }
});

function renderCommitments(focusId) {
  const list = get("commitment-list");
  const today = localDate(new Date());
  list.replaceChildren(...meetingDraft.map((item) => {
    const row = element("li", "check-item commitment-item" + (item.done ? " done" : ""));
    const box = element("input");
    box.type = "checkbox";
    box.checked = item.done;
    box.setAttribute("aria-label", "Cumplido: " + (item.text || "compromiso"));
    const text = element("input", "check-text");
    text.value = item.text;
    text.maxLength = 200;
    text.setAttribute("aria-label", "Compromiso");
    text.title = item.text;
    const due = element("input", "commitment-date");
    due.type = "date";
    due.value = item.due ?? "";
    due.setAttribute("aria-label", "Fecha del compromiso");
    due.title = "Fecha del compromiso";
    const mark = () => {
      row.classList.toggle("done", item.done);
      row.classList.toggle("late", !item.done && Boolean(item.due) && item.due < today);
    };
    mark();
    box.addEventListener("change", () => { item.done = box.checked; mark(); updateCommitmentCount(); });
    text.addEventListener("input", () => { item.text = text.value; });
    due.addEventListener("input", () => { item.due = due.value; mark(); });
    const remove = button("quiet check-remove", "×", () => {
      const position = meetingDraft.indexOf(item);
      meetingDraft.splice(position, 1);
      renderCommitments(meetingDraft[Math.min(position, meetingDraft.length - 1)]?.id ?? "new");
    });
    remove.setAttribute("aria-label", "Quitar compromiso: " + (item.text || "compromiso"));
    remove.title = "Quitar compromiso";
    const owner = element("select", "commitment-owner");
    owner.replaceChildren(...participantOptions(item.owner));
    owner.value = item.owner ?? "";
    owner.setAttribute("aria-label", "Participante responsable del compromiso");
    owner.title = "Participante responsable";
    owner.addEventListener("change", () => { item.owner = owner.value; });
    row.append(box, text, remove, owner, due);
    if (item.id === focusId) queueMicrotask(() => text.focus());
    return row;
  }));
  if (focusId === "new") get("commitment-text").focus();
  updateCommitmentCount();
}

// Participantes escritos en la reunión (separados por comas), más el valor anterior si ya no está en la lista.
function meetingParticipants() {
  return [...new Set(taskForm.elements.meetingParticipants.value.split(/[,;\n]/).map((name) => name.trim()).filter(Boolean))];
}
function participantOptions(current = "") {
  const names = meetingParticipants();
  const options = [new Option(names.length ? "Asignar a…" : "Elige participantes arriba", ""), ...names.map((name) => new Option(name, name))];
  if (current && !names.includes(current)) options.push(new Option(current + " (ya no participa)", current));
  return options;
}
function refreshParticipantPickers() {
  const picker = get("commitment-owner");
  const chosen = picker.value;
  picker.replaceChildren(...participantOptions());
  picker.value = meetingParticipants().includes(chosen) ? chosen : "";
  for (const [index, select] of [...get("commitment-list").querySelectorAll(".commitment-owner")].entries()) {
    const current = meetingDraft[index]?.owner ?? "";
    select.replaceChildren(...participantOptions(current));
    select.value = current;
  }
}
// Participantes: varias personas, como fichas (directorio de responsables + personas externas).
function renderMeetingPeople() {
  const chosen = meetingParticipants();
  const keys = new Set(chosen.map(normalize));
  const names = (editingBoard()?.owners ?? workspace.owners ?? []).map((owner) => owner?.name ?? owner).filter(Boolean);
  for (const name of chosen) if (!names.some((item) => normalize(item) === normalize(name))) names.push(name);
  get("meeting-people").replaceChildren(...names.map((name) => {
    const label = element("label", "owner-chip");
    const input = element("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = keys.has(normalize(name));
    input.addEventListener("change", () => setMeetingParticipants(
      [...get("meeting-people").querySelectorAll("input:checked")].map((box) => box.value)));
    label.append(input, element("span", "", name));
    return label;
  }));
  if (!names.length) get("meeting-people").append(element("span", "muted", "Sin personas en el directorio: agrégalas abajo."));
  get("meeting-people-count").textContent = chosen.length ? `${chosen.length} ${chosen.length === 1 ? "persona" : "personas"}` : "";
}
function setMeetingParticipants(names) {
  taskForm.elements.meetingParticipants.value = [...new Set(names.map((name) => name.trim()).filter(Boolean))].join(", ");
  get("meeting-people-count").textContent = names.length ? `${names.length} ${names.length === 1 ? "persona" : "personas"}` : "";
  refreshParticipantPickers();
}
function addMeetingPerson() {
  const input = get("meeting-person");
  const name = input.value.trim().replace(/[,;]/g, " ");
  if (!name) return input.focus();
  setMeetingParticipants([...meetingParticipants(), name]);
  renderMeetingPeople();
  input.value = "";
  input.focus();
}
get("add-meeting-person").addEventListener("click", addMeetingPerson);
get("meeting-person").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addMeetingPerson();
});

function updateCommitmentCount() {
  const { done, total } = commitmentProgress({ meeting: { commitments: meetingDraft } });
  get("meeting-count").textContent = total ? `(${done}/${total} compromisos)` : "";
}

function addCommitment() {
  const input = get("commitment-text");
  const text = input.value.trim();
  if (!text) {
    input.focus();
    return;
  }
  meetingDraft.push({ id: crypto.randomUUID(), text, due: get("commitment-due").value, owner: get("commitment-owner").value, done: false });
  input.value = "";
  get("commitment-due").value = "";
  renderCommitments();
  input.focus();
}
get("add-commitment").addEventListener("click", addCommitment);
for (const id of ["commitment-text", "commitment-due", "commitment-owner"]) {
  get(id).addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addCommitment();
  });
}

// Subtareas: tareas completas enlazadas a la principal con parentId (un solo nivel).
function renderSubtasks() {
  const board = editingBoard();
  const task = editingStoredTask();
  const parent = parentTask(board, task);
  const section = get("subtasks-section");
  const parentLine = get("task-parent");
  section.hidden = Boolean(parent);
  parentLine.hidden = !parent;
  parentLine.replaceChildren();
  if (parent) {
    parentLine.append("Subtarea de ", button("link-button", "«" + parent.title + "»", () => switchTask(parent.id)));
    return;
  }
  const stages = boardStages(board);
  const children = subtasksOf(board, task?.id);
  const list = get("subtask-list");
  list.replaceChildren(...children.map((child) => {
    const stage = stages.find((item) => item.id === child.stage);
    const row = element("li", stage?.complete ? "subtask done" : "subtask");
    const open = button("subtask-open", "", () => switchTask(child.id));
    open.append(element("span", "subtask-mark", stage?.complete ? "✓" : "○"), element("span", "subtask-name", child.title));
    const details = [stage?.name ?? "Sin estado", taskOwners(child).join(", "), child.due && dateFormat.format(new Date(child.due + "T00:00:00")).replace(/ de \d{4}$/, "")].filter(Boolean);
    open.append(element("small", "subtask-meta", details.join(" · ")));
    open.title = "Abrir subtarea: " + child.title;
    row.append(open);
    return row;
  }));
  const progress = subtaskProgress(board, task?.id);
  get("subtasks-count").textContent = progress.total ? `(${progress.done}/${progress.total})` : "";
  get("subtask-hint").textContent = task
    ? "Cada subtarea tiene los mismos campos que una tarea. Púlsala para editarla."
    : "Al añadir la primera subtarea se guarda esta tarea.";
}

function switchTask(taskId) {
  if (taskChanged() && !saveTask(null, { stay: true })) return;
  const board = editingBoard();
  const task = board?.tasks.find((item) => item.id === taskId);
  if (!task) return;
  openTask(task.stage, task);
  taskForm.elements.title.focus();
}

function addSubtask() {
  const input = get("subtask-title");
  const title = input.value.trim();
  if (!title) {
    input.focus();
    return;
  }
  if (taskChanged() && !saveTask(null, { stay: true })) return;
  const { boardId, taskId } = editingTask;
  const id = crypto.randomUUID();
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    const parent = board.tasks.find((item) => item.id === taskId);
    if (!parent) throw new Error("La tarea principal ya no existe");
    const stage = boardStages(board)[0].id;
    const child = { id, title, description: "", stage, parentId: parent.id, sprintId: parent.sprintId ?? defaultSprintFor(board),
      owner: parent.owner ?? "", owners: taskOwners(parent), epic: parent.epic ?? "", priority: "", startDate: "", due: "", blocked: "", points: "", dependsOn: [], checklist: [] };
    recordStage(child, stage, boardStages(board));
    board.tasks.push(child);
  })) {
    alert(get("status").textContent);
    return;
  }
  input.value = "";
  render();
  renderSubtasks();
  updateStatusEmail();
  get("move-status").textContent = `Se añadió la subtarea «${title}».`;
  input.focus();
}
get("add-subtask").addEventListener("click", addSubtask);
get("subtask-title").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addSubtask();
});

let statusEmailDraft = null;

// Copia el correo en HTML (títulos, indicadores y barras) y abre Gmail para pegarlo; sin portapapeles usa el texto plano.
async function copyStatusEmail(email) {
  await navigator.clipboard.write([new ClipboardItem({
    "text/html": new Blob([email.html], { type: "text/html" }),
    "text/plain": new Blob([email.body], { type: "text/plain" })
  })]);
}

get("email-task").addEventListener("click", (event) => {
  const email = statusEmailDraft;
  if (!email || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") return;
  event.preventDefault();
  const copying = copyStatusEmail(email);
  const query = new URLSearchParams({ view: "cm", fs: "1", to: email.to, su: email.subject });
  window.open(`https://mail.google.com/mail/?${query}`, "_blank", "noopener");
  copying
    .then(() => showToast("Informe copiado. En Gmail, haz clic en el cuerpo del mensaje y pulsa Ctrl+V.", "Copiar de nuevo", () => copyStatusEmail(email).catch(() => {})))
    .catch(() => showToast("No se pudo copiar el informe con formato.", "Reintentar", () => copyStatusEmail(email).catch(() => {})));
});

function updateStatusEmail() {
  const link = get("email-task");
  const hint = get("email-task-hint");
  const board = workspace.boards.find((item) => item.id === editingTask?.boardId);
  const task = board?.tasks.find((item) => item.id === editingTask.taskId);
  link.hidden = hint.hidden = !task;
  if (!task) return;
  const email = statusEmail(board, task, localDate(new Date()));
  const ready = Boolean(email.to);
  link.toggleAttribute("aria-disabled", !ready);
  if (ready) {
    const query = new URLSearchParams({ view: "cm", fs: "1", to: email.to, su: email.subject, body: email.body });
    link.href = `https://mail.google.com/mail/?${query}`;
  } else {
    link.removeAttribute("href");
  }
  statusEmailDraft = ready ? email : null;
  hint.textContent = ready
    ? `Copia el informe con formato y abre Gmail con un mensaje para ${email.to}. Pega con Ctrl+V en el cuerpo, revísalo y pulsa Enviar.`
    : !taskOwners(task).length
      ? "Asigna y guarda un responsable para enviarle el estado por correo."
      : `Añade el correo de ${ownerNames(taskOwners(task))} en Configurar tablero › Responsables.`;
}

function populatePriorities(board, selected) {
  const names = [...boardPriorities(board)];
  if (selected && !names.includes(selected)) names.push(selected);
  taskForm.elements.priority.replaceChildren(new Option("Sin prioridad", ""), ...names.map((name) => new Option(name, name)));
  taskForm.elements.priority.value = selected;
}

function populateTaskSprints(board, selected) {
  taskForm.elements.sprintId.replaceChildren(new Option("Sin sprint", ""), ...(board.sprints ?? []).map((sprint) => new Option(sprint.name, sprint.id)));
  taskForm.elements.sprintId.value = selected;
}

function closeQuickCreate() {
  taskForm.querySelector(".quick-create")?.remove();
  for (const item of taskForm.querySelectorAll(".add-option")) item.setAttribute("aria-expanded", "false");
}

const quickCreateFields = {
  stage: { title: "Nuevo estado", fields: [["name", "Nombre del estado", "text", 40], ["complete", "Cuenta como tarea hecha", "checkbox"]] },
  owner: { title: "Nuevo responsable", fields: [["name", "Nombre", "text", 60], ["email", "Correo electrónico (opcional)", "email", 254], ["color", "Color", "color"]] },
  sprint: { title: "Nuevo sprint (una semana)", fields: [["start", "Semana que incluye el día", "date"], ["name", "Nombre", "text", 60], ["end", "Hasta", "date"]] },
  priority: { title: "Nueva prioridad", fields: [["name", "Nombre de la prioridad", "text", 30]] }
};

function openQuickCreate(trigger) {
  const kind = trigger.dataset.create;
  const wasOpen = trigger.getAttribute("aria-expanded") === "true";
  closeQuickCreate();
  if (wasOpen) return;
  const board = workspace.boards.find((item) => item.id === editingTask.boardId);
  const config = quickCreateFields[kind];
  const panel = element("div", "quick-create");
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", config.title);
  panel.append(element("strong", "", config.title));
  const inputs = {};
  const suggestion = kind === "sprint" ? sprintDraft(workspace, localDate(new Date())) : {};
  for (const [key, label, type, length] of config.fields) {
    const field = element("label", type === "checkbox" ? "quick-check" : "", label);
    const input = element("input");
    input.type = type;
    if (length) input.maxLength = length;
    if (type === "color") input.value = ownerColors[(board.owners?.length ?? 0) % ownerColors.length];
    if (suggestion[key]) input.value = suggestion[key];
    inputs[key] = input;
    // Sprints semanales: nombre y fin salen de la semana elegida.
    if (kind === "sprint" && key !== "start") input.readOnly = true;
    if (kind === "sprint" && key === "start") {
      input.addEventListener("change", () => {
        if (!input.value) return;
        const week = weekFor(input.value, weekStartOf(workspace));
        input.value = week.start;
        inputs.name.value = week.name;
        inputs.end.value = week.end;
      });
    }
    if (type === "checkbox") field.prepend(input);
    else field.append(input);
    panel.append(field);
  }
  const error = element("p", "quick-error");
  error.setAttribute("role", "alert");
  const actions = element("div", "quick-actions");
  const create = button("primary", "Crear", () => quickCreate(kind, inputs, error, trigger));
  const cancel = button("quiet", "Cancelar", () => {
    closeQuickCreate();
    trigger.focus();
  });
  actions.append(create, cancel);
  panel.append(error, actions);
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.tagName === "INPUT") {
      event.preventDefault();
      create.click();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel.click();
    }
  });
  trigger.setAttribute("aria-expanded", "true");
  (trigger.closest(".fields") ?? trigger.closest(".pick")).after(panel);
  inputs.name.focus();
  inputs.name.select();
}

function quickCreate(kind, inputs, error, trigger) {
  if (kind === "sprint" && inputs.start.value) {
    const week = weekFor(inputs.start.value, weekStartOf(workspace));
    Object.assign(inputs.start, { value: week.start });
    inputs.name.value = week.name;
    inputs.end.value = week.end;
    const problem = sprintProblem(workspace, week);
    if (problem) {
      error.textContent = problem;
      inputs.start.focus();
      return;
    }
  }
  const name = inputs.name.value.trim();
  const boardId = editingTask.boardId;
  const board = workspace.boards.find((item) => item.id === boardId);
  error.textContent = "";
  if (!name) {
    error.textContent = "Escribe un nombre.";
    inputs.name.focus();
    return;
  }
  const existing = {
    stage: boardStages(board).map((item) => item.name),
    owner: (board.owners ?? []).map((item) => item.name),
    sprint: (workspace.sprints ?? []).map((item) => item.name),
    priority: boardPriorities(board)
  }[kind];
  if (nameTaken(existing, name)) {
    error.textContent = "Ya existe una opción con ese nombre.";
    inputs.name.focus();
    return;
  }
  if (kind === "owner" && inputs.email.value && !inputs.email.checkValidity()) {
    error.textContent = "Revisa el correo electrónico.";
    inputs.email.focus();
    return;
  }
  if (kind === "sprint" && (!inputs.start.value || !inputs.end.value || inputs.start.value > inputs.end.value)) {
    error.textContent = "Indica fechas válidas: el final debe ser igual o posterior al inicio.";
    inputs.start.focus();
    return;
  }
  const id = crypto.randomUUID();
  if (!commit((next) => {
    const stored = next.boards.find((item) => item.id === boardId);
    if (kind === "stage") stored.stages = [...boardStages(stored), { id, name, complete: inputs.complete.checked }];
    if (kind === "owner") stored.owners = [...(stored.owners ?? []), { id, name, email: inputs.email.value.trim(), color: inputs.color.value }];
    if (kind === "sprint") next.sprints = [...(next.sprints ?? []), { id, name, start: inputs.start.value, end: inputs.end.value, goal: draftGoal(next, inputs.start.value) }];
    if (kind === "priority") stored.priorities = [...boardPriorities(stored), name];
  })) {
    error.textContent = get("status").textContent;
    return;
  }
  const updated = workspace.boards.find((item) => item.id === boardId);
  if (kind === "stage") {
    get("task-stage").replaceChildren(...boardStages(updated).map((item) => new Option(item.name, item.id)));
    taskForm.elements.stage.value = id;
  } else if (kind === "owner") {
    refreshTaskOwners(updated, [...selectedOwners(), name]);
    editingTask.initialOwners = null;
  } else if (kind === "sprint") {
    populateTaskSprints(updated, id);
  } else {
    populatePriorities(updated, name);
  }
  closeQuickCreate();
  render();
  get("move-status").textContent = `Se creó «${name}». Guarda la tarea para aplicarlo.`;
  const pick = trigger.closest(".pick");
  (kind === "owner" ? pick.querySelector(`#task-owners input[value="${CSS.escape(name)}"]`) : pick.querySelector("select"))?.focus();
}

for (const trigger of taskForm.querySelectorAll(".add-option")) {
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", () => openQuickCreate(trigger));
}

function trimmedValue(input) {
  const value = input.value.trim();
  input.setCustomValidity(value ? "" : "Escribe un nombre antes de guardar.");
  input.reportValidity();
  return value;
}

function saveTask(event, { stay = false } = {}) {
  event?.preventDefault();
  const title = trimmedValue(taskForm.elements.title);
  if (!title) return false;
  const values = Object.fromEntries(new FormData(taskForm));
  if (values.startDate && values.due && values.startDate > values.due) {
    taskForm.elements.due.setCustomValidity("El vencimiento debe ser igual o posterior al inicio previsto.");
    taskForm.elements.due.closest(".task-section").open = true;
    taskForm.elements.due.reportValidity();
    return false;
  }
  const { boardId, taskId, initialOwners } = editingTask;
  delete values.owners;
  delete values.dependsOn;
  const kind = values.kindEpic ? "epic" : values.kindDelivery ? "delivery" : "";
  delete values.kindEpic;
  delete values.kindDelivery;
  const meeting = values.hasMeeting ? cleanMeeting({ date: values.meetingDate, topic: values.meetingTopic,
    participants: values.meetingParticipants, commitments: meetingDraft }) : null;
  for (const field of ["hasMeeting", "meetingDate", "meetingTopic", "meetingParticipants"]) delete values[field];
  const chosenOwners = taskOwners({ owners: selectedOwners() });
  const task = { ...values, title, description: values.description, id: taskId ?? crypto.randomUUID(),
    kind, checklist: cleanChecklist(checklistDraft), meeting };
  // «Depende de» ya no se edita aquí: se conservan las dependencias guardadas (se ven y ajustan en el Gantt).
  if (!taskId) task.dependsOn = [];
  for (const field of ["blocked", "epic"]) task[field] = task[field].trim();
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    if (!boardStages(board).some((stage) => stage.id === task.stage)) throw new Error("El estado ya no existe");
    if (task.sprintId && !board.sprints?.some((sprint) => sprint.id === task.sprintId)) throw new Error("El sprint ya no existe");
    setTaskOwners(task, chosenOwners.map((name) => ownerProfile(board, name)?.name ?? name));
    if (!taskId) {
      recordStage(task, task.stage, boardStages(board));
      board.tasks.push(task);
      return;
    }
    const index = board.tasks.findIndex((item) => item.id === taskId);
    if (index < 0) throw new Error("La tarea ya no existe");
    const previous = board.tasks[index];
    if (JSON.stringify(chosenOwners) === initialOwners) setTaskOwners(task, taskOwners(previous));
    Object.assign(task, { ...previous, ...task });
    recordStage(task, task.stage, boardStages(board), previous.history);
    board.tasks[index] = task;
  })) {
    alert(get("status").textContent);
    return false;
  }
  const saved = workspace.boards.find((item) => item.id === boardId).tasks.find((item) => item.id === task.id);
  if (isTopLevel(workspace.boards.find((item) => item.id === boardId), saved)) activeStage = saved.stage;
  get("search").value = "";
  if (stay) {
    editingTask.taskId = saved.id;
    editingTask.initialOwners = JSON.stringify(taskOwners(saved));
    editingTask.snapshot = taskSnapshot();
    get("task-heading").textContent = saved.parentId ? "Editar subtarea" : "Editar tarea";
    get("delete-task").hidden = false;
    get("move-task").hidden = Boolean(saved.parentId) || workspace.boards.length < 2;
    render();
    updateStatusEmail();
    return true;
  }
  taskDialog.close();
  render();
  get("new-task").focus();
  return true;
}

function renderStageEditors(focusId) {
  const editors = get("stage-editors");
  editors.replaceChildren();
  for (const stage of stageDrafts) {
    const row = element("div", "stage-editor");
    const label = element("label", "", "Nombre del estado");
    const name = element("input");
    name.required = true;
    name.maxLength = 40;
    name.value = stage.name;
    name.addEventListener("input", () => {
      stage.name = name.value;
      for (const option of editors.querySelectorAll("option")) {
        if (option.value === stage.id) option.textContent = stage.name.trim() || "Estado nuevo";
      }
    });
    label.append(name);
    const completion = element("label", "completion", "Cuenta como tarea hecha");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(stage.complete);
    checkbox.addEventListener("change", () => { stage.complete = checkbox.checked; });
    completion.prepend(checkbox);
    const colorField = element("div", "stage-color");
    const colorLabel = element("label", "", "Color de fondo");
    const colorInput = element("input");
    colorInput.type = "color";
    colorInput.value = stage.color || "#eff1f6";
    const clearColor = button("quiet", "Sin color", () => {
      stage.color = "";
      colorField.classList.add("no-color");
      clearColor.disabled = true;
    });
    clearColor.disabled = !stage.color;
    colorField.classList.toggle("no-color", !stage.color);
    colorInput.addEventListener("input", () => {
      stage.color = colorInput.value;
      colorField.classList.remove("no-color");
      clearColor.disabled = false;
    });
    colorLabel.append(colorInput);
    colorField.append(colorLabel, clearColor);
    const remove = button("danger", "Eliminar estado", () => {
      stageDrafts = stageDrafts.filter((item) => item.id !== stage.id);
      if (boardStages(currentBoard()).some((item) => item.id === stage.id)) {
        removedStages.push({ id: stage.id, name: stage.name.trim() || "Estado eliminado", target: "" });
      }
      renderStageEditors(stageDrafts[0].id);
    });
    remove.disabled = stageDrafts.length === 1;
    row.append(label, completion, colorField, remove);
    editors.append(row);
    if (stage.id === focusId) name.focus();
  }
  for (const removed of removedStages) {
    const row = element("div", "stage-editor");
    const count = currentBoard().tasks.filter((task) => task.stage === removed.id).length;
    if (count) {
      const label = element("label", "", `Mover tareas de «${removed.name}» a`);
      const target = element("select");
      target.required = true;
      target.append(new Option("Elige un estado", ""), ...stageDrafts.map((item) =>
        new Option(item.name.trim() || "Estado nuevo", item.id)));
      target.value = stageDrafts.some((item) => item.id === removed.target) ? removed.target : "";
      target.addEventListener("change", () => { removed.target = target.value; });
      label.append(target);
      row.append(label);
    } else {
      row.append(element("p", "", `Se eliminará «${removed.name}» al guardar.`));
    }
    editors.append(row);
  }
}

let systemFonts = [];
let ownerDrafts = [];

function renderOwners(focusId) {
  const editors = get("owner-editors");
  editors.replaceChildren();
  for (const owner of ownerDrafts) {
    const row = element("div", "stage-editor");
    for (const [key, label, type, length] of [
      ["name", "Nombre", "text", 60],
      ["email", "Correo electrónico", "email", 254],
      ["color", "Color", "color", 0]
    ]) {
      const field = element("label", "", label);
      const input = element("input");
      input.type = type;
      if (length) input.maxLength = length;
      input.required = true;
      input.value = owner[key];
      input.addEventListener("input", () => { owner[key] = input.value; });
      field.append(input);
      row.append(field);
    }
    row.append(button("danger", "Quitar responsable", () => {
      ownerDrafts = ownerDrafts.filter((item) => item.id !== owner.id);
      renderOwners();
      get("add-owner").focus();
    }));
    editors.append(row);
    if (owner.id === focusId) row.querySelector("input").focus();
  }
}

get("add-owner").addEventListener("click", () => {
  const owner = { id: crypto.randomUUID(), name: "", email: "", color: "#5642c5" };
  ownerDrafts.push(owner);
  renderOwners(owner.id);
});

boardForm.addEventListener("invalid", (event) => {
  const section = event.target.closest(".board-settings");
  if (section) section.open = true;
}, true);

function populateFonts(selected) {
  const options = [...new Set(["Consolas", ...systemFonts, selected])];
  settingsForm.elements.font.replaceChildren(...options.map((name) => new Option(name, name, false, name === selected)));
}

get("load-fonts").addEventListener("click", async () => {
  const status = get("font-status");
  if (typeof window.queryLocalFonts !== "function") {
    status.textContent = "Este navegador no permite listar las fuentes instaladas.";
    return;
  }
  try {
    const fonts = await window.queryLocalFonts();
    systemFonts = [...new Set(fonts.map((font) => font.family))].sort((a, b) => a.localeCompare(b));
    populateFonts(settingsForm.elements.font.value || "Consolas");
    status.textContent = systemFonts.length ? "Fuentes del sistema disponibles." : "No se encontraron fuentes adicionales.";
  } catch {
    status.textContent = "No se pudo acceder a las fuentes del sistema. Revisa el permiso del navegador.";
  }
});

function openBoard(configure) {
  renamingBoard = configure ? currentBoard().id : null;
  boardForm.reset();
  boardForm.elements.name.setCustomValidity("");
  boardForm.elements.name.value = configure ? currentBoard().name : "";
  boardForm.elements.start.value = configure ? currentBoard().start ?? "" : localDate(new Date());
  boardForm.elements.end.value = configure ? currentBoard().end ?? "" : "";
  boardForm.elements.end.setCustomValidity("");
  // En un tablero nuevo el periodo de vida es obligatorio; en los existentes se puede completar después.
  boardForm.elements.start.required = boardForm.elements.end.required = !configure;
  get("board-heading").textContent = configure ? "Configurar tablero" : "Nuevo tablero";
  get("board-error").textContent = "";
  get("stage-settings").hidden = !configure;
  get("owner-settings").hidden = !configure;
  get("general-settings").open = true;
  get("stage-settings").open = false;
  get("owner-settings").open = false;
  ownerDrafts = configure ? structuredClone(currentBoard().owners ?? []) : [];
  renderOwners();
  stageDrafts = configure ? structuredClone(boardStages(currentBoard())) : [];
  removedStages = [];
  renderStageEditors();
  boardDialog.showModal();
}

get("add-stage").addEventListener("click", () => {
  const stage = { id: crypto.randomUUID(), name: "", complete: false };
  stageDrafts.push(stage);
  renderStageEditors(stage.id);
});
for (const dialog of [taskDialog, boardDialog]) {
  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
}
for (const input of [taskForm.elements.title, boardForm.elements.name]) {
  input.addEventListener("input", () => input.setCustomValidity(""));
}
taskForm.addEventListener("submit", saveTask);
for (const input of [boardForm.elements.start, boardForm.elements.end]) {
  input.addEventListener("input", () => boardForm.elements.end.setCustomValidity(""));
}
get("task-owners").addEventListener("change", () => {
  refreshTaskOwners(workspace.boards.find((board) => board.id === editingTask.boardId));
});
for (const name of ["startDate", "due"]) {
  taskForm.elements[name].addEventListener("input", () => taskForm.elements.due.setCustomValidity(""));
}
let toastToken = 0;
function showToast(text, label, action) {
  const toast = get("toast");
  get("toast-text").textContent = text;
  const actionButton = get("toast-action");
  actionButton.textContent = label;
  actionButton.onclick = () => {
    toast.hidden = true;
    action();
  };
  toast.hidden = false;
  const token = ++toastToken;
  setTimeout(() => { if (token === toastToken) toast.hidden = true; }, 7000);
}

function closeMovePanel() {
  get("move-panel").hidden = true;
  get("move-task").setAttribute("aria-expanded", "false");
}

function fillMoveStages() {
  const target = workspace.boards.find((board) => board.id === get("move-board").value);
  const stages = target ? boardStages(target) : [];
  const now = boardStages(editingBoard()).find((stage) => stage.id === editingStoredTask()?.stage);
  get("move-stage").replaceChildren(...stages.map((stage) => new Option(stage.name, stage.id)));
  get("move-stage").value = stages.find((stage) => normalize(stage.name) === normalize(now?.name ?? ""))?.id ?? stages[0]?.id ?? "";
  const children = subtasksOf(editingBoard(), editingTask.taskId).length;
  get("move-hint").textContent = [
    children && `Se moverán también sus ${children} ${children === 1 ? "subtarea" : "subtareas"}.`,
    "Las dependencias con tareas del tablero actual se quitarán.",
    target && `Quedará en el sprint activo de «${target.name}».`
  ].filter(Boolean).join(" ");
}

get("move-task").addEventListener("click", () => {
  if (!get("move-panel").hidden) {
    closeMovePanel();
    return;
  }
  closeQuickCreate();
  const others = workspace.boards.filter((board) => board.id !== editingTask.boardId);
  get("move-board").replaceChildren(...others.map((board) => new Option(board.name, board.id)));
  fillMoveStages();
  get("move-panel").hidden = false;
  get("move-task").setAttribute("aria-expanded", "true");
  get("move-board").focus();
});
get("move-board").addEventListener("change", fillMoveStages);
get("move-cancel").addEventListener("click", () => {
  closeMovePanel();
  get("move-task").focus();
});
get("move-confirm").addEventListener("click", () => {
  if (taskChanged() && !saveTask(null, { stay: true })) return;
  const { boardId, taskId } = editingTask;
  const targetId = get("move-board").value;
  const stageId = get("move-stage").value;
  const title = editingStoredTask()?.title ?? "";
  let count = 0;
  if (!commit((next) => { count = moveTaskToBoard(next, boardId, taskId, targetId, stageId); })) {
    alert(get("status").textContent);
    return;
  }
  const target = workspace.boards.find((board) => board.id === targetId);
  closeMovePanel();
  taskDialog.close();
  render();
  const message = `Se movió «${title}»${count > 1 ? ` con ${count - 1} ${count === 2 ? "subtarea" : "subtareas"}` : ""} a «${target?.name ?? ""}».`;
  get("move-status").textContent = message;
  showToast(message, "Ir al tablero", () => {
    selectBoard(targetId);
    render();
  });
  get("new-task").focus();
});

get("delete-task").addEventListener("click", () => {
  const { boardId, taskId } = editingTask;
  const current = editingBoard();
  const parent = parentTask(current, editingStoredTask());
  const children = subtasksOf(current, taskId).length;
  const question = parent ? "¿Eliminar esta subtarea?"
    : children ? `¿Eliminar esta tarea y sus ${children} ${children === 1 ? "subtarea" : "subtareas"}?` : "¿Eliminar esta tarea?";
  if (!confirm(question)) return;
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    const removed = new Set([taskId, ...subtasksOf(board, taskId).map((task) => task.id)]);
    board.tasks = board.tasks.filter((task) => !removed.has(task.id));
    for (const task of board.tasks) {
      if (task.dependsOn?.some((id) => removed.has(id))) task.dependsOn = task.dependsOn.filter((id) => !removed.has(id));
    }
  })) {
    alert(get("status").textContent);
    return;
  }
  render();
  const stillThere = parent && editingBoard()?.tasks.find((item) => item.id === parent.id);
  if (stillThere) {
    openTask(stillThere.stage, stillThere);
    return;
  }
  taskDialog.close();
  get("new-task").focus();
});
boardForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = trimmedValue(boardForm.elements.name);
  if (!name) return;
  const error = get("board-error");
  error.textContent = "";
  const stages = stageDrafts.map((stage) => ({ ...stage, name: stage.name.trim() }));
  const stageNames = new Set(stages.map((stage) => normalize(stage.name)));
  const owners = ownerDrafts.map((owner) => ({ ...owner, name: owner.name.trim(), email: owner.email.trim() }));
  const ownerNames = new Set(owners.map((owner) => normalize(owner.name)));
  const start = boardForm.elements.start.value;
  const end = boardForm.elements.end.value;
  if (Boolean(start) !== Boolean(end) || (start && end && start > end)) {
    get("general-settings").open = true;
    boardForm.elements.end.setCustomValidity(start > end ? "La fecha de fin debe ser igual o posterior al inicio." : "Indica la fecha de inicio y la de fin.");
    boardForm.elements.end.reportValidity();
    return;
  }
  if (renamingBoard && (ownerNames.has("") || ownerNames.size !== owners.length)) {
    get("owner-settings").open = true;
    error.textContent = "Cada responsable debe tener un nombre distinto y no puede quedar vacío.";
    error.scrollIntoView({ block: "nearest" });
    return;
  }
  if (renamingBoard && (stageNames.has("") || stageNames.size !== stages.length)) {
    error.textContent = "Cada estado debe tener un nombre distinto y no puede quedar vacío.";
    error.scrollIntoView({ block: "nearest" });
    return;
  }
  let needsDestination = false;
  if (!commit((next) => {
    if (renamingBoard) {
      const board = next.boards.find((item) => item.id === renamingBoard);
      const retained = new Set(stages.map((stage) => stage.id));
      const destinations = new Map(removedStages.map((stage) => [stage.id, stage.target]));
      const stageOptions = [...boardStages(board).filter((stage) => !retained.has(stage.id)), ...stages];
      for (const task of board.tasks) {
        if (retained.has(task.stage)) continue;
        const target = destinations.get(task.stage);
        if (!retained.has(target)) {
          needsDestination = true;
          throw new Error("Falta el estado de destino");
        }
        recordStage(task, target, stageOptions, task.history);
      }
      board.name = name;
      board.start = start;
      board.end = end;
      const oldNames = new Map((board.owners ?? []).map((owner) => [owner.id, normalize(owner.name)]));
      const renamedOwners = new Map(owners.filter((owner) => oldNames.has(owner.id))
        .map((owner) => [oldNames.get(owner.id), owner.name]));
      // El directorio es común: los cambios se aplican a todos los tableros.
      next.owners = owners;
      for (const item of next.boards) {
        item.owners = structuredClone(owners);
        for (const task of item.tasks) {
          if (taskOwners(task).length) setTaskOwners(task, taskOwners(task).map((name) => renamedOwners.get(normalize(name)) ?? name));
        }
      }
      board.stages = stages;
    } else {
      const board = newBoard(name, localDate(new Date()));
      Object.assign(board, { start, end });
      next.boards.push(board);
      next.activeId = board.id;
    }
  })) {
    error.textContent = needsDestination ? "Hay tareas sin destino. Cierra y vuelve a abrir la configuración para revisar los estados." : get("status").textContent;
    error.scrollIntoView({ block: "nearest" });
    return;
  }
  if (!renamingBoard) activeStage = "todo";
  get("search").value = "";
  boardDialog.close();
  render();
});
function selectBoard(id) {
  if (id === workspace.activeId) return true;
  if (!commit((next) => { next.activeId = id; })) return false;
  activeStage = "todo";
  get("search").value = "";
  return true;
}

get("boards").addEventListener("change", (event) => {
  selectBoard(event.target.value);
  render();
});
get("new-board").addEventListener("click", () => {
  closeSidebarOnPhone();
  openBoard(false);
});
get("menu-toggle").addEventListener("click", () => setSidebar(!sidebarIsOpen()));
get("sidebar-close").addEventListener("click", () => {
  setSidebar(false);
  get("menu-toggle").focus();
});
get("sidebar-backdrop").addEventListener("click", () => setSidebar(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && narrowScreen.matches && sidebarIsOpen() && !document.querySelector("dialog[open]")) {
    setSidebar(false);
    get("menu-toggle").focus();
  }
});
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty("--top-height", Math.round(entry.borderBoxSize?.[0]?.blockSize ?? entry.target.offsetHeight) + "px");
}).observe(document.querySelector("header.top"));
// En escritorio el menú de tableros queda siempre visible; el botón ☰ solo existe en pantallas estrechas.
const railStored = () => {
  try {
    return localStorage.getItem("pulso.sidebar") === "rail";
  } catch {
    return false;
  }
};
narrowScreen.addEventListener("change", () => setSidebar(!narrowScreen.matches && !railStored()));
setSidebar(!narrowScreen.matches && !railStored());
get("sidebar-collapse").addEventListener("click", () => {
  setSidebar(false);
  get("rail").querySelector(".rail-expand")?.focus();
});
get("configure-board").addEventListener("click", () => {
  closeSidebarOnPhone();
  openBoard(true);
});
get("new-task").addEventListener("click", () => openTask(activeStage));
get("search").addEventListener("input", () => render());
for (const id of ["filter-owner", "filter-priority", "filter-attention"]) get(id).addEventListener("change", () => render());
get("clear-filters").addEventListener("click", () => {
  get("search").value = "";
  get("filter-owner").value = "";
  get("filter-priority").value = "";
  get("filter-attention").checked = false;
  render();
  get("search").focus();
});
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (document.querySelector("main").inert) return;
  if (event.key === "n" || event.key === "N") {
    event.preventDefault();
    openTask(activeStage);
  } else if (event.key === "/") {
    event.preventDefault();
    get("search").focus();
  }
});
function showBoardContent(visible) {
  get("board-content").hidden = !visible;
  get("toggle-board").setAttribute("aria-expanded", String(visible));
  get("toggle-board-label").textContent = visible ? "Ocultar tablero" : "Mostrar tablero";
}

get("toggle-board").addEventListener("click", () => showBoardContent(get("board-content").hidden));
get("dashboard").addEventListener("toggle", () => {
  const wide = reportView === "gantt" && get("dashboard").open;
  if (wide !== document.body.classList.contains("gantt-wide")) renderDashboard(currentBoard());
});
get("open-dashboard").addEventListener("click", (event) => {
  event.preventDefault();
  get("dashboard").open = true;
  get("dashboard-heading").focus({ preventScroll: true });
  get("dashboard").scrollIntoView({ block: "start" });
});
get("back-to-board").addEventListener("click", (event) => {
  event.preventDefault();
  showBoardContent(true);
  get("board-title").focus({ preventScroll: true });
  get("board-title").scrollIntoView({ block: "start" });
});
dashboardForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const period = Object.fromEntries(new FormData(dashboardForm));
  const error = get("dashboard-error");
  error.textContent = "";
  if (period.start > period.end) {
    error.textContent = "La fecha final debe ser igual o posterior a la fecha inicial.";
    return;
  }
  const board = currentBoard();
  const id = draftingSprintFor === board.id ? crypto.randomUUID() : dashboardSprint(board)?.id || crypto.randomUUID();
  // Sprints semanales: la semana del día de inicio define nombre, inicio y fin.
  Object.assign(period, weekFor(period.start, weekStartOf(workspace)));
  const problem = sprintProblem(workspace, period, id);
  if (problem) {
    error.textContent = problem;
    return;
  }
  if (!commit((next) => {
    // Los sprints son comunes a todos los tableros.
    next.sprints ??= [];
    const index = next.sprints.findIndex((item) => item.id === id);
    const sprint = { ...period, id };
    if (index < 0) next.sprints.push(sprint);
    else next.sprints[index] = sprint;
  })) {
    error.textContent = get("status").textContent;
    return;
  }
  draftingSprintFor = undefined;
  viewSprintId = id;
  get("sprint-editor").open = false;
  renderDashboard(currentBoard());
});
get("new-sprint").addEventListener("click", () => {
  draftingSprintFor = currentBoard().id;
  dashboardPeriodKey = undefined;
  get("sprint-editor").open = true;
  renderDashboard(currentBoard());
  dashboardForm.elements.start.focus();
});
get("dashboard-boards-list").addEventListener("change", (event) => {
  const target = event.target;
  const boxes = [...get("dashboard-boards-list").querySelectorAll("input[type=checkbox]:not([value='*'])")];
  let ids = boxes.filter((box) => box.checked).map((box) => box.value);
  if (target.value === "*") ids = target.checked ? workspace.boards.map((item) => item.id) : [currentBoard().id];
  // Siempre debe quedar al menos un tablero.
  if (!ids.length) {
    target.checked = true;
    return;
  }
  dashboardBoards = ids.length === workspace.boards.length ? { mode: "all", ids } : { mode: "some", ids };
  saveDashboardBoards();
  renderDashboard(currentBoard());
  get("dashboard-boards-list").querySelector(`input[value="${CSS.escape(target.value)}"]`)?.focus();
});
// La lista desplegable se cierra al pulsar fuera de ella o con Escape.
document.addEventListener("click", (event) => {
  const menu = get("dashboard-boards-menu");
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});
get("dashboard-boards-menu").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !get("dashboard-boards-menu").open) return;
  event.preventDefault();
  get("dashboard-boards-menu").open = false;
  get("dashboard-boards-menu").querySelector("summary").focus();
});
get("sprint-picker").addEventListener("change", (event) => {
  viewSprintId = event.target.value;
  draftingSprintFor = undefined;
  renderDashboard(currentBoard());
});
get("report-views").addEventListener("click", (event) => {
  const view = event.target.closest("button[data-view]");
  if (!view) return;
  reportView = view.dataset.view;
  for (const tab of get("report-views").children) tab.setAttribute("aria-pressed", String(tab === view));
  renderDashboard(currentBoard());
});
// ---- Guardar datos: archivo .json en el equipo o en la carpeta de Google Drive ----
const dataDialog = get("data-dialog");
const dataReady = () => !document.querySelector("main").inert;
const workspaceText = () => JSON.stringify(workspace, null, 2);
const timeFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
let fileHandle = null;
let folderHandle = null;
let autosaveTimer = 0;
let autosaving = Promise.resolve();
let fileProblem = "";

function lastBackupDay() {
  const days = [appSettings().backups.lastExport, syncState().lastBackup].filter(Boolean).sort();
  return days.at(-1) ?? "";
}

function markBackup(kind) {
  const now = new Date().toISOString();
  updateSyncState({ lastBackup: localDate(new Date()), [kind]: now });
}

function syncSummary() {
  const state = syncState();
  const parts = [];
  if (state.fileAuto && fileHandle) parts.push(fileProblem ? "Archivo en pausa" : "Archivo ✓");
  return parts.length ? " · " + parts.join(" · ") : "";
}

function refreshStorageLabel() {
  checkStorage(JSON.stringify(workspace).length);
}

function scheduleAutosave() {
  if (!dataReady()) return;
  const state = syncState();
  if (!(state.fileAuto && fileHandle)) return;
  const token = ++autosaveTimer;
  setTimeout(() => {
    if (token === autosaveTimer) autosaving = autosaving.then(autosave, autosave);
  }, 2000);
}

async function autosave() {
  const state = syncState();
  const text = workspaceText();
  if (state.fileAuto && fileHandle) {
    try {
      if (!await filePermission(fileHandle)) throw new Error("sin permiso");
      await writeFileHandle(fileHandle, text);
      fileProblem = "";
      markBackup("lastFileSave");
    } catch {
      fileProblem = "El guardado automático en el archivo está en pausa. Abre «Guardar datos» y pulsa «Guardar en archivo .json» para reanudarlo.";
    }
  }
  refreshStorageLabel();
  if (dataDialog.open) renderDataDialog();
}

function renderDataDialog() {
  const state = syncState();
  const ready = dataReady();
  const fileStatus = get("file-status");
  const when = (value) => value ? timeFormat.format(new Date(value)) : "";
  if (!canLinkFile) {
    fileStatus.textContent = "Este navegador descarga el archivo en tu carpeta de Descargas. Para vincular un archivo y guardarlo automáticamente usa Chrome o Edge.";
    fileStatus.className = "data-status";
  } else if (fileHandle) {
    fileStatus.textContent = fileProblem || `${folderHandle ? `Carpeta «${folderHandle.name}» · ` : ""}Archivo «${fileHandle.name}»${state.lastFileSave ? " · último guardado " + when(state.lastFileSave) : ""}`;
    fileStatus.className = "data-status " + (fileProblem ? "warn" : "ok");
  } else {
    fileStatus.textContent = "Elige dónde guardar el archivo (en tu equipo, OneDrive o Google Drive). Pulso lo recordará.";
    fileStatus.className = "data-status";
  }
  get("file-save").textContent = fileHandle ? `⤓ Guardar en «${fileHandle.name}»` : "⤓ Guardar en archivo .json";
  get("file-save-as").hidden = !canLinkFile || !fileHandle;
  get("file-folder").hidden = !canPickFolder;
  get("file-folder").textContent = folderHandle ? `📁 Cambiar carpeta… (actual: ${folderHandle.name})` : "📁 Elegir carpeta…";
  get("file-auto-row").hidden = !canLinkFile || !fileHandle;
  get("file-auto").checked = Boolean(state.fileAuto);
  for (const id of ["file-save", "file-save-as", "file-folder", "drive-folder-save"]) get(id).disabled = !ready;

}

function openDataDialog() {
  get("data-error").textContent = "";
  renderDataDialog();
  if (!dataDialog.open) dataDialog.showModal();
}

function dataError(message) {
  get("data-error").textContent = message;
}

function downloadWorkspace(name) {
  const blob = new Blob([workspaceText()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = `${name}-${localDate(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveToFile(chooseNew = false) {
  dataError("");
  if (!dataReady()) return;
  if (!canLinkFile) {
    downloadWorkspace("pulso-datos");
    markBackup("lastFileSave");
    refreshStorageLabel();
    renderDataDialog();
    return;
  }
  try {
    let handle = chooseNew ? null : fileHandle;
    if (handle && !await filePermission(handle, true)) handle = null;
    if (!handle) handle = await pickSaveFile(folderHandle ?? fileHandle ?? undefined);
    await writeFileHandle(handle, workspaceText());
    // Un archivo elegido a mano puede estar en otra carpeta: entonces deja de mostrarse la carpeta anterior.
    if (chooseNew && folderHandle && !await folderHandle.resolve?.(handle).catch(() => null)) {
      folderHandle = null;
      await storage.saveFolder?.(null).catch(() => {});
    }
    fileHandle = handle;
    fileProblem = "";
    await storage.saveHandle?.(handle).catch(() => {});
    markBackup("lastFileSave");
    if (chooseNew || !syncState().fileLinked) updateSyncState({ fileLinked: true, fileAuto: syncState().fileAuto ?? true });
  } catch (error) {
    if (error?.name !== "AbortError") dataError("No se pudo guardar el archivo. " + (error?.message ?? ""));
  }
  refreshStorageLabel();
  renderDataDialog();
}

// Elegir la carpeta donde se guardan los datos: Pulso crea (o reemplaza, si lo confirmas) «pulso-datos.json» en ella.
async function chooseFolder() {
  dataError("");
  if (!dataReady() || !canPickFolder) return;
  try {
    const folder = await pickFolder(folderHandle ?? fileHandle ?? undefined);
    const name = "pulso-datos.json";
    if (await folderHasFile(folder, name) && !(fileHandle && await fileHandle.isSameEntry?.(await folder.getFileHandle(name)).catch(() => false))) {
      const replace = confirm(`La carpeta «${folder.name}» ya tiene un archivo «${name}». ¿Reemplazarlo con los datos actuales de Pulso?\n\n` +
        "Si ese archivo tiene datos más recientes (por ejemplo, de otro equipo), pulsa Cancelar y usa «Abrir archivo .json» para cargarlos.");
      if (!replace) return;
    }
    const handle = await folder.getFileHandle(name, { create: true });
    await writeFileHandle(handle, workspaceText());
    folderHandle = folder;
    fileHandle = handle;
    fileProblem = "";
    await storage.saveFolder?.(folder).catch(() => {});
    await storage.saveHandle?.(handle).catch(() => {});
    markBackup("lastFileSave");
    updateSyncState({ fileLinked: true, fileAuto: syncState().fileAuto ?? true });
  } catch (error) {
    if (error?.name !== "AbortError") dataError("No se pudo usar esa carpeta. " + (error?.message ?? ""));
  }
  refreshStorageLabel();
  renderDataDialog();
}

async function replaceWorkspace(imported, label) {
  const tasks = imported.boards.reduce((total, board) => total + board.tasks.length, 0);
  const question = `¿Reemplazar todos los tableros actuales por ${label}? ` +
    `Contiene ${imported.boards.length} tablero(s) y ${tasks} tarea(s). ` +
    "Antes se descargará una copia de los datos actuales.";
  if (!confirm(question)) return false;
  if (dataReady()) downloadWorkspace("pulso-antes-de-abrir");
  prepareWorkspace(imported);
  workspace = imported;
  document.querySelector("main").inert = false;
  get("status").textContent = "";
  await persist(workspace);
  if (!saveError) get("status").textContent = `Datos abiertos: ${imported.boards.length} tablero(s) y ${tasks} tarea(s).`;
  activeStage = "todo";
  get("search").value = "";
  render();
  return true;
}

get("open-data").addEventListener("click", openDataDialog);
get("settings-data").addEventListener("click", () => {
  settingsDialog.close();
  openDataDialog();
});
dataDialog.querySelector(".close").addEventListener("click", () => dataDialog.close());
get("file-save").addEventListener("click", () => saveToFile(false));
get("file-save-as").addEventListener("click", () => saveToFile(true));
get("file-folder").addEventListener("click", chooseFolder);
get("file-open").addEventListener("click", () => get("import-file").click());
get("file-auto").addEventListener("change", (event) => {
  updateSyncState({ fileAuto: event.target.checked });
  refreshStorageLabel();
});
get("import-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  let imported;
  try {
    imported = validateWorkspace(JSON.parse(await file.text()));
  } catch (error) {
    const message = `No se abrió «${file.name}». ${error instanceof SyntaxError ? "El archivo no es un JSON válido." : error.message}`;
    get("status").textContent = message;
    dataError(message);
    return;
  }
  if (await replaceWorkspace(imported, `el archivo «${file.name}»`)) dataDialog.close();
});

get("drive-folder-save").addEventListener("click", () => saveToFile(true));

async function restoreFileLink() {
  if (!canLinkFile || !syncState().fileLinked) return;
  fileHandle = await storage.loadHandle?.().catch(() => null) ?? null;
  folderHandle = fileHandle ? await storage.loadFolder?.().catch(() => null) ?? null : null;
  if (fileHandle && syncState().fileAuto && !await filePermission(fileHandle).catch(() => false)) {
    fileProblem = "Para seguir guardando en el archivo, abre «Guardar datos» y pulsa «Guardar en archivo .json» (el navegador pide confirmarlo al abrir Pulso).";
  }
  refreshStorageLabel();
}

channel?.addEventListener("message", (event) => {
  if (typeof event.data !== "string") return;
  const previousBoard = taskDialog.open && workspace.boards.find((board) => board.id === editingTask.boardId);
  workspace = JSON.parse(event.data);
  if (taskDialog.open) {
    const board = workspace.boards.find((item) => item.id === editingTask.boardId);
    let selected = taskOwners({ owners: selectedOwners() });
    const savedTask = board?.tasks.find((task) => task.id === editingTask.taskId);
    if (savedTask && JSON.stringify(selected) === editingTask.initialOwners) {
      selected = taskOwners(savedTask);
    } else {
      selected = selected.map((name) => {
        const previous = ownerProfile(previousBoard, name);
        return (previous && board?.owners?.find((owner) => owner.id === previous.id)?.name) ?? name;
      });
    }
    editingTask.initialOwners = JSON.stringify(taskOwners(savedTask));
    refreshTaskOwners(board, selected);
    updateStatusEmail();
  }
  observeHistory(workspace, new Date().toISOString());
  render();
});
// Etapa local: sin service worker. Se elimina cualquiera que haya quedado registrado de una prueba anterior.
navigator.serviceWorker?.getRegistrations?.().then((registrations) => {
  for (const registration of registrations) registration.unregister();
}).catch(() => {});
if (window.caches) caches.keys().then((keys) => keys.filter((key) => key.startsWith("pulso-")).forEach((key) => caches.delete(key))).catch(() => {});
start();


// Informes: Gerencial, Estratégico y Operativo, con filtro por proyecto e impresión.
const reportDialog = get("report-dialog");
const reportKinds = { gerencial: "Informe gerencial", estrategico: "Informe estratégico", operativo: "Informe operativo" };
let reportKind = reportKinds[localStorage.getItem("pulso.reportKind")] ? localStorage.getItem("pulso.reportKind") : "gerencial";
function renderReport() {
  const today = localDate(new Date());
  const picker = get("report-project");
  const chosen = picker.value;
  picker.replaceChildren(new Option("Todos", ""), ...workspace.boards.map((board) => new Option(board.name, board.id)));
  picker.value = workspace.boards.some((board) => board.id === chosen) ? chosen : "";
  const boards = picker.value ? workspace.boards.filter((board) => board.id === picker.value) : workspace.boards;
  for (const tab of document.querySelectorAll("[data-report-kind]")) tab.setAttribute("aria-pressed", String(tab.dataset.reportKind === reportKind));
  const organization = appSettings().organization;
  get("report-heading").textContent = reportKinds[reportKind] + (organization ? ` · ${organization}` : "");
  get("report-date").textContent = "Corte al " + dateFormat.format(new Date(today + "T00:00:00")) + (picker.value ? " · " + boards[0].name : ` · ${plural(boards.length, "tablero")}`);
  const body = get("report-body");
  body.replaceChildren();
  body.dataset.kind = reportKind;
  reportDialog.dataset.kind = reportKind;
  if (reportKind === "estrategico") renderStrategicReport(body, strategicReport(boards, today, appSettings().calendar));
  else if (reportKind === "operativo") renderOperationalReport(body, operationalReport(boards, today), today);
  else {
    const report = managementReport({ boards }, today);
    renderManagementReport(body, report, report.projects, report.totals, today);
  }
  body.append(element("p", "report-foot", "Generado por Pulso con los datos guardados en este navegador."));
}
for (const tab of document.querySelectorAll("[data-report-kind]")) {
  tab.addEventListener("click", () => {
    reportKind = tab.dataset.reportKind;
    localStorage.setItem("pulso.reportKind", reportKind);
    renderReport();
  });
}
get("open-reports").addEventListener("click", () => {
  closeSidebarOnPhone();
  reportDialog.showModal();
  renderReport();
});
get("report-project").addEventListener("change", renderReport);
let reportResize = 0;
window.addEventListener("resize", () => {
  clearTimeout(reportResize);
  if (reportDialog.open && !document.body.classList.contains("printing-report")) reportResize = setTimeout(renderReport, 200);
});
get("print-report").addEventListener("click", () => {
  document.body.classList.add("printing-report");
  window.print();
});
window.addEventListener("afterprint", () => document.body.classList.remove("printing-report"));
reportDialog.querySelector(".close").addEventListener("click", () => reportDialog.close());


// Barra de iconos que queda al ocultar el menú lateral (solo en escritorio).
function renderRail(activeBoard) {
  const rail = get("rail");
  const focused = document.activeElement?.closest?.("#rail [data-rail]")?.dataset.rail;
  const item = (key, icon, label, action, className = "") => {
    const control = button("rail-button " + className, "", action);
    control.dataset.rail = key;
    control.append(element("span", "rail-icon", icon));
    control.setAttribute("aria-label", label);
    control.title = label;
    return control;
  };
  const expand = item("expand", "»", "Mostrar menú lateral", () => {
    setSidebar(true);
    get("sidebar-collapse").focus();
  }, "rail-expand");
  const boards = element("div", "rail-group rail-boards");
  boards.setAttribute("role", "group");
  boards.setAttribute("aria-label", "Tableros");
  for (const board of workspace.boards) {
    const control = item("b:" + board.id, initials(board.name) || "•", `Tablero: ${board.name}`, () => {
      selectBoard(board.id);
      render();
    }, "rail-board");
    if (board.id === activeBoard.id) control.setAttribute("aria-current", "true");
    boards.append(control);
  }
  const actions = element("div", "rail-group rail-actions");
  actions.append(
    item("new", "＋", "Nuevo tablero", () => get("new-board").click()),
    item("configure", "⚙︎", "Configurar tablero", () => get("configure-board").click()),
    element("hr", "rail-sep"),
    item("reports", "▤", "Informes", () => get("open-reports").click()),
    item("data", "⤓", "Guardar datos", openDataDialog)
  );
  rail.replaceChildren(expand, boards, actions);
  if (focused) rail.querySelector(`[data-rail="${CSS.escape(focused)}"]`)?.focus();
}


// Configuración general de la aplicación: apariencia, calendario, alertas y copias.
function readableInk(hex) {
  const value = parseInt(String(hex).replace("#", ""), 16);
  if (!Number.isFinite(value)) return "#1d2433";
  const channel = (shift) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.36 ? "#16241e" : "#f2f7f4";
}

function applyAppearance(settings) {
  const root = document.documentElement.style;
  root.setProperty("--board-font", CSS.escape(settings.font || "Consolas") + ", Consolas, monospace");
  root.setProperty("--app-side-bg", settings.sidebarColor || defaultSettings.sidebarColor);
  root.setProperty("--app-side-ink", readableInk(settings.sidebarColor || defaultSettings.sidebarColor));
  root.setProperty("--app-rail-bg", settings.railColor || defaultSettings.railColor);
  root.setProperty("--app-rail-ink", readableInk(settings.railColor || defaultSettings.railColor));
  document.documentElement.classList.toggle("text-normal", settings.textSize === "normal");
}

let settingsDraft;
const holidayFormat = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short" });
const weekdayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

function renderWeekend() {
  const box = get("weekend-days");
  box.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((day) => {
    const label = element("label", "quick-check", "");
    const input = element("input");
    input.type = "checkbox";
    input.checked = settingsDraft.calendar.weekend.includes(day);
    input.addEventListener("change", () => {
      const days = new Set(settingsDraft.calendar.weekend);
      if (input.checked) days.add(day);
      else days.delete(day);
      settingsDraft.calendar.weekend = [...days];
    });
    label.append(input, weekdayNames[day]);
    return label;
  }));
}

function renderHolidays(focusDate) {
  const list = get("holiday-list");
  const year = get("holiday-year").value;
  const items = settingsDraft.calendar.holidays.filter((item) => item.date.startsWith(year));
  list.replaceChildren(...items.map((item) => {
    const row = element("li", "holiday-item");
    const date = element("time", "", holidayFormat.format(new Date(item.date + "T00:00:00")).replace(/\./g, ""));
    date.dateTime = item.date;
    const name = element("input", "holiday-name");
    name.value = item.name;
    name.maxLength = 80;
    name.setAttribute("aria-label", "Nombre del festivo del " + shortDay(item.date));
    name.addEventListener("input", () => { item.name = name.value; });
    const remove = button("quiet check-remove", "×", () => {
      settingsDraft.calendar.holidays = settingsDraft.calendar.holidays.filter((entry) => entry !== item);
      renderHolidays();
      get("holiday-date").focus();
    });
    remove.setAttribute("aria-label", "Quitar festivo del " + shortDay(item.date));
    remove.title = "Quitar festivo";
    row.append(date, name, remove);
    if (item.date === focusDate) setTimeout(() => name.focus());
    return row;
  }));
  const total = items.length;
  get("holiday-status").textContent = total ? `${total} ${total === 1 ? "festivo" : "festivos"} en ${year}.` : `Sin festivos registrados en ${year}.`;
}

function renderColorPreview() {
  const side = get("preview-sidebar");
  const rail = get("preview-rail");
  side.style.background = settingsForm.elements.sidebarColor.value;
  side.style.color = readableInk(settingsForm.elements.sidebarColor.value);
  rail.style.background = settingsForm.elements.railColor.value;
  rail.style.color = readableInk(settingsForm.elements.railColor.value);
}

function fillSettingsForm() {
  const form = settingsForm.elements;
  form.organization.value = settingsDraft.organization ?? "";
  form.appIcon.value = legacyIcons[settingsDraft.appIcon] ?? (iconGallery.some((item) => item.id === settingsDraft.appIcon) ? settingsDraft.appIcon : "activity");
  form.iconBg.value = iconBackgrounds.some(([color]) => color === settingsDraft.iconBg) ? settingsDraft.iconBg : iconBackgrounds[0][0];
  renderIconGallery();
  form.sidebarColor.value = settingsDraft.sidebarColor;
  form.railColor.value = settingsDraft.railColor;
  populateFonts(settingsDraft.font || "Consolas");
  get("font-status").textContent = "";
  form.textSize.value = settingsDraft.textSize === "normal" ? "normal" : "compact";
  form.country.replaceChildren(...Object.entries(calendarCountries).map(([code, name]) => new Option(name, code)));
  form.country.value = settingsDraft.calendar.country in calendarCountries ? settingsDraft.calendar.country : "CUSTOM";
  form.weekStart.value = String(settingsDraft.calendar.weekStart ?? 1);
  const year = new Date().getFullYear();
  get("holiday-year").replaceChildren(...[year - 1, year, year + 1, year + 2].map((value) => new Option(String(value), String(value), false, value === year)));
  get("holiday-year").value = String(year);
  form.soonDays.value = settingsDraft.alerts.soonDays ?? 2;
  form.showLife.checked = settingsDraft.alerts.showLife !== false;
  form.reminderDays.value = settingsDraft.backups.reminderDays ?? 7;
  const last = lastBackupDay();
  get("settings-storage").textContent = `${get("local").textContent.replace(" · Copia pendiente", "")}. ${last ? "Última copia guardada: " + shortDay(last) + "." : "Aún no se ha guardado ninguna copia."}`;
  renderWeekend();
  renderHolidays();
  renderColorPreview();
}

function openSettings() {
  settingsDraft = structuredClone(appSettings());
  settingsDraft.calendar ??= structuredClone(defaultSettings.calendar);
  settingsDraft.alerts ??= { ...defaultSettings.alerts };
  settingsDraft.backups ??= { ...defaultSettings.backups };
  get("settings-error").textContent = "";
  for (const section of settingsForm.querySelectorAll("details")) section.open = section.dataset.settings === "general";
  fillSettingsForm();
  sprintAdminEditing = "";
  renderSprintAdmin(true);
  settingsDialog.showModal();
}

function loadOfficialHolidays() {
  const country = settingsForm.elements.country.value;
  const year = Number(get("holiday-year").value);
  if (country === "CUSTOM") {
    get("holiday-status").textContent = "El calendario personalizado no trae festivos precargados: añádelos abajo.";
    return;
  }
  const before = settingsDraft.calendar.holidays.length;
  settingsDraft.calendar.holidays = mergeHolidays(settingsDraft.calendar.holidays, holidaysFor(country, year));
  renderHolidays();
  const added = settingsDraft.calendar.holidays.length - before;
  get("holiday-status").textContent = added ? `Se cargaron ${added} festivos de ${calendarCountries[country]} para ${year}. Puedes editarlos o quitarlos.`
    : `Los festivos de ${calendarCountries[country]} para ${year} ya estaban cargados.`;
}

get("open-settings").addEventListener("click", openSettings);
settingsDialog.querySelector(".close").addEventListener("click", () => settingsDialog.close());
for (const name of ["sidebarColor", "railColor"]) settingsForm.elements[name].addEventListener("input", renderColorPreview);
get("reset-appearance").addEventListener("click", () => {
  settingsForm.elements.sidebarColor.value = defaultSettings.sidebarColor;
  settingsForm.elements.railColor.value = defaultSettings.railColor;
  populateFonts(defaultSettings.font);
  settingsForm.elements.textSize.value = defaultSettings.textSize;
  renderColorPreview();
});
settingsForm.elements.country.addEventListener("change", () => {
  if (settingsForm.elements.country.value !== "CUSTOM" && !settingsDraft.calendar.holidays.some((item) => item.date.startsWith(get("holiday-year").value))) loadOfficialHolidays();
});
get("holiday-year").addEventListener("change", () => renderHolidays());
get("load-holidays").addEventListener("click", loadOfficialHolidays);
function addHoliday() {
  const date = get("holiday-date").value;
  const name = get("holiday-name").value.trim();
  if (!date) {
    get("holiday-status").textContent = "Elige la fecha del festivo.";
    get("holiday-date").focus();
    return;
  }
  if (settingsDraft.calendar.holidays.some((item) => item.date === date)) {
    get("holiday-status").textContent = "Esa fecha ya está registrada como festivo.";
    return;
  }
  settingsDraft.calendar.holidays = mergeHolidays(settingsDraft.calendar.holidays, [{ date, name: name || "Festivo" }]);
  get("holiday-year").value = date.slice(0, 4);
  if (get("holiday-year").value !== date.slice(0, 4)) get("holiday-year").append(new Option(date.slice(0, 4), date.slice(0, 4), true, true));
  get("holiday-date").value = "";
  get("holiday-name").value = "";
  renderHolidays();
  get("holiday-status").textContent = `Se añadió el festivo del ${shortDay(date)}.`;
  get("holiday-date").focus();
}
get("add-holiday").addEventListener("click", addHoliday);
get("holiday-name").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addHoliday();
});
settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = settingsForm.elements;
  const soonDays = Math.min(30, Math.max(0, Math.round(Number(form.soonDays.value) || 0)));
  const reminderDays = Math.min(365, Math.max(0, Math.round(Number(form.reminderDays.value) || 0)));
  const settings = {
    ...settingsDraft,
    organization: form.organization.value.trim(),
    appIcon: form.appIcon.value,
    iconBg: form.iconBg.value,
    sidebarColor: form.sidebarColor.value,
    railColor: form.railColor.value,
    font: form.font.value || "Consolas",
    textSize: form.textSize.value,
    calendar: { ...settingsDraft.calendar, country: form.country.value, weekStart: Number(form.weekStart.value),
      holidays: settingsDraft.calendar.holidays.map((item) => ({ date: item.date, name: item.name.trim() || "Festivo" })) },
    alerts: { ...settingsDraft.alerts, soonDays, showLife: form.showLife.checked },
    backups: { ...settingsDraft.backups, reminderDays }
  };
  if (!commit((next) => {
    settings.backups.lastExport = next.settings?.backups?.lastExport || settings.backups.lastExport;
    next.settings = settings;
    next.appIcon = settings.appIcon;
  })) {
    get("settings-error").textContent = get("status").textContent;
    return;
  }
  settingsDialog.close();
  render();
  get("open-settings").focus();
});


// Galería de iconos: blanco sobre fondo oscuro (iconos de Lucide).
function renderIconGallery() {
  const form = settingsForm.elements;
  const gallery = get("icon-gallery");
  gallery.replaceChildren(...iconGallery.map((icon) => {
    const option = element("button", "icon-option");
    option.type = "button";
    option.setAttribute("role", "radio");
    option.setAttribute("aria-checked", String(icon.id === form.appIcon.value));
    option.setAttribute("aria-label", icon.label);
    option.title = icon.label;
    option.tabIndex = icon.id === form.appIcon.value ? 0 : -1;
    const image = element("img");
    image.alt = "";
    image.width = image.height = 32;
    image.src = appIconSource(icon.id, form.iconBg.value);
    option.append(image);
    option.addEventListener("click", () => {
      form.appIcon.value = icon.id;
      renderIconGallery();
      gallery.querySelector('[aria-checked="true"]')?.focus();
    });
    return option;
  }));
  const backgrounds = get("icon-backgrounds");
  backgrounds.replaceChildren(...iconBackgrounds.map(([color, name]) => {
    const swatch = element("button", "icon-swatch");
    swatch.type = "button";
    swatch.style.background = color;
    swatch.setAttribute("role", "radio");
    swatch.setAttribute("aria-checked", String(color === form.iconBg.value));
    swatch.setAttribute("aria-label", "Fondo " + name);
    swatch.title = name;
    swatch.tabIndex = color === form.iconBg.value ? 0 : -1;
    swatch.addEventListener("click", () => {
      form.iconBg.value = color;
      renderIconGallery();
      backgrounds.querySelector('[aria-checked="true"]')?.focus();
    });
    return swatch;
  }));
  get("icon-preview").src = appIconSource(form.appIcon.value, form.iconBg.value);
  const chosen = iconGallery.find((item) => item.id === form.appIcon.value);
  get("icon-chosen").textContent = `${chosen?.label ?? ""} · ${iconBackgrounds.find(([color]) => color === form.iconBg.value)?.[1] ?? ""}`;
}

for (const group of ["icon-gallery", "icon-backgrounds"]) {
  get(group).addEventListener("keydown", (event) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in keys)) return;
    const options = [...get(group).querySelectorAll("button")];
    const index = options.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    options[(index + keys[event.key] + options.length) % options.length].click();
  });
}


// Ancho del menú lateral: se arrastra el borde derecho (o flechas del teclado); doble clic vuelve al ancho normal.
const sidebarHandle = get("sidebar-resize");
const sidebarLimits = () => ({ min: 200, max: Math.max(220, Math.min(560, Math.round(window.innerWidth * 0.5))) });
function setSidebarWidth(width, save = true) {
  const { min, max } = sidebarLimits();
  const value = width === null ? null : Math.round(Math.min(max, Math.max(min, width)));
  if (value === null) document.documentElement.style.removeProperty("--sidebar-width");
  else document.documentElement.style.setProperty("--sidebar-width", value + "px");
  const current = Math.round(get("sidebar").getBoundingClientRect().width) || value || 0;
  sidebarHandle.setAttribute("aria-valuemin", String(min));
  sidebarHandle.setAttribute("aria-valuemax", String(max));
  sidebarHandle.setAttribute("aria-valuenow", String(value ?? current));
  if (!save) return;
  try {
    if (value === null) localStorage.removeItem("pulso.sidebarWidth");
    else localStorage.setItem("pulso.sidebarWidth", String(value));
  } catch {
    // Sin almacenamiento: el ancho solo dura esta sesión.
  }
}
{
  const saved = Number(localStorage.getItem("pulso.sidebarWidth"));
  if (saved) setSidebarWidth(saved, false);
}
sidebarHandle.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || narrowScreen.matches) return;
  event.preventDefault();
  const left = get("sidebar").getBoundingClientRect().left;
  sidebarHandle.setPointerCapture(event.pointerId);
  document.body.classList.add("resizing-sidebar");
  const move = (moveEvent) => setSidebarWidth(moveEvent.clientX - left, false);
  const end = (endEvent) => {
    sidebarHandle.removeEventListener("pointermove", move);
    sidebarHandle.removeEventListener("pointerup", end);
    sidebarHandle.removeEventListener("pointercancel", end);
    document.body.classList.remove("resizing-sidebar");
    setSidebarWidth(endEvent.clientX - left);
  };
  sidebarHandle.addEventListener("pointermove", move);
  sidebarHandle.addEventListener("pointerup", end);
  sidebarHandle.addEventListener("pointercancel", end);
});
sidebarHandle.addEventListener("dblclick", () => setSidebarWidth(null));
sidebarHandle.addEventListener("keydown", (event) => {
  const step = event.shiftKey ? 48 : 16;
  const width = get("sidebar").getBoundingClientRect().width;
  if (event.key === "ArrowRight") setSidebarWidth(width + step);
  else if (event.key === "ArrowLeft") setSidebarWidth(width - step);
  else if (event.key === "Home") setSidebarWidth(sidebarLimits().min);
  else if (event.key === "End") setSidebarWidth(sidebarLimits().max);
  else if (event.key === "Enter" || event.key === "Escape") setSidebarWidth(null);
  else return;
  event.preventDefault();
});


// ---- Configuración general › Sprints: comunes a todos los tableros ----
let sprintAdminEditing = "";
const sprintField = (name) => get("sprint-admin-" + name);
const sprintDay = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
function sprintRange(sprint) {
  const day = (value) => sprintDay.format(new Date(value + "T00:00:00"));
  return `${day(sprint.start)} – ${day(sprint.end)} ${sprint.end.slice(0, 4)}`;
}
function fillSprintFields(values) {
  delete sprintField("goal").dataset.touched;
  sprintField("name").value = values.name ?? "";
  sprintField("start").value = values.start ?? "";
  sprintField("end").value = values.end ?? "";
  sprintField("goal").value = values.goal ?? "";
}
function sprintTasks(sprintId) {
  let total = 0;
  let done = 0;
  for (const board of workspace.boards) {
    const stages = boardStages(board);
    for (const task of board.tasks) {
      if (task.sprintId !== sprintId) continue;
      total++;
      if (stages.find((stage) => stage.id === task.stage)?.complete) done++;
    }
  }
  return { total, done };
}
function renderSprintAdmin(resetFields = false) {
  const today = localDate(new Date());
  const active = activeSprint(workspace);
  const sprints = [...(workspace.sprints ?? [])].sort((a, b) => b.start.localeCompare(a.start));
  const rows = sprints.map((sprint) => {
    const row = element("li", "sprint-admin-item" + (sprint.id === sprintAdminEditing ? " editing" : ""));
    const { total, done } = sprintTasks(sprint.id);
    const state = sprint.id === workspace.activeSprintId ? ["active", "● Vigente"] : sprint.end < today ? ["closed", "Cerrado"] : sprint.start > today ? ["next", "Próximo"] : ["open", "En curso"];
    const actions = element("div", "sprint-admin-row-actions");
    const edit = button("quiet", "Editar", () => {
      sprintAdminEditing = sprint.id;
      fillSprintFields(sprint);
      renderSprintAdmin();
      sprintField("name").focus();
    });
    edit.setAttribute("aria-label", `Editar ${sprint.name}`);
    actions.append(edit);
    const info = element("div", "sprint-admin-info");
    info.append(element("strong", "", sprint.name), element("span", "sprint-state " + state[0], state[1]),
      element("small", "", `${sprintRange(sprint)} · ${done}/${total} tareas terminadas`));
    row.append(info, actions);
    return row;
  });
  if (!rows.length) rows.push(element("li", "sprint-admin-empty", "Aún no hay sprints."));
  sprintField("list").replaceChildren(...rows);
  const editing = sprints.find((sprint) => sprint.id === sprintAdminEditing);
  if (!editing) sprintAdminEditing = "";
  if (resetFields || (!editing && !sprintField("name").value)) fillSprintFields(sprintDraft(workspace, today));
  sprintField("title").textContent = editing ? `Editar «${editing.name}»` : "Nuevo sprint";
  sprintField("save").textContent = editing ? "✓ Guardar cambios" : "＋ Crear sprint";
  sprintField("cancel").hidden = !editing;
  const open = active ? workspace.boards.reduce((sum, board) => sum + unfinishedInSprint(board, active.id).length, 0) : 0;
  sprintField("move-text").hidden = Boolean(editing);
  renderSprintNote(active, open);
}
// Aclaración bajo el formulario: vigencia y de dónde sale la meta propuesta.
function renderSprintNote(active = activeSprint(workspace), open = null) {
  const note = sprintField("move-text");
  const count = (value) => value === 1 ? "1 tarea no terminada" : `${value} tareas no terminadas`;
  const pendingNow = open ?? (active ? workspace.boards.reduce((sum, board) => sum + unfinishedInSprint(board, active.id).length, 0) : 0);
  const lines = [active
    ? `Vigente: «${active.name}» (${sprintRange(active)}), con ${count(pendingNow)}. Pasarán al sprint siguiente cuando este empiece; si no hay sprint vigente al terminar, quedarán «Sin sprint».`
    : "No hay sprint vigente hoy: las tareas no terminadas de sprints cerrados están «Sin sprint»."];
  const start = sprintField("start").value;
  if (start && !sprintAdminEditing) {
    const { previous, pending } = draftPending(workspace, start);
    lines.push(pending
      ? `Meta propuesta: ${Math.ceil(pending * 0.75)} (75 % de ${count(pending)} ${previous ? `de «${previous.name}»` : "«Sin sprint»"}, redondeado hacia arriba).`
      : `Meta propuesta: sin valor, porque no hay tareas no terminadas ${previous ? `en «${previous.name}»` : "«Sin sprint»"}.`);
  }
  note.replaceChildren(...lines.map((line) => element("span", "", line)));
}

function saveSprintAdmin() {
  if (!sprintField("start").value) {
    sprintField("status").textContent = "Elige un día de la semana del sprint.";
    return;
  }
  const fields = { ...weekFor(sprintField("start").value, weekStartOf(workspace)), goal: sprintField("goal").value };
  fillSprintFields(fields);
  const problem = sprintProblem(workspace, fields, sprintAdminEditing);
  const status = sprintField("status");
  if (problem) {
    status.textContent = problem;
    return;
  }
  let message = "";
  const editingId = sprintAdminEditing;
  const ok = commit((next) => {
    if (editingId) {
      Object.assign(next.sprints.find((item) => item.id === editingId), fields);
      message = `Se guardaron los cambios de «${fields.name}» en todos los tableros.`;
    } else {
      createSprint(next, fields);
      message = `Se creó «${fields.name}» (${sprintRange(fields)}) para todos los tableros.`;
    }
  });
  if (!ok) {
    status.textContent = get("status").textContent;
    return;
  }
  sprintAdminEditing = "";
  render();
  renderSprintAdmin(true);
  status.textContent = message;
}
sprintField("save").addEventListener("click", saveSprintAdmin);
sprintField("start").addEventListener("change", () => {
  if (!sprintField("start").value) return;
  const week = weekFor(sprintField("start").value, weekStartOf(workspace));
  // Al crear, la meta por defecto se recalcula con la semana elegida (salvo que la hayas cambiado a mano).
  const goal = !sprintAdminEditing && !sprintField("goal").dataset.touched ? draftGoal(workspace, week.start) : sprintField("goal").value;
  fillSprintFields({ ...week, goal });
  renderSprintNote();
});
sprintField("goal").addEventListener("input", () => { sprintField("goal").dataset.touched = "1"; });
dashboardForm.elements.start.addEventListener("change", () => {
  const value = dashboardForm.elements.start.value;
  if (!value) return;
  const week = weekFor(value, weekStartOf(workspace));
  for (const key of ["name", "start", "end"]) dashboardForm.elements[key].value = week[key];
  if (draftingSprintFor === currentBoard().id) dashboardForm.elements.goal.value = draftGoal(workspace, week.start);
});
// Al cambiar el día (Pulso abierto de un día para otro), se actualiza el sprint vigente y se pasan las tareas pendientes.
let sprintDay0 = localDate(new Date());
function checkSprintDay() {
  const today = localDate(new Date());
  if (today === sprintDay0 || !dataReady()) return;
  sprintDay0 = today;
  if (commit(() => {})) render();
}
window.setInterval(checkSprintDay, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkSprintDay();
});
sprintField("cancel").addEventListener("click", () => {
  sprintAdminEditing = "";
  sprintField("status").textContent = "";
  renderSprintAdmin(true);
});
// Enter dentro de la sección de sprints guarda el sprint, no toda la configuración.
sprintField("form").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.target.tagName !== "INPUT" || event.target.type === "checkbox") return;
  event.preventDefault();
  saveSprintAdmin();
});
})();
