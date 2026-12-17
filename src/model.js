// Modelo de datos de Pulso: funciones puras, sin acceso al DOM ni al almacenamiento.

export const defaultStages = [
  { id: "todo", name: "Por hacer" },
  { id: "doing", name: "En curso" },
  { id: "done", name: "Hechas", complete: true }
];

export const boardStages = (board) => board.stages ?? defaultStages;

export const storageKey = "pulso.workspace.v1";

export const dateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });

export const durationNumber = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export const hour = 3600000;

export function prepareSprints(data) {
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

export function recordSprintWork(data, now) {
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

export function observeHistory(data, at) {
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

export function recordStage(task, stageId, stages, history) {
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

export function firstSprint(today = localDate(new Date())) {
  const end = new Date(today + "T00:00:00");
  end.setDate(end.getDate() + 6);
  return { id: crypto.randomUUID(), name: "Semana 1", start: today, end: localDate(end), goal: "" };
}

export function newBoard(name, today = localDate(new Date())) {
  const sprint = firstSprint(today);
  return { id: crypto.randomUUID(), name, tasks: [], sprints: [sprint], activeSprintId: sprint.id };
}

export function ensureFirstSprint(data, today = localDate(new Date())) {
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

export function initialWorkspace() {
  const board = newBoard("Mi primer tablero");
  return { version: 1, activeId: board.id, boards: [board] };
}

export function defaultSprintFor(board) {
  const sprints = board.sprints ?? [];
  return sprints.find((sprint) => sprint.id === board.activeSprintId)?.id ?? "";
}

export function validateWorkspace(data) {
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

export function assignUnsprintedToWeekOne(data) {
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

export function prepareWorkspace(data, now = new Date().toISOString()) {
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

export function taskOwners(task) {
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
export function setTaskOwners(task, names) {
  task.owners = taskOwners({ owners: names });
  task.owner = task.owners[0] ?? "";
  return task;
}

export function ownerNames(names) {
  return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " y " + names.at(-1);
}

export function normalize(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function taskNeedsAttention(task, stage, today) {
  return !stage.complete && (Boolean(task.blocked) || Boolean(task.due && task.due < today));
}

export function localDate(date) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((part) => String(part).padStart(2, "0")).join("-");
}

export function defaultPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 13);
  return { start: localDate(start), end: localDate(end), goal: "" };
}

export function formatDuration(hours) {
  return hours >= 24 ? durationNumber.format(hours / 24) + " d" : durationNumber.format(hours) + " h";
}

export const selectedSprint = (board) => board.sprints?.find((sprint) => sprint.id === board.activeSprintId);

export function sprintTimeline(board, sprint, now = Date.now()) {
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

export function periodMetrics(tasks, period) {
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

export function stageDelays(board, today, now = Date.now()) {
  return boardStages(board).filter((stage) => !stage.complete).map((stage) => {
    const active = board.tasks.filter((task) => task.stage === stage.id);
    const overdue = active.filter((task) => task.due && task.due < today).length;
    const hours = active.reduce((total, task) => total + Math.max(0, now - Date.parse(task.history.at(-1).at)) / hour, 0);
    return { stage, active: active.length, overdue, averageHours: active.length ? hours / active.length : null };
  });
}

// Descripción con formato: se guarda como HTML limpio. Las descripciones antiguas son texto plano.
export function isRichText(value) {
  return /<\/?(p|div|br|strong|b|em|i|u|s|ul|ol|li|h3|h4|a|blockquote|pre|code)\b[^>]*>/i.test(String(value ?? ""));
}

const htmlEntities = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&amp;": "&" };

// Texto plano de una descripción (para correo, búsqueda e indicadores). Funciona sin DOM.
export function descriptionText(value) {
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
export function emailProgress(board, task) {
  const stage = boardStages(board).find((item) => item.id === task.stage);
  if (stage?.complete) return 100;
  const children = subtasksOf(board, task.id);
  if (children.length) return Math.round(children.reduce((sum, child) => sum + taskEarned(board, child), 0) / children.length);
  return taskEarned(board, task);
}

export function statusEmail(board, task, today) {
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

export function placeTask(board, taskId, beforeId) {
  const index = board.tasks.findIndex((task) => task.id === taskId);
  if (index < 0) throw new Error("La tarea ya no existe");
  const [task] = board.tasks.splice(index, 1);
  const before = beforeId ? board.tasks.findIndex((item) => item.id === beforeId) : -1;
  if (before < 0) board.tasks.push(task);
  else board.tasks.splice(before, 0, task);
  return task;
}

export function dueState(task, stage, today, soonDays = 2) {
  if (!task.due) return "";
  if (stage?.complete) return "done";
  if (task.due < today) return "late";
  const limit = new Date(today + "T00:00:00");
  limit.setDate(limit.getDate() + soonDays);
  return task.due <= localDate(limit) ? "soon" : "";
}

export function matchesFilters(task, stage, filters, today) {
  if (filters.search && !normalize(`${task.title} ${descriptionText(task.description)} ${task.epic ?? ""}`).includes(filters.search)) return false;
  if (filters.owner === "-" && taskOwners(task).length) return false;
  if (filters.owner && filters.owner !== "-" && !taskOwners(task).some((name) => normalize(name) === filters.owner)) return false;
  if (filters.priority === "-" && task.priority) return false;
  if (filters.priority && filters.priority !== "-" && task.priority !== filters.priority) return false;
  if (filters.attention && !taskNeedsAttention(task, stage, today)) return false;
  return true;
}

export function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

export function taskStatus(task, stage, today) {
  if (stage?.complete) return "done";
  if (task.blocked) return "blocked";
  if (task.due && task.due < today) return "late";
  return "open";
}

export const statusLabels = { open: "En plazo", done: "Terminada", blocked: "Bloqueada", late: "Vencida" };

export function taskProgress(stage, stages) {
  if (!stage) return 0;
  if (stage.complete) return 100;
  const open = stages.filter((item) => !item.complete);
  const index = open.findIndex((item) => item.id === stage.id);
  return open.length > 1 ? Math.round(index / open.length * 100) : 0;
}

export function dashboardSummary(board, sprint, today) {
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

export function shiftDate(value, days) {
  const date = new Date(value + "T00:00:00");
  date.setDate(date.getDate() + days);
  return localDate(date);
}

export function daysBetween(start, end) {
  return Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000);
}

export function dependents(board, taskId) {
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

export function dependencyOptions(board, taskId) {
  const blocked = taskId ? dependents(board, taskId) : new Set();
  return board.tasks.filter((task) => task.id !== taskId && !blocked.has(task.id));
}

export function dependencyLinks(board) {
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

export function pendingPredecessors(board, task) {
  const complete = new Set(boardStages(board).filter((stage) => stage.complete).map((stage) => stage.id));
  return (task.dependsOn ?? []).map((id) => board.tasks.find((item) => item.id === id)).filter((item) => item && !complete.has(item.stage));
}

export const defaultPriorities = ["Alta", "Media", "Baja"];
export const boardPriorities = (board) => board.priorities ?? defaultPriorities;
export const ownerColors = ["#5642c5", "#0b8a6f", "#b4532a", "#216bbb", "#bd4576", "#617d22", "#7052a0", "#a3243b"];

export function nextSprint(board, today = localDate(new Date())) {
  const sprints = board.sprints ?? [];
  const last = sprints.reduce((latest, sprint) => !latest || sprint.end > latest.end ? sprint : latest, null);
  const start = last?.end && last.end >= today ? shiftDate(last.end, 1) : today;
  const weekly = sprints.length === 0 || sprints.every((sprint) => /^Semana \d+$/.test(sprint.name));
  return { name: weekly ? `Semana ${sprints.length + 1}` : `Sprint ${sprints.length + 1}`, start, end: shiftDate(start, 6) };
}

export function nameTaken(names, name) {
  return names.some((item) => normalize(item.trim()) === normalize(name.trim()));
}

export function parentTask(board, task) {
  return task?.parentId ? board.tasks.find((item) => item.id === task.parentId) ?? null : null;
}

export function isTopLevel(board, task) {
  return !parentTask(board, task);
}

export function subtasksOf(board, taskId) {
  return taskId ? board.tasks.filter((task) => task.parentId === taskId) : [];
}

export function subtaskProgress(board, taskId) {
  const stages = boardStages(board);
  const items = subtasksOf(board, taskId);
  const done = items.filter((task) => stages.find((stage) => stage.id === task.stage)?.complete).length;
  return { done, total: items.length };
}

export function checklistProgress(task) {
  const items = Array.isArray(task?.checklist) ? task.checklist : [];
  return { done: items.filter((item) => item.done).length, total: items.length };
}

export function cleanChecklist(items) {
  return (Array.isArray(items) ? items : [])
    .map((item) => ({ id: String(item.id || crypto.randomUUID()), text: String(item.text ?? "").trim().slice(0, 200), done: Boolean(item.done) }))
    .filter((item) => item.text);
}

export function nestedOrder(board, tasks) {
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
export function shareOwners(data) {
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
export function managementReport(data, today) {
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

export const healthLabels = { ontrack: "Al día", attention: "Requiere atención", done: "Completado", empty: "Sin actividades" };

// Vida del tablero: periodo entre su fecha de inicio y de fin.
export function boardLife(board, today) {
  if (!board?.start || !board?.end || board.start > board.end) return null;
  const total = daysBetween(board.start, board.end) + 1;
  const elapsed = Math.min(total, Math.max(0, daysBetween(board.start, today) + 1));
  const remaining = Math.max(0, daysBetween(today, board.end));
  const state = today < board.start ? "before" : today > board.end ? "ended" : "active";
  return { start: board.start, end: board.end, total, elapsed: state === "before" ? 0 : elapsed, remaining, state,
    percent: Math.round((state === "before" ? 0 : elapsed) / total * 100) };
}

// Vida remanente del tablero respecto a la fecha final de una tarea (días entre su vencimiento y el fin del tablero).
export function taskLife(board, task, today) {
  const life = boardLife(board, today);
  if (!life || !task?.due) return life ? { life, margin: null, daysToDue: null } : null;
  return { life, margin: daysBetween(task.due, life.end), daysToDue: daysBetween(today, task.due) };
}

// Configuración general de la aplicación.
export const defaultSettings = {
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

export function prepareSettings(data) {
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

export const calendarCountries = { CO: "Colombia", MX: "México", ES: "España (festivos nacionales)", CUSTOM: "Personalizado (sin festivos precargados)" };

export function easterSunday(year) {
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
export function holidaysFor(country, year) {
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

export function mergeHolidays(current, added) {
  const byDate = new Map((current ?? []).map((item) => [item.date, item]));
  for (const item of added) if (!byDate.has(item.date)) byDate.set(item.date, item);
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

export function isWorkingDay(date, calendar) {
  if ((calendar?.weekend ?? [6, 0]).includes(weekday(date))) return false;
  return !(calendar?.holidays ?? []).some((item) => item.date === date);
}

// Días hábiles desde el día siguiente a "from" hasta "to" (inclusive).
export function workingDaysBetween(from, to, calendar) {
  if (!from || !to || to <= from) return 0;
  let count = 0;
  for (let date = shiftDate(from, 1); date <= to; date = shiftDate(date, 1)) if (isWorkingDay(date, calendar)) count++;
  return count;
}

// Mueve una tarea principal (con sus subtareas) a otro tablero.
// Quita las dependencias que cruzarían tableros y usa el sprint activo del destino.
export function moveTaskToBoard(data, fromId, taskId, toId, stageId) {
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
export const storyPoints = [0, 1, 2, 3, 5, 8, 13, 21];

// Tipo de tarea: «epic» activa las subtareas y «delivery» la lista de chequeo.
// Las tareas guardadas antes de esta opción toman el tipo según lo que ya tienen.
export function taskKind(board, task) {
  if (!task) return "";
  if (task.kind === "epic" || task.kind === "delivery" || task.kind === "") return task.kind;
  if (!task.parentId && board?.tasks?.some((item) => item.parentId === task.id)) return "epic";
  if (task.checklist?.length) return "delivery";
  return "";
}

export const kindLabels = { epic: "Épica", delivery: "Entrega" };

// Nombre para agrupar por épica: la épica misma, la épica de una subtarea o el texto antiguo.
export function epicName(board, task) {
  const parent = task.parentId && board?.tasks?.find((item) => item.id === task.parentId);
  if (parent) return parent.title;
  if (taskKind(board, task) === "epic") return task.title;
  return task.epic || "";
}

// Lectura del sprint para Burndown y Burnup: ritmo, proyección y estado.
export function sprintInsights(board, sprint, calendar, now = Date.now()) {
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
export function cfdInsights(board, sprint, calendar, now = Date.now()) {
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
export function roadmapData(board, today) {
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
export function taskFinishedAt(task) {
  const entry = [...(task.history ?? [])].reverse().find((item) => item.finished);
  return entry ? localDate(new Date(entry.at)) : "";
}

// Cumplimiento de plazos: de las tareas terminadas con vencimiento, cuántas se cerraron a tiempo.
export function deadlineCompliance(board, tasks) {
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
export function scheduleIndex(percent, life) {
  if (!life || life.state === "before" || !life.percent) return null;
  return Math.round(percent / life.percent * 100) / 100;
}

export function scheduleLevel(index) {
  if (index === null) return "none";
  return index >= 0.95 ? "ok" : index >= 0.8 ? "warn" : "bad";
}

export function strategicReport(boards, today, calendar, now = Date.now()) {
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

export function operationalReport(boards, today) {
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
export function workTasks(board) {
  const parents = new Set(board.tasks.map((task) => task.parentId).filter(Boolean));
  return board.tasks.filter((task) => !parents.has(task.id));
}

// Avance que debería llevar una tarea hoy según su inicio y vencimiento (null si no tiene vencimiento).
export function taskExpected(task, today) {
  if (!task.due) return null;
  if (task.due <= today) return 100;
  const start = task.startDate;
  if (!start || start > today || start >= task.due) return 0;
  return Math.round(daysBetween(start, today) / daysBetween(start, task.due) * 100);
}

// Avance real de una tarea: 100 si está terminada; si no, su lista de chequeo o la posición de su estado.
export function taskEarned(board, task) {
  const stages = boardStages(board);
  const stage = stages.find((item) => item.id === task.stage);
  if (stage?.complete) return 100;
  const list = checklistProgress(task);
  if (list.total) return Math.round(list.done / list.total * 100);
  return taskProgress(stage, stages);
}

// Ejecución por tareas: avance real frente al esperado, sumado tarea por tarea (solo tareas con vencimiento).
export function taskExecution(board, tasks, today) {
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
export function moveBoard(data, boardId, delta) {
  const from = data.boards.findIndex((board) => board.id === boardId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= data.boards.length) return false;
  const [board] = data.boards.splice(from, 1);
  data.boards.splice(to, 0, board);
  return true;
}

// ---- Administración de sprints (Configuración general) ----
export function activeSprint(board) {
  const sprints = board.sprints ?? [];
  return sprints.find((sprint) => sprint.id === board.activeSprintId) ?? null;
}

// Tareas no terminadas de un sprint (incluye subtareas).
export function unfinishedInSprint(board, sprintId) {
  if (!sprintId) return [];
  const stages = boardStages(board);
  return board.tasks.filter((task) => task.sprintId === sprintId && !stages.find((stage) => stage.id === task.stage)?.complete);
}

// Semana del calendario que contiene una fecha: inicio y fin según el día de inicio de semana
// (1 = lunes, 0 = domingo) y número de semana ISO 8601 (tomado del lunes de esa semana).
export function isoWeek(date) {
  const day = new Date(date + "T00:00:00Z");
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const year = day.getUTCFullYear();
  const week = Math.ceil(((day - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return { week, year };
}

export function weekFor(date, weekStart = 1) {
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  const start = shiftDate(date, -((weekday - weekStart + 7) % 7));
  const end = shiftDate(start, 6);
  const { week, year } = isoWeek(weekStart === 0 ? shiftDate(start, 1) : start);
  return { name: `Semana ${week} · ${year}`, start, end };
}

export const weekStartOf = (data) => Number(data?.settings?.calendar?.weekStart ?? 1) === 0 ? 0 : 1;

// Sprint vigente: el que contiene la fecha de hoy (si se cruzan, el que empezó más tarde).
export function currentSprint(sprints, today) {
  return (sprints ?? []).filter((sprint) => sprint.start <= today && sprint.end >= today)
    .sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
}

// Meta por defecto de un sprint nuevo: 75 % (redondeado hacia arriba) de las tareas no terminadas que llegarían a él:
// las del sprint que termina justo antes (o del vigente); si no hay ninguno, las que están «Sin sprint».
export function draftPending(data, start, today = localDate(new Date())) {
  const sprints = data.sprints ?? [];
  const previous = sprints.find((sprint) => sprint.end === shiftDate(start, -1)) ?? currentSprint(sprints, today);
  let pending = 0;
  for (const board of data.boards ?? []) {
    const stages = boardStages(board);
    pending += board.tasks.filter((task) => (task.sprintId || "") === (previous?.id ?? "") && !stages.find((stage) => stage.id === task.stage)?.complete).length;
  }
  return { previous, pending };
}

export function draftGoal(data, start, today = localDate(new Date())) {
  const { pending } = draftPending(data, start, today);
  return pending ? String(Math.ceil(pending * 0.75)) : "";
}

// Propuesta de nuevo sprint: la primera semana, desde la actual, que aún no tiene sprint.
export function sprintDraft(data, today = localDate(new Date())) {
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
export function createSprint(data, fields, today = localDate(new Date())) {
  const sprint = { id: crypto.randomUUID(), name: fields.name.trim(), start: fields.start, end: fields.end, goal: fields.goal ?? "" };
  data.sprints = [...(data.sprints ?? []), sprint];
  shareSprints(data, today);
  return { sprint };
}

export function sprintProblem(board, fields, editingId = "") {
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
export function shareSprints(data, today = localDate(new Date())) {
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
export const dueAlertLevels = [
  { id: "late", label: "Vencidas", hint: "Pendientes con la fecha ya pasada", max: -1 },
  { id: "today", label: "Hoy", hint: "Vencen hoy", max: 0 },
  { id: "tomorrow", label: "Mañana", hint: "Vencen mañana", max: 1 },
  { id: "three", label: "2 a 3 días", hint: "Vencen en 2 a 3 días", max: 3 },
  { id: "seven", label: "Próximos 7 días", hint: "Vencen en 4 a 7 días", max: 7 },
];

export function dueAlertLevel(days) {
  return dueAlertLevels.find((level) => days <= level.max)?.id ?? "";
}

// Tareas pendientes de todos los tableros vencidas o que vencen en los próximos 7 días, de la más atrasada a la más lejana.
export function dueAlerts(boards, today) {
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
export function cleanMeeting(meeting) {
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

export function commitmentProgress(task) {
  const items = task?.meeting?.commitments ?? [];
  return { done: items.filter((item) => item.done).length, total: items.length };
}

// Compromisos de reuniones de todos los tableros, para «Estadísticas de los tableros».
// level: nivel de dueAlertLevels si está pendiente y vence en 7 días o antes; "later" pendiente más adelante o sin fecha; "done" cumplido.
export function meetingCommitments(boards, today) {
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
export function combineBoards(boards, name = "") {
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
