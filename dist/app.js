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

function initialWorkspace() {
  const board = { id: crypto.randomUUID(), name: "Mi primer tablero", tasks: [] };
  return { version: 1, activeId: board.id, boards: [board] };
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

function prepareWorkspace(data, now = new Date().toISOString()) {
  const sprintsMigrated = prepareSprints(data);
  const tasksObserved = observeHistory(data, now);
  const scopeObserved = recordSprintWork(data, now);
  return sprintsMigrated || tasksObserved || scopeObserved;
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
  days.push({ label: "Inicio", scope: start.getTime() <= now ? scope : null, done, counts: new Map(counts) });
  for (const date = new Date(start); date <= final; date.setDate(date.getDate() + 1)) {
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    advance(Math.min(next.getTime(), now + 1));
    days.push({
      label: localDate(date).slice(5),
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

function ganttPeriods(first, last, scale) {
  const cursor = new Date(first);
  if (scale === "week") {
    cursor.setUTCDate(cursor.getUTCDate() - (cursor.getUTCDay() + 6) % 7);
  } else if (scale !== "day") {
    const months = scale === "year" ? 12 : scale === "quarter" ? 3 : 1;
    cursor.setUTCDate(1);
    cursor.setUTCMonth(Math.floor(cursor.getUTCMonth() / months) * months);
  }
  const periods = [];
  const monthLabel = new Intl.DateTimeFormat("es-CO", { month: "short", year: "numeric", timeZone: "UTC" });
  const weekLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  while (cursor.getTime() <= last) {
    const start = cursor.getTime();
    const month = cursor.getUTCMonth();
    const year = cursor.getUTCFullYear();
    let label;
    if (scale === "day") {
      label = String(cursor.getUTCDate()).padStart(2, "0");
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    } else if (scale === "week") {
      label = weekLabel.format(cursor);
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    } else {
      label = scale === "year" ? String(year) : scale === "quarter" ? `T${Math.floor(month / 3) + 1} · ${year}` : monthLabel.format(cursor);
      cursor.setUTCMonth(month + (scale === "year" ? 12 : scale === "quarter" ? 3 : 1));
    }
    periods.push({ start, end: cursor.getTime(), label });
  }
  return periods;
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

function statusEmail(board, task, today) {
  const stage = boardStages(board).find((item) => item.id === task.stage);
  const owner = board.owners?.find((item) => normalize(item.name) === normalize(task.owner || ""));
  const sprint = board.sprints?.find((item) => item.id === task.sprintId);
  const day = (value) => value ? dateFormat.format(new Date(value + "T00:00:00")) : "";
  const overdue = !stage?.complete && task.due && task.due < today;
  const description = (task.description || "").trim();
  const details = [
    `- Estado: ${stage?.name ?? "Sin estado"}${stage?.complete ? " (terminada)" : ""}`,
    task.priority && `- Prioridad: ${task.priority}`,
    task.startDate && `- Inicio previsto: ${day(task.startDate)}`,
    task.due && `- Vencimiento: ${day(task.due)}${overdue ? " (vencida)" : ""}`,
    task.blocked && `- Bloqueo: ${task.blocked}`,
    sprint && `- Sprint: ${sprint.name}`,
    task.points !== "" && task.points != null && `- Puntos de historia: ${task.points}`,
    task.epic && `- Épica o entrega: ${task.epic}`
  ].filter(Boolean);
  const name = owner?.name || task.owner;
  const lines = [
    name ? `Hola ${name},` : "Hola,",
    "",
    `Te comparto el estado de la tarea «${task.title}» del tablero «${board.name}»:`,
    "",
    ...details,
    ...(description ? ["", `Descripción: ${description.length > 600 ? description.slice(0, 600) + "…" : description}`] : []),
    "",
    "Enviado desde Pulso."
  ];
  return {
    to: owner?.email ?? "",
    subject: `Estado de la tarea: ${task.title} · ${stage?.name ?? "Sin estado"}`,
    body: lines.join("\n")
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

function dueState(task, stage, today) {
  if (!task.due) return "";
  if (stage?.complete) return "done";
  if (task.due < today) return "late";
  const limit = new Date(today + "T00:00:00");
  limit.setDate(limit.getDate() + 2);
  return task.due <= localDate(limit) ? "soon" : "";
}

function matchesFilters(task, stage, filters, today) {
  if (filters.search && !normalize(`${task.title} ${task.description ?? ""} ${task.epic ?? ""}`).includes(filters.search)) return false;
  if (filters.owner === "-" && task.owner) return false;
  if (filters.owner && filters.owner !== "-" && normalize(task.owner || "") !== filters.owner) return false;
  if (filters.priority === "-" && task.priority) return false;
  if (filters.priority && filters.priority !== "-" && task.priority !== filters.priority) return false;
  if (filters.attention && !taskNeedsAttention(task, stage, today)) return false;
  return true;
}

function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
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
      save: (text) => run("readwrite", (store) => store.put(text, "current"))
    };
  } catch {
    return {
      kind: "localstorage",
      load: async () => localStorage.getItem(storageKey),
      save: async (text) => localStorage.setItem(storageKey, text)
    };
  }
}

// ---- src/charts.js ----
// Vistas del dashboard: burndown, burnup, CFD, roadmap y Gantt.

const chartColors = ["#6346ca", "#087c71", "#b05b14", "#216bbb", "#bd4576", "#617d22", "#7052a0"];

function renderSprintChart(board, sprint, view) {
  const panel = get("report-content");
  if (!sprint) {
    panel.append(element("p", "chart-note", "Crea o selecciona un sprint para ver el gráfico."));
    return;
  }
  const { states, days, initialRemaining, observed } = sprintTimeline(board, sprint);
  if (!observed) {
    panel.append(element("p", "chart-note", "El sprint aún no tiene trabajo registrado para este periodo. Asigna tareas al sprint desde sus tarjetas."));
    return;
  }
  const actual = (fn) => days.map((day) => day.scope === null ? null : fn(day));
  let series;
  let note;
  if (view === "burndown") {
    series = [
      { name: "Trabajo restante", values: actual((day) => day.scope - day.done) },
      { name: "Guía ideal", values: days.map((_, index) => initialRemaining * (1 - index / (days.length - 1))) }
    ];
    note = "Puntos de historia. La guía parte del trabajo pendiente al inicio, o al cierre del primer día si se incorporó ese día.";
  } else if (view === "burnup") {
    series = [
      { name: "Alcance comprometido", values: actual((day) => day.scope) },
      { name: "Trabajo completado", values: actual((day) => day.done) }
    ];
    note = "Puntos de historia. Agregar, retirar o reestimar tareas cambia el alcance desde ese día.";
  } else {
    series = Array.from(states, ([id, name]) => ({ name, values: actual((day) => day.counts.get(id) ?? 0) }));
    note = "Tareas por estado al cierre de cada día. La banda que se ensancha muestra acumulación en ese estado.";
  }
  if (view !== "cfd") {
    note += " Las tareas sin estimación aportan 0 puntos.";
  }
  panel.append(element("p", "chart-note", note));
  drawChart(panel, days, series, view === "cfd", view === "burndown");
}

function drawChart(panel, days, series, stacked, dashedGuide) {
  const canvas = element("canvas", "sprint-chart");
  canvas.width = 860;
  canvas.height = 300;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  const left = 58, right = 832, top = 20, bottom = 250;
  const maxValue = days.reduce((max, _, index) => {
    const values = series.map((item) => item.values[index] ?? 0);
    return Math.max(max, stacked ? values.reduce((sum, value) => sum + value, 0) : Math.max(...values));
  }, 1);
  const step = Math.max(1, Math.ceil(maxValue / 4));
  const x = (index) => left + index * (right - left) / (days.length - 1);
  const y = (value) => bottom - value / (step * 4) * (bottom - top);
  context.font = "18px " + getComputedStyle(document.documentElement).fontFamily;
  context.fillStyle = "#515b70";
  for (let tick = 0; tick <= 4; tick++) {
    const level = tick * step;
    context.fillText(String(level), 5, y(level) + 6);
    context.fillStyle = "#dfe4ee";
    context.fillRect(left, y(level), right - left, 1);
    context.fillStyle = "#515b70";
  }
  const labelStep = Math.ceil((days.length - 1) / 5);
  context.textAlign = "center";
  for (const [index, day] of days.entries()) {
    if (index !== 0 && index !== days.length - 1 && (index % labelStep || days.length - 1 - index < labelStep / 2)) continue;
    context.fillText(day.label, x(index), 280);
  }
  const legend = element("ul", "chart-legend");
  const base = days.map(() => 0);
  for (const [position, item] of series.entries()) {
    const color = chartColors[position % chartColors.length];
    const points = item.values.flatMap((value, index) => value === null ? [] : [{ value, index }]);
    context.beginPath();
    points.forEach(({ value, index }, point) => {
      context[point ? "lineTo" : "moveTo"](x(index), y(base[index] + value));
    });
    if (stacked) {
      for (const { index } of [...points].reverse()) context.lineTo(x(index), y(base[index]));
      context.closePath();
      context.fillStyle = color;
      context.fill();
      for (const { index, value } of points) base[index] += value;
    } else {
      context.strokeStyle = color;
      context.lineWidth = 4;
      context.setLineDash(dashedGuide && position === 1 ? [10, 8] : []);
      context.stroke();
    }
    const label = element("li", "", item.name);
    const swatch = element("span", "chart-swatch");
    swatch.style.backgroundColor = color;
    label.prepend(swatch);
    legend.append(label);
  }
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
  body.append(...days.map((day, index) => {
    const row = element("tr");
    const label = element("th", "", day.label);
    label.scope = "row";
    row.append(label, ...series.map((item) => element("td", "", item.values[index] == null ? "—" : durationNumber.format(item.values[index]))));
    return row;
  }));
  table.append(head, body);
  data.append(element("summary", "", "Ver datos diarios"), table);
  const viewport = element("div", "chart-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "Gráfico del sprint. Datos disponibles en la tabla diaria.");
  viewport.append(canvas);
  panel.append(viewport, legend, data);
}

function renderRoadmap(board) {
  const panel = get("report-content");
  const sprints = [...(board.sprints ?? [])].sort((left, right) => left.start.localeCompare(right.start));
  if (!sprints.length) {
    panel.append(element("p", "chart-note", "Crea un sprint para organizar la hoja de ruta."));
    return;
  }
  const timeline = element("ol", "roadmap");
  const complete = new Set(boardStages(board).filter((stage) => stage.complete).map((stage) => stage.id));
  for (const sprint of sprints) {
    const item = element("li", "roadmap-sprint");
    const epics = new Map();
    for (const task of board.tasks) {
      if (task.sprintId !== sprint.id || !task.epic) continue;
      const epic = epics.get(task.epic) ?? { total: 0, done: 0 };
      epic.total++;
      if (complete.has(task.stage)) epic.done++;
      epics.set(task.epic, epic);
    }
    item.append(element("h3", "", sprint.name), element("p", "", `${sprint.start} · ${sprint.end}`));
    if (!epics.size) item.append(element("p", "", "Sin épicas o entregas asignadas."));
    else {
      const list = element("ul");
      for (const [name, epic] of epics) list.append(element("li", "", `${name} · ${epic.done}/${epic.total} terminadas`));
      item.append(list);
    }
    timeline.append(item);
  }
  panel.append(timeline);
}

const ganttScales = new Map([["week", "Semana"], ["month", "Mes"], ["quarter", "Trimestre"], ["year", "Año"]]);

let ganttScale = "month";

let ganttOptions = { boardId: "", owner: "", completed: true, today: true };

function renderGantt(board, openTask) {
  const panel = get("report-content");
  if (ganttOptions.boardId !== board.id) {
    ganttOptions = { boardId: board.id, owner: "", completed: true, today: true };
  }
  const toolbar = element("div", "gantt-tools");
  const refresh = (id) => {
    panel.replaceChildren();
    renderGantt(board, openTask);
    get(id).focus();
  };
  const fields = element("label", "gantt-scale", "Escala");
  const picker = element("select");
  picker.id = "gantt-scale";
  picker.append(...Array.from(ganttScales, ([value, label]) => new Option(label, value, false, value === ganttScale)));
  picker.addEventListener("change", () => {
    ganttScale = picker.value;
    refresh("gantt-scale");
  });
  fields.append(picker);
  toolbar.append(fields);
  if (!board.tasks.length) {
    panel.append(toolbar, element("p", "chart-note", "El tablero aún no tiene tareas."));
    return;
  }
  const day = 86400000;
  const dateLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const groups = new Map();
  const stages = new Map(boardStages(board).map((stage) => [stage.id, stage]));
  const owners = new Map(board.tasks.map((task) => [normalize(task.owner || ""), task.owner || "Sin responsable"]));
  const ownerLabel = element("label", "gantt-scale", "Responsable");
  const ownerPicker = element("select");
  ownerPicker.id = "gantt-owner";
  ownerPicker.append(new Option("Todos", ""), ...Array.from(owners, ([key, name]) => new Option(name, ":" + key)));
  if (ganttOptions.owner && !owners.has(ganttOptions.owner.slice(1))) ganttOptions.owner = "";
  ownerPicker.value = ganttOptions.owner;
  ownerPicker.addEventListener("change", () => {
    ganttOptions.owner = ownerPicker.value;
    refresh(ownerPicker.id);
  });
  ownerLabel.append(ownerPicker);
  toolbar.append(ownerLabel);
  for (const [key, label] of [["completed", "Mostrar terminadas"], ["today", "Marcar hoy"]]) {
    const field = element("label", "gantt-check", label);
    const input = element("input");
    input.type = "checkbox";
    input.id = "gantt-" + key;
    input.checked = ganttOptions[key];
    input.addEventListener("change", () => {
      ganttOptions[key] = input.checked;
      refresh(input.id);
    });
    field.prepend(input);
    toolbar.append(field);
  }
  panel.append(toolbar);
  let first = Infinity;
  let last = -Infinity;
  for (const task of board.tasks) {
    const key = normalize(task.owner || "");
    if (ganttOptions.owner && ganttOptions.owner !== ":" + key) continue;
    if (!ganttOptions.completed && stages.get(task.stage)?.complete) continue;
    const group = groups.get(key) ?? { name: task.owner || "Sin responsable", tasks: [] };
    const start = Date.parse(task.startDate || task.due);
    const end = Date.parse(task.due || task.startDate);
    const dated = Number.isFinite(start) && Number.isFinite(end);
    if (dated) {
      first = Math.min(first, start);
      last = Math.max(last, end);
    }
    group.tasks.push({ task, start, end, dated });
    groups.set(key, group);
  }
  if (!groups.size) {
    panel.append(element("p", "chart-note", "No hay actividades que coincidan con la vista actual."));
    return;
  }
  panel.append(element("p", "gantt-range", Number.isFinite(first)
    ? `Fechas de las actividades · ${dateLabel.format(first)} — ${dateLabel.format(last)}`
    : "Las actividades de esta vista aún no tienen fechas."));
  const viewport = element("div", "gantt-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "Diagrama de Gantt por responsable");
  const grid = element("div", "gantt-grid");
  const periods = Number.isFinite(first) ? ganttPeriods(first, last, ganttScale) : [];
  let total = 0;
  if (periods.length) {
    first = periods[0].start;
    const until = periods.at(-1).end;
    total = (until - first) / day;
    const detailScale = { week: "day", month: "week", quarter: "month", year: "quarter" }[ganttScale];
    const detailPeriods = ganttPeriods(first, until - day, detailScale).map((period) => ({
      ...period, start: Math.max(first, period.start), end: Math.min(until, period.end)
    }));
    grid.style.minWidth = `max(38rem, ${11 + detailPeriods.length * (detailScale === "day" ? 2.1 : 7.5)}rem)`;
    const axis = element("div", "gantt-row gantt-axis");
    const ruler = element("div", "gantt-ruler");
    for (const tier of [periods, detailPeriods]) {
      const ticks = element("div", "gantt-ticks");
      for (const period of tier) {
        const label = tier === detailPeriods && detailScale === "week"
          ? dateLabel.format(period.start).replace(/ de \d{4}$/, "") : period.label;
        const tick = element("span", "", label);
        tick.title = `${dateLabel.format(period.start)} — ${dateLabel.format(period.end - day)}`;
        tick.style.flexBasis = `${(period.end - period.start) / day / total * 100}%`;
        ticks.append(tick);
      }
      ruler.append(ticks);
    }
    const today = Date.parse(localDate(new Date()));
    if (ganttOptions.today && today >= first && today < periods.at(-1).end) {
      grid.style.setProperty("--gantt-today", `${(today - first) / day / total * 100}%`);
      grid.classList.add("has-today");
      const marker = element("span", "gantt-today", "Hoy");
      ruler.append(marker);
    }
    const stops = detailPeriods.slice(1).flatMap((period) => {
      const offset = (period.start - first) / day / total * 100;
      return [`transparent ${offset}%`, `var(--line) ${offset}%`, `var(--line) calc(${offset}% + 1px)`, `transparent calc(${offset}% + 1px)`];
    });
    if (stops.length) grid.style.setProperty("--gantt-guides", `linear-gradient(to right, transparent, ${stops.join(",")}, transparent)`);
    axis.append(element("strong", "gantt-fixed", "Actividad y fechas"), ruler);
    grid.append(axis);
  }
  for (const [key, group] of groups) {
    const profile = board.owners?.find((owner) => normalize(owner.name) === key);
    const section = element("details", "gantt-group");
    section.open = true;
    section.style.setProperty("--gantt-color", profile?.color ?? "#5642c5");
    const heading = element("summary");
    heading.append(element("strong", "", `${group.name} · ${group.tasks.length}`));
    section.append(heading);
    group.tasks.sort((a, b) => (a.dated ? a.start : Infinity) - (b.dated ? b.start : Infinity));
    for (const { task, start, end, dated } of group.tasks) {
      const state = stages.get(task.stage);
      const row = element("div", "gantt-row");
      row.classList.toggle("gantt-complete", Boolean(state?.complete));
      const overdue = !state?.complete && task.due && task.due < localDate(new Date());
      row.classList.toggle("gantt-overdue", Boolean(overdue));
      const activity = button("gantt-task gantt-fixed", task.title, () => openTask(task.stage, task));
      if (state) activity.append(element("small", "", overdue ? `${state.name} · Vencida` : state.name));
      const track = element("div", "gantt-track");
      if (dated) {
        const dates = start === end ? dateLabel.format(start) : `${dateLabel.format(start)} – ${dateLabel.format(end)}`;
        activity.append(element("small", "", `Inicio · ${task.startDate ? dateLabel.format(Date.parse(task.startDate)) : "—"}`));
        activity.append(element("small", "", `Fin · ${task.due ? dateLabel.format(Date.parse(task.due)) : "—"}`));
        const bar = element("span", "gantt-bar");
        bar.title = dates;
        bar.style.insetInlineStart = `${(start - first) / day / total * 100}%`;
        bar.style.width = `${((end - start) / day + 1) / total * 100}%`;
        bar.setAttribute("aria-hidden", "true");
        track.append(bar);
      } else {
        track.append(element("small", "", "Sin fechas"));
      }
      row.append(activity, track);
      section.append(row);
    }
    grid.append(section);
  }
  viewport.append(grid);
  panel.append(viewport);
}

// ---- src/app.js ----
// Interfaz principal de Pulso: estado de la sesión, tablero, diálogos y eventos.
const taskDialog = get("task-dialog");
const taskForm = get("task-form");
const boardDialog = get("board-dialog");
const boardForm = get("board-form");
const dashboardForm = get("dashboard-form");
const appIcons = new Map([
  ["wave", "M5 16h1 M10 12v8 M16 7v18 M22 11v10 M26 16h1"],
  ["note", "M15 23V9l9-2v13 M15 23c0 3-7 4-7 1s7-4 7-1 M24 20c0 3-7 4-7 1s7-4 7-1"],
  ["equalizer", "M8 8v16 M16 8v16 M24 8v16 M5 13h6 M13 20h6 M21 11h6"]
]);

function appIconSource(name) {
  const path = appIcons.get(name) ?? appIcons.get("wave");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#a698ff" d="M0 0h32v32H0z"/><path d="${path}" fill="none" stroke="#241c52" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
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
  label.textContent = text;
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
  } catch {
    workspace = initialWorkspace();
    get("status").textContent = "Pulso no pudo abrir los datos guardados. Revisa los permisos del navegador y recarga la página, o importa una copia.";
    get("export").hidden = true;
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
    update(next);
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
  const state = dueState(task, stage, today);
  if (task.due) {
    const date = element("time", "badge due" + (state ? " due-" + state : ""));
    date.dateTime = task.due;
    const prefix = { late: "Vencida · ", soon: "Pronto · ", done: "✓ " }[state] ?? "";
    date.textContent = prefix + dateFormat.format(new Date(task.due + "T00:00:00")).replace(/ de \d{4}$/, "");
    date.title = "Vencimiento: " + dateFormat.format(new Date(task.due + "T00:00:00"));
    meta.append(date);
  }
  if (task.description) {
    const description = element("span", "badge", "≡");
    description.title = "Tiene descripción";
    description.setAttribute("aria-label", "Tiene descripción");
    meta.append(description);
  }
  if (task.points !== "" && task.points != null) meta.append(element("span", "badge", task.points + " pts"));
  if (task.epic) meta.append(element("span", "badge badge-epic", task.epic));
  if (task.owner) {
    const profile = board.owners?.find((item) => normalize(item.name) === normalize(task.owner));
    const avatar = element("span", "avatar", initials(task.owner));
    avatar.title = "Responsable: " + task.owner;
    avatar.setAttribute("aria-label", "Responsable: " + task.owner);
    if (profile) avatar.style.backgroundColor = profile.color;
    meta.append(avatar);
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
      owner: "", blocked: "", sprintId: board.activeSprintId ?? "", points: "", epic: "" };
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
  const rows = workspace.boards.map((board) => {
    const completedIds = new Set(boardStages(board).filter((stage) => stage.complete).map((stage) => stage.id));
    const completed = board.tasks.filter((task) => completedIds.has(task.stage)).length;
    const row = element("tr");
    const name = element("th", "", board.name);
    name.scope = "row";
    if (board.id === activeBoard.id) name.setAttribute("aria-current", "true");
    row.append(name, element("td", "", board.tasks.length), element("td", "", completed));
    return row;
  });
  get("board-summary").replaceChildren(...rows);
}




let dashboardPeriodKey;
let draftingSprintFor;
let reportView = "kanban";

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
    action.append(element("span", "", `${first.blocked ? "Bloqueada" : "Vencida"} · ${first.owner || "Sin responsable"}`));
    attention.append(action);
  }
}









function renderDashboard(board) {
  renderBoardBrief(board);
  const sprint = draftingSprintFor === board.id ? undefined : selectedSprint(board);
  const period = sprint ?? { ...defaultPeriod(), name: "" };
  get("sprint-picker").replaceChildren(new Option("Sin sprint seleccionado", ""), ...(board.sprints ?? [])
    .map((item) => new Option(item.name, item.id, false, item.id === sprint?.id)));
  const periodKey = JSON.stringify([board.id, period, draftingSprintFor]);
  if (periodKey !== dashboardPeriodKey) {
    for (const key of ["name", "start", "end", "goal"]) dashboardForm.elements[key].value = period[key];
    dashboardPeriodKey = periodKey;
    get("dashboard-error").textContent = "";
  }
  get("dashboard-overview").hidden = reportView !== "kanban";
  get("report-content").replaceChildren();
  if (reportView === "roadmap") renderRoadmap(board);
  else if (reportView === "gantt") renderGantt(board, openTask);
  else if (reportView !== "kanban") renderSprintChart(board, sprint, reportView);
  const today = localDate(new Date());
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
  const rows = stageDelays(board, today).map(({ stage, active, overdue, averageHours }) => {
    const row = element("tr", overdue ? "dashboard-overdue" : "");
    const name = element("th", "", stage.name);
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
  const legacy = board.tasks.some((task) => task.history[0]?.kind === "observed");
  get("dashboard-note").textContent = legacy ? "Para las tareas anteriores, el tiempo se mide desde que Pulso empezó a observarlas." : "";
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
    localStorage.setItem("pulso.sidebar", open ? "open" : "closed");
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
      const tasks = board.tasks.filter((task) => task.stage === stage.id);
      const taskList = element("ul");
      for (const task of tasks) {
        const item = element("li");
        const action = button("tree-task", task.title, () => {
          selectBoard(board.id);
          activeStage = stage.id;
          render();
          closeSidebarOnPhone();
          openTask(task.stage, workspace.boards.find((item) => item.id === board.id).tasks.find((item) => item.id === task.id));
        });
        action.dataset.treeKey = "t:" + task.id;
        action.title = task.title;
        action.classList.toggle("needs-attention", taskNeedsAttention(task, stage, today));
        item.append(action);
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
    if (board.id === activeBoard.id) summary.setAttribute("aria-current", "true");
    return node;
  });
  get("board-tree").replaceChildren(...tree);
  if (focused) get("board-tree").querySelector(`[data-tree-key="${CSS.escape(focused)}"]`)?.focus();
}

function render(focusStage = false) {
  const board = currentBoard();
  const icon = appIconSource(workspace.appIcon);
  get("app-mark").src = icon;
  get("app-favicon").href = icon;
  document.documentElement.style.setProperty("--board-font", CSS.escape(board.font || "Consolas") + ", Consolas, monospace");
  const stages = boardStages(board);
  if (!stages.some((stage) => stage.id === activeStage)) activeStage = stages[0].id;
  const filters = currentFilters(board);
  const today = localDate(new Date());
  renderSummary(board);
  renderSidebar(board, today);
  renderDashboard(board);
  get("boards").replaceChildren(...workspace.boards.map((item) => new Option(item.name, item.id, false, item.id === board.id)));
  get("board-title").textContent = board.name;
  get("stages").replaceChildren();
  get("columns").replaceChildren();
  for (const [position, stage] of stages.entries()) {
    const stageTasks = board.tasks.filter((task) => task.stage === stage.id);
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
  get("filter-summary").textContent = filters.active ? `Filtros activos · ${board.tasks.filter((task) => matchesFilters(task, boardStages(board).find((item) => item.id === task.stage), filters, today)).length} de ${board.tasks.length} tareas` : "";
  get("clear-filters").hidden = !filters.active;
}

function currentFilters(board) {
  const owner = get("filter-owner");
  const selected = owner.value;
  const names = new Map();
  for (const item of board.owners ?? []) names.set(normalize(item.name), item.name);
  for (const task of board.tasks) if (task.owner && !names.has(normalize(task.owner))) names.set(normalize(task.owner), task.owner);
  owner.replaceChildren(new Option("Todos", ""), new Option("Sin responsable", "-"),
    ...[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([key, name]) => new Option(name, key)));
  owner.value = [...owner.options].some((option) => option.value === selected) ? selected : "";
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

function refreshTaskOwners(board, selected = taskForm.elements.owner.value) {
  const picker = taskForm.elements.owner;
  const profile = ownerProfile(board, selected);
  const options = (board?.owners ?? []).map((owner) => new Option(owner.name, owner.name));
  if (selected && !profile) options.push(new Option(selected + " (fuera del directorio)", selected));
  picker.replaceChildren(new Option("Sin responsable", ""), ...options);
  picker.value = profile?.name ?? selected;
  const contact = get("task-owner-profile");
  contact.replaceChildren();
  if (profile) {
    const swatch = element("span", "owner-color");
    swatch.style.backgroundColor = profile.color;
    swatch.setAttribute("aria-hidden", "true");
    contact.append(swatch, profile.email);
  }
}

function openTask(stage, task) {
  editingTask = { boardId: currentBoard().id, taskId: task?.id, initialOwner: task?.owner ?? "" };
  taskForm.reset();
  get("task-stage").replaceChildren(...boardStages(currentBoard()).map((item) => new Option(item.name, item.id)));
  taskForm.elements.title.setCustomValidity("");
  get("task-heading").textContent = task ? "Editar tarea" : "Nueva tarea";
  get("delete-task").hidden = !task;
  taskForm.elements.title.value = task?.title ?? "";
  taskForm.elements.description.value = task?.description ?? "";
  taskForm.elements.stage.value = stage;
  taskForm.elements.due.value = task?.due ?? "";
  taskForm.elements.startDate.value = task?.startDate ?? "";
  taskForm.elements.due.setCustomValidity("");
  taskForm.elements.priority.value = task?.priority ?? "";
  const sprints = currentBoard().sprints ?? [];
  taskForm.elements.sprintId.replaceChildren(new Option("Sin sprint", ""), ...sprints.map((sprint) => new Option(sprint.name, sprint.id)));
  taskForm.elements.sprintId.value = task?.sprintId ?? (!task ? currentBoard().activeSprintId ?? "" : "");
  for (const field of ["blocked", "points", "epic"]) taskForm.elements[field].value = task?.[field] ?? "";
  refreshTaskOwners(currentBoard(), task?.owner ?? "");
  updateStatusEmail();
  taskDialog.showModal();
}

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
  hint.textContent = ready
    ? `Abre Gmail en una pestaña nueva con un mensaje para ${email.to} con los datos guardados de la tarea. Revísalo y pulsa Enviar.`
    : !task.owner
      ? "Asigna y guarda un responsable para enviarle el estado por correo."
      : `Añade el correo de ${task.owner} en Configurar tablero › Responsables.`;
}

function trimmedValue(input) {
  const value = input.value.trim();
  input.setCustomValidity(value ? "" : "Escribe un nombre antes de guardar.");
  input.reportValidity();
  return value;
}

function saveTask(event) {
  event.preventDefault();
  const title = trimmedValue(taskForm.elements.title);
  if (!title) return;
  const values = Object.fromEntries(new FormData(taskForm));
  if (values.startDate && values.due && values.startDate > values.due) {
    taskForm.elements.due.setCustomValidity("El vencimiento debe ser igual o posterior al inicio previsto.");
    taskForm.elements.due.reportValidity();
    return;
  }
  const { boardId, taskId, initialOwner } = editingTask;
  const task = { ...values, title, description: values.description.trim(), id: taskId ?? crypto.randomUUID() };
  for (const field of ["owner", "blocked", "epic"]) task[field] = task[field].trim();
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    if (!boardStages(board).some((stage) => stage.id === task.stage)) throw new Error("El estado ya no existe");
    if (task.sprintId && !board.sprints?.some((sprint) => sprint.id === task.sprintId)) throw new Error("El sprint ya no existe");
    const profile = ownerProfile(board, task.owner);
    task.owner = profile?.name ?? task.owner;
    if (!taskId) {
      recordStage(task, task.stage, boardStages(board));
      board.tasks.push(task);
      return;
    }
    const index = board.tasks.findIndex((item) => item.id === taskId);
    if (index < 0) throw new Error("La tarea ya no existe");
    if (values.owner.trim() === initialOwner) task.owner = board.tasks[index].owner ?? "";
    recordStage(task, task.stage, boardStages(board), board.tasks[index].history);
    board.tasks[index] = task;
  })) {
    alert(get("status").textContent);
    return;
  }
  activeStage = task.stage;
  get("search").value = "";
  taskDialog.close();
  render();
  get("new-task").focus();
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
    const remove = button("danger", "Eliminar estado", () => {
      stageDrafts = stageDrafts.filter((item) => item.id !== stage.id);
      if (boardStages(currentBoard()).some((item) => item.id === stage.id)) {
        removedStages.push({ id: stage.id, name: stage.name.trim() || "Estado eliminado", target: "" });
      }
      renderStageEditors(stageDrafts[0].id);
    });
    remove.disabled = stageDrafts.length === 1;
    row.append(label, completion, remove);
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
  boardForm.elements.font.replaceChildren(...options.map((name) => new Option(name, name, false, name === selected)));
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
    populateFonts(boardForm.elements.font.value || "Consolas");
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
  get("font-settings").hidden = !configure;
  get("icon-settings").hidden = !configure;
  boardForm.elements.appIcon.value = appIcons.has(workspace.appIcon) ? workspace.appIcon : "wave";
  get("icon-preview").src = appIconSource(boardForm.elements.appIcon.value);
  get("font-status").textContent = "";
  populateFonts(configure ? currentBoard().font || "Consolas" : "Consolas");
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
taskForm.elements.owner.addEventListener("change", () => {
  refreshTaskOwners(workspace.boards.find((board) => board.id === editingTask.boardId));
});
for (const name of ["startDate", "due"]) {
  taskForm.elements[name].addEventListener("input", () => taskForm.elements.due.setCustomValidity(""));
}
get("delete-task").addEventListener("click", () => {
  if (!confirm("¿Eliminar esta tarea?")) return;
  const { boardId, taskId } = editingTask;
  if (!commit((next) => {
    const board = next.boards.find((item) => item.id === boardId);
    board.tasks = board.tasks.filter((task) => task.id !== taskId);
  })) {
    alert(get("status").textContent);
    return;
  }
  taskDialog.close();
  render();
  get("new-task").focus();
});
boardForm.elements.appIcon.addEventListener("change", (event) => {
  get("icon-preview").src = appIconSource(event.target.value);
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
      const oldNames = new Map((board.owners ?? []).map((owner) => [owner.id, normalize(owner.name)]));
      const renamedOwners = new Map(owners.filter((owner) => oldNames.has(owner.id))
        .map((owner) => [oldNames.get(owner.id), owner.name]));
      for (const task of board.tasks) {
        if (task.owner) task.owner = renamedOwners.get(normalize(task.owner)) ?? task.owner;
      }
      board.owners = owners;
      board.font = boardForm.elements.font.value || "Consolas";
      next.appIcon = boardForm.elements.appIcon.value;
      board.stages = stages;
    } else {
      const board = { id: crypto.randomUUID(), name, tasks: [] };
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
narrowScreen.addEventListener("change", () => setSidebar(!narrowScreen.matches && localStorage.getItem("pulso.sidebar") !== "closed"));
setSidebar(!narrowScreen.matches && localStorage.getItem("pulso.sidebar") !== "closed");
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
  period.name = period.name.trim();
  if (!period.name) {
    error.textContent = "Escribe un nombre para el sprint.";
    return;
  }
  const board = currentBoard();
  const id = draftingSprintFor === board.id ? crypto.randomUUID() : board.activeSprintId || crypto.randomUUID();
  if (!commit((next) => {
    const stored = next.boards.find((item) => item.id === board.id);
    stored.sprints ??= [];
    const index = stored.sprints.findIndex((item) => item.id === id);
    const sprint = { ...period, id };
    if (index < 0) stored.sprints.push(sprint);
    else stored.sprints[index] = sprint;
    stored.activeSprintId = id;
  })) {
    error.textContent = get("status").textContent;
    return;
  }
  draftingSprintFor = undefined;
  get("sprint-editor").open = false;
  renderDashboard(currentBoard());
});
get("new-sprint").addEventListener("click", () => {
  draftingSprintFor = currentBoard().id;
  dashboardPeriodKey = undefined;
  get("sprint-editor").open = true;
  renderDashboard(currentBoard());
  dashboardForm.elements.name.focus();
});
get("sprint-picker").addEventListener("change", (event) => {
  const boardId = currentBoard().id;
  const id = event.target.value;
  if (commit((next) => { next.boards.find((board) => board.id === boardId).activeSprintId = id; })) {
    draftingSprintFor = undefined;
  }
  renderDashboard(currentBoard());
});
get("report-views").addEventListener("click", (event) => {
  const view = event.target.closest("button[data-view]");
  if (!view) return;
  reportView = view.dataset.view;
  for (const tab of get("report-views").children) tab.setAttribute("aria-pressed", String(tab === view));
  renderDashboard(currentBoard());
});
function downloadWorkspace(name) {
  const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = `${name}-${localDate(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

get("export").addEventListener("click", () => downloadWorkspace("pulso-tableros"));
get("import").addEventListener("click", () => get("import-file").click());
get("import-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  let imported;
  try {
    imported = validateWorkspace(JSON.parse(await file.text()));
  } catch (error) {
    get("status").textContent = `No se importó «${file.name}». ${error instanceof SyntaxError ? "El archivo no es un JSON válido." : error.message}`;
    return;
  }
  const tasks = imported.boards.reduce((total, board) => total + board.tasks.length, 0);
  const question = `¿Reemplazar todos los tableros actuales por la copia «${file.name}»? ` +
    `Contiene ${imported.boards.length} tablero(s) y ${tasks} tarea(s). ` +
    "Antes se descargará una copia de los datos actuales.";
  if (!confirm(question)) return;
  if (!document.querySelector("main").inert) downloadWorkspace("pulso-antes-de-importar");
  prepareWorkspace(imported);
  workspace = imported;
  document.querySelector("main").inert = false;
  get("export").hidden = false;
  get("status").textContent = "";
  await persist(workspace);
  if (!saveError) get("status").textContent = `Copia importada: ${imported.boards.length} tablero(s) y ${tasks} tarea(s).`;
  activeStage = "todo";
  get("search").value = "";
  render();
});
channel?.addEventListener("message", (event) => {
  if (typeof event.data !== "string") return;
  const previousBoard = taskDialog.open && workspace.boards.find((board) => board.id === editingTask.boardId);
  workspace = JSON.parse(event.data);
  if (taskDialog.open) {
    const board = workspace.boards.find((item) => item.id === editingTask.boardId);
    let selected = taskForm.elements.owner.value;
    const savedTask = board?.tasks.find((task) => task.id === editingTask.taskId);
    if (savedTask && selected === editingTask.initialOwner) {
      selected = savedTask.owner ?? "";
    } else {
      const previous = ownerProfile(previousBoard, selected);
      const updated = previous && board?.owners?.find((owner) => owner.id === previous.id);
      if (updated) selected = updated.name;
    }
    editingTask.initialOwner = savedTask?.owner ?? "";
    refreshTaskOwners(board, selected);
    updateStatusEmail();
  }
  observeHistory(workspace, new Date().toISOString());
  render();
});
let installPrompt;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  get("install").hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  get("install").hidden = true;
});
get("install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  get("install").hidden = true;
});
// Etapa local: sin service worker. Se elimina cualquiera que haya quedado registrado de una prueba anterior.
navigator.serviceWorker?.getRegistrations?.().then((registrations) => {
  for (const registration of registrations) registration.unregister();
}).catch(() => {});
if (window.caches) caches.keys().then((keys) => keys.filter((key) => key.startsWith("pulso-")).forEach((key) => caches.delete(key))).catch(() => {});
start();
})();
