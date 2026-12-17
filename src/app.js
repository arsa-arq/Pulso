// Interfaz principal de Pulso: estado de la sesión, tablero, diálogos y eventos.
import { get, element, button } from "./dom.js";
import {
  boardStages, defaultPeriod, formatDuration, initialWorkspace, localDate, normalize, shiftDate, observeHistory,
  periodMetrics, prepareSprints, prepareWorkspace, recordSprintWork, recordStage, selectedSprint,
  stageDelays, combineBoards, taskKind, kindLabels, storyPoints, moveTaskToBoard, taskOwners, setTaskOwners, ownerNames, statusEmail, storageKey, placeTask, dueState, matchesFilters, initials, dashboardSummary, newBoard, defaultSprintFor, boardPriorities, ownerColors, nameTaken, pendingPredecessors, taskNeedsAttention, validateWorkspace, dateFormat, durationNumber,
  checklistProgress, cleanChecklist, shareOwners, managementReport, strategicReport, operationalReport, moveBoard, shareSprints, activeSprint, unfinishedInSprint, sprintDraft, createSprint, sprintProblem, draftGoal, draftPending, weekFor, weekStartOf, boardLife, taskLife, defaultSettings, prepareSettings, calendarCountries, holidaysFor, mergeHolidays, workingDaysBetween, isTopLevel, parentTask, subtaskProgress, subtasksOf, dueAlerts, dueAlertLevels, cleanMeeting, commitmentProgress, meetingCommitments, dueAlertLevel, daysBetween, descriptionText
} from "./model.js";
import { formatBytes, openStorage } from "./storage.js";
import { iconGallery, iconBackgrounds, iconSvg, legacyIcons } from "./icons.js";
import { renderGantt, renderRoadmap, renderSprintChart, reportStatus, reportHelp } from "./charts.js";
import { renderManagementReport, renderStrategicReport, renderOperationalReport } from "./reports.js";
import { setupRichEditor } from "./richtext.js";
import { syncState, updateSyncState, canLinkFile, canPickFolder, pickSaveFile, pickFolder, folderHasFile, writeFileHandle, filePermission } from "./sync.js";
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
