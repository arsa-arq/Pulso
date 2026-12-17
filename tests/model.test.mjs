import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultStages, initialWorkspace, normalize, observeHistory, periodMetrics, prepareSprints,
  prepareWorkspace, recordSprintWork, statusEmail, placeTask, dueState, matchesFilters, initials, taskStatus, taskProgress, dashboardSummary, shiftDate, daysBetween, newBoard, defaultSprintFor, ensureFirstSprint, assignUnsprintedToWeekOne, nextSprint, nameTaken, boardPriorities, dependencyOptions, dependencyLinks, pendingPredecessors, recordStage, sprintTimeline, stageDelays, taskNeedsAttention, validateWorkspace,
  subtasksOf, subtaskProgress, checklistProgress, cleanChecklist, nestedOrder, isTopLevel, parentTask, shareOwners, managementReport, boardLife, taskLife,
  holidaysFor, easterSunday, isWorkingDay, workingDaysBetween, mergeHolidays, prepareSettings, taskOwners, setTaskOwners, ownerNames, moveTaskToBoard, taskKind, epicName, storyPoints, sprintInsights, cfdInsights, roadmapData, taskFinishedAt, deadlineCompliance, scheduleIndex, scheduleLevel, operationalReport, strategicReport, workTasks, taskExpected, taskEarned, taskExecution, moveBoard, activeSprint, unfinishedInSprint, sprintDraft, createSprint, sprintProblem, shareSprints, isoWeek, weekFor, draftGoal,
  descriptionText, isRichText
} from "../src/model.js";

const at = (day, time = "12:00") => new Date(`2026-03-${String(day).padStart(2, "0")}T${time}:00`).toISOString();

test("recordStage marca el primer cierre solo al entrar a un estado terminado", () => {
  const task = {};
  recordStage(task, "todo", defaultStages);
  assert.equal(task.history.length, 1);
  assert.equal(task.history[0].kind, "created");
  recordStage(task, "done", defaultStages, task.history);
  assert.equal(task.history.at(-1).finished, true);
  recordStage(task, "done", defaultStages, task.history);
  assert.equal(task.history.length, 2, "repetir el mismo estado no añade eventos");
});

test("prepareSprints convierte el periodo antiguo en un sprint inicial", () => {
  const data = { boards: [{ id: "b", tasks: [], period: { start: "2026-03-01", end: "2026-03-14", goal: "5" } }] };
  assert.equal(prepareSprints(data), true);
  const [sprint] = data.boards[0].sprints;
  assert.equal(sprint.name, "Sprint inicial");
  assert.equal(data.boards[0].activeSprintId, sprint.id);
  assert.equal(prepareSprints(data), false);
});

test("observeHistory solo añade historial a tareas que no lo tienen", () => {
  const data = { boards: [{ id: "b", tasks: [{ id: "t", stage: "todo" }, { id: "u", stage: "doing", history: [] }] }] };
  assert.equal(observeHistory(data, at(1)), true);
  assert.equal(data.boards[0].tasks[0].history[0].kind, "observed");
  assert.deepEqual(data.boards[0].tasks[1].history, []);
});

test("recordSprintWork registra asignación, cambio y retiro del sprint", () => {
  const task = { id: "t", stage: "todo", sprintId: "s", points: "3" };
  const data = { boards: [{ id: "b", tasks: [task] }] };
  assert.equal(recordSprintWork(data, at(1)), true);
  assert.equal(recordSprintWork(data, at(1)), false, "sin cambios no hay evento nuevo");
  task.stage = "done";
  recordSprintWork(data, at(2));
  task.sprintId = "";
  recordSprintWork(data, at(3));
  const events = data.boards[0].sprintWork.t;
  assert.deepEqual(events.map((event) => event.sprint), ["s", "s", ""]);
  assert.equal(events[1].done, true);
  assert.equal(events[1].points, 3);
});

test("sprintTimeline calcula alcance y trabajo hecho por día", () => {
  const sprint = { id: "s", start: "2026-03-02", end: "2026-03-04" };
  const board = {
    id: "b",
    tasks: [],
    sprintWork: {
      a: [{ at: at(1), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 5 },
        { at: at(3), sprint: "s", stage: "done", name: "Hechas", done: true, points: 5 }],
      b: [{ at: at(2), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 3 }]
    }
  };
  const { days, initialRemaining, observed } = sprintTimeline(board, sprint, Date.parse(at(10)));
  assert.equal(observed, true);
  assert.equal(initialRemaining, 5);
  assert.deepEqual(days.map((day) => [day.scope, day.done]), [[5, 0], [8, 0], [8, 5], [8, 5]]);
});

test("periodMetrics cuenta creadas, terminadas y tiempo hasta el cierre", () => {
  const tasks = [
    { history: [{ at: at(1, "08:00"), kind: "created" }, { at: at(1, "20:00"), finished: true }] },
    { history: [{ at: at(2), kind: "created" }] },
    { history: [{ at: at(1), kind: "observed" }, { at: at(2), finished: true }] }
  ];
  const result = periodMetrics(tasks, { start: "2026-03-01", end: "2026-03-02" });
  assert.deepEqual(result, { created: 2, finished: 2, averageCycle: 12 });
  assert.equal(periodMetrics(tasks, { start: "2026-03-05", end: "2026-03-06" }).averageCycle, null);
});

test("stageDelays resume tareas activas y vencidas por estado", () => {
  const board = { tasks: [
    { stage: "todo", due: "2026-03-01", history: [{ at: at(1, "00:00") }] },
    { stage: "todo", history: [{ at: at(2, "00:00") }] },
    { stage: "done", due: "2026-03-01", history: [{ at: at(1) }] }
  ] };
  const [todo, doing] = stageDelays(board, "2026-03-03", Date.parse(at(3, "00:00")));
  assert.deepEqual([todo.active, todo.overdue, todo.averageHours], [2, 1, 36]);
  assert.deepEqual([doing.active, doing.averageHours], [0, null]);
});

test("taskNeedsAttention detecta bloqueadas y vencidas, no terminadas", () => {
  const open = { complete: false };
  assert.equal(taskNeedsAttention({ blocked: "Proveedor" }, open, "2026-03-05"), true);
  assert.equal(taskNeedsAttention({ due: "2026-03-01" }, open, "2026-03-05"), true);
  assert.equal(taskNeedsAttention({ due: "2026-03-01" }, { complete: true }, "2026-03-05"), false);
  assert.equal(taskNeedsAttention({}, open, "2026-03-05"), false);
});

test("validateWorkspace acepta copias válidas y rechaza las incompletas", () => {
  const data = initialWorkspace();
  data.activeId = "otro";
  assert.equal(validateWorkspace(data).activeId, data.boards[0].id, "corrige el tablero activo");
  assert.throws(() => validateWorkspace({ version: 2, boards: [] }), /no es una copia/);
  assert.throws(() => validateWorkspace({ version: 1, boards: [{ id: "b", name: "B" }] }), /tablero incompleto/);
  assert.throws(() => validateWorkspace({ version: 1, boards: [{ id: "b", name: "B", tasks: [{ id: "t" }] }] }), /tarea incompleta/);
});

test("prepareWorkspace no informa cambios en datos ya preparados", () => {
  const data = initialWorkspace();
  data.boards[0].tasks.push({ id: "t", title: "T", stage: "todo" });
  assert.equal(prepareWorkspace(data, at(1)), true);
  assert.equal(prepareWorkspace(data, at(2)), false);
});

test("normalize ignora mayúsculas y tildes", () => {
  assert.equal(normalize("Épica Única"), "epica unica");
});

test("statusEmail arma el correo de estado para el responsable", () => {
  const board = {
    name: "Obra",
    owners: [{ id: "o", name: "Ana Pérez", email: "ana@example.com", color: "#000" }],
    sprints: [{ id: "s", name: "Sprint 3" }],
    tasks: []
  };
  const task = { title: "Planos", stage: "doing", owner: "ana pérez", due: "2026-03-01", blocked: "Falta firma", sprintId: "s", points: "", description: "" };
  const email = statusEmail(board, task, "2026-03-05");
  assert.equal(email.to, "ana@example.com");
  assert.equal(email.subject, "Estado de la tarea: Planos · En curso · 50 %");
  assert.match(email.body, /^Hola Ana Pérez,/);
  assert.match(email.body, /- Estado: En curso\n/);
  assert.match(email.body, /- Fecha de fin: .*\(vencida hace 4 días\)/);
  assert.match(email.body, /- Responsable: Ana Pérez/);
  assert.match(email.body, /- Prioridad: Sin definir/);
  assert.match(email.body, /- Fecha de inicio: Sin definir/);
  assert.match(email.body, /- Bloqueo: Falta firma/);
  assert.match(email.body, /- Sprint: Sprint 3/);
  assert.doesNotMatch(email.body, /Puntos|DESCRIPCIÓN|LISTA DE CHEQUEO/);
  assert.equal(statusEmail(board, { ...task, owner: "Luis" }, "2026-03-05").to, "", "sin correo si no está en el directorio");
});

test("statusEmail detalla responsable, fechas, avance, lista de chequeo, subtareas y prioridad", () => {
  const board = {
    name: "Obra", sprints: [], owners: [{ name: "Ana", email: "ana@example.com" }],
    stages: [{ id: "todo", name: "Por hacer" }, { id: "doing", name: "En curso" }, { id: "done", name: "Hecho", complete: true }],
    tasks: [
      { id: "p", title: "Entrega", stage: "doing", owners: ["Ana"], priority: "Alta", startDate: "2026-03-01", due: "2026-03-11",
        checklist: [{ id: "1", text: "Planos", done: true }, { id: "2", text: "Memoria", done: false }] },
      { id: "c1", title: "Cálculo", stage: "done", parentId: "x", owners: ["Luis"] },
      { id: "s1", title: "Revisión", stage: "done", parentId: "p", owners: ["Luis"], due: "2026-03-04" },
      { id: "s2", title: "Firma", stage: "todo", parentId: "p", priority: "Baja" }
    ]
  };
  const sub = statusEmail(board, board.tasks[0], "2026-03-06");
  assert.match(sub.body, /- Responsable: Ana\n- Prioridad: Alta/);
  assert.match(sub.body, /- Fecha de inicio: 1 de mar de 2026/);
  assert.match(sub.body, /- Fecha de fin: 11 de mar de 2026 \(faltan 5 días\)/);
  assert.match(sub.body, /- Duración prevista: 11 días/);
  assert.match(sub.body, /- Avance: 50 % ▰▰▰▰▰▱▱▱▱▱/, "promedio de subtareas");
  assert.match(sub.body, /- Avance esperado a hoy: 50 %/);
  assert.match(sub.body, /LISTA DE CHEQUEO \(1 de 2\)\n  \[x\] Planos\n  \[ \] Memoria/);
  assert.match(sub.body, /SUBTAREAS\n  • Revisión — Hecho · 100 % · Luis · 4 de mar de 2026\n  • Firma — Por hacer · 0 % · Sin asignar · Prioridad Baja/);
  assert.match(sub.html, /Pulso · Estado de la tarea/);
  assert.match(sub.html, />Lista de chequeo · 1 de 2</);
  assert.match(sub.html, /text-decoration:line-through">Planos</);
  assert.match(sub.html, />Alta</);
  assert.match(sub.html, /Subtareas · 1 de 2 terminadas/);
  const unsafe = statusEmail({ ...board, tasks: [{ ...board.tasks[0], title: "<script>x</script>" }] }, { ...board.tasks[0], title: "<script>x</script>" }, "2026-03-06");
  assert.doesNotMatch(unsafe.html, /<script>/, "escapa el texto de la tarea");
  const child = statusEmail(board, board.tasks[3], "2026-03-06");
  assert.match(child.subject, /^Estado de la subtarea: Firma/);
  assert.match(child.body, /- Subtarea de: Entrega/);
});

test("placeTask reordena dentro del tablero", () => {
  const board = { tasks: [{ id: "a" }, { id: "b" }, { id: "c" }] };
  placeTask(board, "c", "a");
  assert.deepEqual(board.tasks.map((task) => task.id), ["c", "a", "b"]);
  placeTask(board, "c", null);
  assert.deepEqual(board.tasks.map((task) => task.id), ["a", "b", "c"]);
  assert.throws(() => placeTask(board, "x", null), /ya no existe/);
});

test("dueState distingue vencida, próxima y terminada", () => {
  const open = { complete: false };
  assert.equal(dueState({ due: "2026-03-01" }, open, "2026-03-05"), "late");
  assert.equal(dueState({ due: "2026-03-07" }, open, "2026-03-05"), "soon");
  assert.equal(dueState({ due: "2026-03-08" }, open, "2026-03-05"), "");
  assert.equal(dueState({ due: "2026-03-01" }, { complete: true }, "2026-03-05"), "done");
  assert.equal(dueState({}, open, "2026-03-05"), "");
});

test("matchesFilters combina búsqueda, responsable, prioridad y atención", () => {
  const open = { complete: false };
  const task = { title: "Revisar Planos", description: "", owner: "Ana María", priority: "Alta", due: "2026-03-01" };
  const base = { search: "", owner: "", priority: "", attention: false };
  assert.equal(matchesFilters(task, open, { ...base, search: "planos" }, "2026-03-05"), true);
  assert.equal(matchesFilters(task, open, { ...base, owner: "ana maria" }, "2026-03-05"), true);
  assert.equal(matchesFilters(task, open, { ...base, owner: "-" }, "2026-03-05"), false);
  assert.equal(matchesFilters(task, open, { ...base, priority: "Baja" }, "2026-03-05"), false);
  assert.equal(matchesFilters(task, open, { ...base, attention: true }, "2026-03-05"), true);
  assert.equal(matchesFilters({ ...task, due: "" }, open, { ...base, attention: true }, "2026-03-05"), false);
});

test("initials toma las iniciales del responsable", () => {
  assert.equal(initials("Ana María Pérez"), "AP");
  assert.equal(initials("carlos"), "CA");
});

test("taskStatus prioriza terminada, bloqueada y vencida", () => {
  assert.equal(taskStatus({ blocked: "x", due: "2026-01-01" }, { complete: true }, "2026-03-05"), "done");
  assert.equal(taskStatus({ blocked: "x", due: "2026-01-01" }, {}, "2026-03-05"), "blocked");
  assert.equal(taskStatus({ due: "2026-01-01" }, {}, "2026-03-05"), "late");
  assert.equal(taskStatus({}, {}, "2026-03-05"), "open");
});

test("taskProgress estima el avance por la posición del estado", () => {
  assert.equal(taskProgress(defaultStages[0], defaultStages), 0);
  assert.equal(taskProgress(defaultStages[1], defaultStages), 50);
  assert.equal(taskProgress(defaultStages[2], defaultStages), 100);
});

test("dashboardSummary resume tareas, puntos y carga por responsable", () => {
  const board = { tasks: [
    { stage: "done", points: "3", owner: "Ana" },
    { stage: "todo", points: "2", owner: "ana", due: "2026-03-01" },
    { stage: "doing", blocked: "x" }
  ] };
  const summary = dashboardSummary(board, null, "2026-03-05");
  assert.deepEqual([summary.total, summary.done, summary.late, summary.blocked, summary.points, summary.pointsDone, summary.percent], [3, 1, 1, 1, 5, 3, 33]);
  assert.deepEqual(summary.owners.get("ana"), { name: "Ana", active: 1, late: 1, done: 1 });
});

test("shiftDate y daysBetween operan por días calendario", () => {
  assert.equal(shiftDate("2026-02-27", 3), "2026-03-02");
  assert.equal(daysBetween("2026-02-27", "2026-03-02"), 3);
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
});

test("newBoard crea el sprint Semana 1 y las tareas nuevas van al sprint activo", () => {
  const board = newBoard("Obra", "2026-03-02");
  assert.deepEqual([board.sprints[0].name, board.sprints[0].start, board.sprints[0].end], ["Semana 1", "2026-03-02", "2026-03-08"]);
  assert.equal(defaultSprintFor(board), board.sprints[0].id);
  board.sprints.push({ id: "s2", name: "Semana 2" });
  board.activeSprintId = "s2";
  assert.equal(defaultSprintFor(board), "s2");
  board.activeSprintId = "";
  assert.equal(defaultSprintFor(board), "");
});

test("ensureFirstSprint añade Semana 1 solo a tableros sin sprints", () => {
  const data = { boards: [{ id: "a", tasks: [] }, { id: "b", tasks: [], sprints: [{ id: "s", name: "Sprint inicial" }], activeSprintId: "s" }] };
  assert.equal(ensureFirstSprint(data, "2026-03-02"), true);
  assert.equal(data.boards[0].sprints[0].name, "Semana 1");
  assert.equal(data.boards[0].activeSprintId, data.boards[0].sprints[0].id);
  assert.equal(data.boards[1].sprints.length, 1);
  assert.equal(ensureFirstSprint(data, "2026-03-02"), false);
});

test("dependencyOptions evita ciclos", () => {
  const board = { tasks: [{ id: "a" }, { id: "b", dependsOn: ["a"] }, { id: "c", dependsOn: ["b"] }, { id: "d" }] };
  assert.deepEqual(dependencyOptions(board, "a").map((task) => task.id), ["d"]);
  assert.deepEqual(dependencyOptions(board, "c").map((task) => task.id), ["a", "b", "d"]);
  assert.equal(dependencyOptions(board, undefined).length, 4);
});

test("dependencyLinks detecta conflictos de fechas y pendingPredecessors las pendientes", () => {
  const board = { stages: defaultStages, tasks: [
    { id: "a", title: "A", stage: "todo", startDate: "2026-03-01", due: "2026-03-05" },
    { id: "b", title: "B", stage: "todo", startDate: "2026-03-03", due: "2026-03-08", dependsOn: ["a", "x"] },
    { id: "c", title: "C", stage: "todo", startDate: "2026-03-06", dependsOn: ["a"] },
    { id: "d", title: "D", stage: "done", due: "2026-03-01" },
    { id: "e", title: "E", stage: "todo", dependsOn: ["d", "a"] }
  ] };
  const links = dependencyLinks(board);
  assert.deepEqual(links.map((link) => `${link.from.id}>${link.to.id}:${link.conflict}`), ["a>b:true", "a>c:false", "d>e:false", "a>e:false"]);
  assert.deepEqual(pendingPredecessors(board, board.tasks[4]).map((task) => task.id), ["a"]);
});

test("assignUnsprintedToWeekOne pasa a Semana 1 las tareas sin sprint una sola vez", () => {
  const data = { boards: [
    { id: "a", sprints: [{ id: "w1", name: "Semana 1" }], tasks: [{ id: "1" }, { id: "2", sprintId: "otro" }] },
    { id: "b", sprints: [{ id: "s", name: "Sprint inicial" }], tasks: [{ id: "3" }] }
  ] };
  assert.equal(assignUnsprintedToWeekOne(data), true);
  assert.deepEqual(data.boards.flatMap((board) => board.tasks.map((task) => task.sprintId)), ["w1", "otro", undefined]);
  data.boards[0].tasks.push({ id: "4" });
  assert.equal(assignUnsprintedToWeekOne(data), false);
  assert.equal(data.boards[0].tasks[2].sprintId, undefined, "no vuelve a reasignar tareas nuevas sin sprint");
});

test("nextSprint propone la semana siguiente", () => {
  assert.deepEqual(nextSprint({ sprints: [] }, "2026-03-02"), { name: "Semana 1", start: "2026-03-02", end: "2026-03-08" });
  const board = { sprints: [{ name: "Semana 1", start: "2026-03-02", end: "2026-03-08" }] };
  assert.deepEqual(nextSprint(board, "2026-03-04"), { name: "Semana 2", start: "2026-03-09", end: "2026-03-15" });
  assert.equal(nextSprint({ sprints: [{ name: "Sprint inicial", start: "2026-01-01", end: "2026-01-14" }] }, "2026-03-04").name, "Sprint 2");
  assert.equal(nextSprint(board, "2026-04-01").start, "2026-04-01", "si el último ya pasó, empieza hoy");
});

test("nameTaken compara sin tildes ni mayúsculas", () => {
  assert.equal(nameTaken(["Revisión"], " revision "), true);
  assert.equal(nameTaken(["Alta"], "Urgente"), false);
  assert.deepEqual(boardPriorities({}), ["Alta", "Media", "Baja"]);
});

test("subtareas: relación con la principal, avance y orden anidado", () => {
  const board = newBoard("Demo", "2026-03-02");
  board.tasks = [
    { id: "a", title: "Principal", stage: "todo" },
    { id: "b", title: "Otra", stage: "todo" },
    { id: "a1", title: "Hija 1", stage: "done", parentId: "a" },
    { id: "a2", title: "Hija 2", stage: "todo", parentId: "a" },
    { id: "x", title: "Huérfana", stage: "todo", parentId: "borrada" }
  ];
  assert.deepEqual(subtasksOf(board, "a").map((task) => task.id), ["a1", "a2"]);
  assert.deepEqual(subtaskProgress(board, "a"), { done: 1, total: 2 });
  assert.equal(parentTask(board, board.tasks[2]).id, "a");
  assert.equal(isTopLevel(board, board.tasks[2]), false);
  assert.equal(isTopLevel(board, board.tasks[4]), true);
  assert.deepEqual(nestedOrder(board, board.tasks).map((task) => task.id), ["a", "a1", "a2", "b", "x"]);
  const email = statusEmail(board, board.tasks[0], "2026-03-02");
  assert.match(email.body, /Subtareas terminadas: 1 de 2/);
});

test("lista de chequeo: limpia elementos vacíos y calcula el avance", () => {
  const items = cleanChecklist([{ id: "1", text: " Revisar ", done: true }, { text: "   " }, { text: "Probar" }]);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, "Revisar");
  assert.ok(items[1].id);
  assert.deepEqual(checklistProgress({ checklist: items }), { done: 1, total: 2 });
  assert.deepEqual(checklistProgress({}), { done: 0, total: 0 });
});

test("responsables: un directorio común para todos los tableros, sin duplicados", () => {
  const data = { version: 1, boards: [
    { id: "1", name: "A", tasks: [], owners: [{ id: "o1", name: "Ana Pérez", email: "", color: "#111111" }] },
    { id: "2", name: "B", tasks: [], owners: [{ id: "o2", name: "ana perez", email: "ana@example.com", color: "#222222" }, { id: "o3", name: "Luis", email: "l@example.com" }] },
    { id: "3", name: "C", tasks: [] }
  ] };
  assert.equal(shareOwners(data), true);
  assert.deepEqual(data.owners.map((owner) => owner.name), ["Ana Pérez", "Luis"]);
  assert.equal(data.owners[0].email, "ana@example.com");
  assert.ok(data.owners[1].color);
  for (const board of data.boards) assert.deepEqual(board.owners, data.owners);
  assert.notEqual(data.boards[0].owners, data.boards[1].owners);
  assert.equal(shareOwners(data), false);
  data.boards.push({ id: "4", name: "Nuevo", tasks: [] });
  shareOwners(data);
  assert.equal(data.boards[3].owners.length, 2);
});

test("informe gerencial: estatus de actividades y bloqueos por proyecto", () => {
  const board = newBoard("Proyecto X", "2026-03-02");
  board.tasks = [
    { id: "1", title: "A", stage: "todo" },
    { id: "2", title: "B", stage: "doing", blocked: "Falta proveedor", owner: "Ana", due: "2026-03-01" },
    { id: "3", title: "C", stage: "done", blocked: "ya no cuenta" },
    { id: "4", title: "Hija", stage: "todo", parentId: "1", blocked: "Espera firma" }
  ];
  const empty = newBoard("Vacío", "2026-03-02");
  const report = managementReport({ boards: [board, empty] }, "2026-03-05");
  const [project, second] = report.projects;
  assert.deepEqual([project.total, project.pending, project.progress, project.done, project.overdue, project.percent], [3, 1, 1, 1, 1, 33]);
  assert.deepEqual(project.blocks.map((item) => [item.title, item.parent]), [["B", ""], ["Hija", "A"]]);
  assert.equal(project.health, "attention");
  assert.equal(second.health, "empty");
  assert.equal(report.totals.blocks, 2);
  assert.equal(report.totals.total, 3);
});

test("vida del tablero y vida remanente de una tarea", () => {
  const board = { start: "2026-12-01", end: "2026-12-31" };
  const life = boardLife(board, "2026-12-10");
  assert.deepEqual([life.total, life.elapsed, life.remaining, life.state, life.percent], [31, 10, 21, "active", 32]);
  assert.equal(boardLife(board, "2026-11-20").state, "before");
  assert.equal(boardLife(board, "2027-01-05").remaining, 0);
  assert.equal(boardLife({ start: "2026-12-05", end: "2026-12-01" }, "2026-12-10"), null);
  assert.equal(boardLife({}, "2026-12-10"), null);
  assert.equal(taskLife(board, { due: "2026-12-20" }, "2026-12-10").margin, 11);
  assert.equal(taskLife(board, { due: "2027-01-03" }, "2026-12-10").margin, -3);
  assert.equal(taskLife(board, {}, "2026-12-10").margin, null);
  assert.equal(taskLife({}, { due: "2026-12-20" }, "2026-12-10"), null);
});

test("calendario: Pascua y festivos de Colombia 2027 (Ley 51 de 1983 y Ley 2578 de 2026)", () => {
  assert.equal(easterSunday(2026), "2026-04-05");
  assert.equal(easterSunday(2027), "2027-03-28");
  const dates = holidaysFor("CO", 2027).map((item) => item.date.slice(5));
  assert.deepEqual(dates, ["01-01", "01-11", "03-22", "03-25", "03-26", "05-01", "05-10", "05-31", "06-07", "07-05", "07-12", "07-20", "08-07", "08-16", "10-18", "11-01", "11-15", "12-08", "12-25"]);
  assert.equal(holidaysFor("CO", 2026).length, 18);
  assert.deepEqual(holidaysFor("MX", 2026).map((item) => item.date.slice(5)), ["01-01", "02-02", "03-16", "05-01", "09-16", "11-16", "12-25"]);
  assert.equal(holidaysFor("CUSTOM", 2026).length, 0);
});

test("calendario: días hábiles con fin de semana y festivos", () => {
  const calendar = { weekend: [6, 0], holidays: [{ date: "2027-01-11", name: "Reyes" }] };
  assert.equal(isWorkingDay("2027-01-09", calendar), false);
  assert.equal(isWorkingDay("2027-01-11", calendar), false);
  assert.equal(isWorkingDay("2027-01-12", calendar), true);
  assert.equal(workingDaysBetween("2027-01-08", "2027-01-15", calendar), 4);
  assert.equal(mergeHolidays([{ date: "2027-01-11", name: "Propio" }], [{ date: "2027-01-11", name: "Reyes" }, { date: "2027-01-01", name: "Año" }]).map((item) => item.name).join(","), "Año,Propio");
});

test("configuración: se crea una vez y conserva icono y tipo de letra previos", () => {
  const data = { appIcon: "note", activeId: "1", boards: [{ id: "1", font: "Arial", tasks: [] }] };
  assert.equal(prepareSettings(data), true);
  assert.equal(data.settings.appIcon, "note");
  assert.equal(data.settings.font, "Arial");
  assert.equal(data.settings.calendar.country, "CO");
  assert.equal(prepareSettings(data), false);
});

test("varios responsables por tarea", () => {
  assert.deepEqual(taskOwners({ owner: "Ana" }), ["Ana"], "datos antiguos con un solo responsable");
  assert.deepEqual(taskOwners({ owners: ["Ana", " ana ", "Luis", ""] }), ["Ana", "Luis"]);
  const task = setTaskOwners({ title: "Planos", stage: "doing" }, ["Luis", "Ana"]);
  assert.equal(task.owner, "Luis", "owner guarda el primero para compatibilidad");
  assert.equal(ownerNames(["Ana", "Luis", "Eva"]), "Ana, Luis y Eva");
  const base = { search: "", owner: "", priority: "", attention: false };
  assert.equal(matchesFilters(task, {}, { ...base, owner: "ana" }, "2026-03-05"), true);
  assert.equal(matchesFilters(task, {}, { ...base, owner: "-" }, "2026-03-05"), false);
  const board = { name: "Obra", stages: [{ id: "doing", name: "En curso" }], sprints: [],
    owners: [{ name: "Ana", email: "ana@example.com" }, { name: "Luis", email: "luis@example.com" }], tasks: [task] };
  const email = statusEmail(board, task, "2026-03-05");
  assert.equal(email.to, "luis@example.com,ana@example.com");
  assert.match(email.body, /Hola Luis y Ana,/);
  const summary = dashboardSummary({ ...board, stages: [{ id: "doing", name: "En curso" }] }, "2026-03-05");
  assert.equal(summary.owners.get("ana").active, 1);
  assert.equal(summary.owners.get("luis").active, 1);
});

test("mover una tarea con sus subtareas a otro tablero", () => {
  const stages = [{ id: "a1", name: "Por hacer" }, { id: "a2", name: "Hecho", complete: true }];
  const data = { boards: [
    { id: "A", name: "A", stages, tasks: [
      { id: "t", title: "T", stage: "a1", dependsOn: ["x"], history: [{ stage: "a1" }] },
      { id: "s", title: "S", stage: "a2", parentId: "t", history: [{ stage: "a2", finished: true }] },
      { id: "x", title: "X", stage: "a1", dependsOn: ["t"], history: [] }] },
    { id: "B", name: "B", activeSprintId: "sb", sprints: [{ id: "sb", name: "Semana 1" }],
      stages: [{ id: "b1", name: "Pendiente" }, { id: "b2", name: "Hecho", complete: true }], tasks: [] }
  ] };
  assert.equal(moveTaskToBoard(data, "A", "t", "B", "b1"), 2);
  const [a, b] = data.boards;
  assert.deepEqual(a.tasks.map((t) => t.id), ["x"]);
  assert.deepEqual(a.tasks[0].dependsOn, []);
  const t = b.tasks.find((item) => item.id === "t");
  const s = b.tasks.find((item) => item.id === "s");
  assert.equal(t.stage, "b1");
  assert.equal(t.sprintId, "sb");
  assert.deepEqual(t.dependsOn, []);
  assert.equal(s.stage, "b2", "la subtarea conserva el estado por nombre");
  assert.equal(s.history.at(-1).finished, undefined, "no se cuenta como terminada dos veces");
  assert.throws(() => moveTaskToBoard(data, "B", "s", "A", "a1"));
});

test("tipo de tarea, épica y puntos Fibonacci", () => {
  const board = { tasks: [{ id: "e", title: "Épica A" }, { id: "s", title: "Sub", parentId: "e" }, { id: "d", title: "Entrega", checklist: [{ id: "c", text: "x", done: false }] }, { id: "n", title: "Nada", epic: "Viejo" }] };
  assert.equal(taskKind(board, board.tasks[0]), "epic", "con subtareas se considera épica");
  assert.equal(taskKind(board, board.tasks[2]), "delivery", "con lista de chequeo se considera entrega");
  assert.equal(taskKind(board, { ...board.tasks[0], kind: "" }), "", "el tipo guardado manda");
  assert.equal(epicName(board, board.tasks[1]), "Épica A");
  assert.equal(epicName(board, board.tasks[0]), "Épica A");
  assert.equal(epicName(board, board.tasks[3]), "Viejo");
  assert.deepEqual(storyPoints, [0, 1, 2, 3, 5, 8, 13, 21]);
  assert.ok(storyPoints.every((value) => value <= 30));
});

test("sprintInsights calcula ritmo, proyección y guía por días hábiles", () => {
  // Sprint de lunes 2 a domingo 8 de marzo de 2026: 5 días hábiles.
  const sprint = { id: "s", start: "2026-03-02", end: "2026-03-08" };
  const board = { stages: [{ id: "todo", name: "Por hacer" }, { id: "done", name: "Hechas", complete: true }],
    tasks: [{ id: "a", title: "A", sprintId: "s", stage: "done", points: "5" }, { id: "b", title: "B", sprintId: "s", stage: "todo", points: "" }],
    sprintWork: {
      a: [{ at: at(1), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 5 }, { at: at(3, "10:00"), sprint: "s", stage: "done", name: "Hechas", done: true, points: 5 }],
      b: [{ at: at(1), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 5 }]
    } };
  const calendar = { weekend: [6, 0], holidays: [] };
  const info = sprintInsights(board, sprint, calendar, Date.parse(at(4, "18:00")));
  assert.equal(info.scope, 10);
  assert.equal(info.remaining, 5);
  assert.equal(info.elapsedWorking, 3);
  assert.equal(info.leftWorking, 2);
  assert.equal(info.ideal.at(-1), 0);
  assert.equal(info.ideal.at(-2), 0, "el fin de semana no baja la guía");
  assert.ok(Math.abs(info.velocity - 5 / 3) < 1e-9);
  assert.equal(info.projectedEnd, "2026-03-09", "al ritmo actual termina después del sprint");
  assert.equal(info.status, "risk");
  assert.equal(info.unestimated, 1);
});

test("cfdInsights y roadmapData", () => {
  const sprint = { id: "s", name: "S1", start: "2026-03-02", end: "2026-03-08" };
  const board = { stages: [{ id: "todo", name: "Por hacer" }, { id: "doing", name: "En curso" }, { id: "done", name: "Hechas", complete: true }],
    sprints: [sprint, { id: "n", name: "S2", start: "2026-03-09", end: "2026-03-15" }],
    tasks: [{ id: "a", title: "A", sprintId: "s", stage: "done", points: "5", kind: "delivery", checklist: [{ id: "1", text: "x", done: true }, { id: "2", text: "y", done: false }] },
      { id: "b", title: "B", sprintId: "s", stage: "doing", points: "3" }, { id: "c", title: "C", stage: "todo" }],
    sprintWork: {
      a: [{ at: at(1), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 5 }, { at: at(3, "10:00"), sprint: "s", stage: "done", name: "Hechas", done: true, points: 5 }],
      b: [{ at: at(1), sprint: "s", stage: "todo", name: "Por hacer", done: false, points: 3 }, { at: at(4, "09:00"), sprint: "s", stage: "doing", name: "En curso", done: false, points: 3 }]
    } };
  const cfd = cfdInsights(board, sprint, { weekend: [6, 0], holidays: [] }, Date.parse(at(4, "18:00")));
  assert.equal(cfd.done, 1);
  assert.equal(cfd.wip, 1);
  assert.equal(cfd.waiting, 0);
  assert.equal(cfd.growth.name, "En curso");
  const road = roadmapData(board, "2026-03-04");
  assert.equal(road.current.name, "S1");
  assert.equal(road.next.name, "S2");
  assert.equal(road.unplanned, 1);
  assert.equal(road.deliveries[0].percent, 50);
  assert.equal(road.current.percent, 63);
});

test("indicadores de cumplimiento para los informes", () => {
  const stages = [{ id: "todo", name: "Por hacer" }, { id: "done", name: "Hechas", complete: true }];
  const board = { name: "Obra", stages, start: "2026-01-01", end: "2026-12-31", sprints: [],
    tasks: [
      { id: "a", title: "A", stage: "done", due: "2026-03-10", owners: ["Ana"], owner: "Ana", history: [{ at: "2026-03-09T15:00:00", finished: true }] },
      { id: "b", title: "B", stage: "done", due: "2026-03-05", owners: ["Ana", "Luis"], owner: "Ana", history: [{ at: "2026-03-08T15:00:00", finished: true }] },
      { id: "c", title: "C", stage: "todo", due: "2026-03-01", owners: ["Luis"], owner: "Luis", history: [] },
      { id: "d", title: "D", stage: "todo", due: "2026-03-12", blocked: "Proveedor", history: [] }
    ] };
  assert.equal(taskFinishedAt(board.tasks[0]), "2026-03-09");
  assert.deepEqual(deadlineCompliance(board, board.tasks), { measured: 2, onTime: 1, percent: 50 });
  assert.equal(scheduleIndex(40, { state: "active", percent: 50 }), 0.8);
  assert.equal(scheduleLevel(0.8), "warn");
  assert.equal(scheduleLevel(1.1), "ok");
  const op = operationalReport([board], "2026-03-10");
  assert.equal(op.late, 1);
  assert.equal(op.blocked, 1);
  assert.equal(op.compliance, 50);
  const ana = op.owners.find((owner) => owner.name === "Ana");
  assert.equal(ana.compliance, 50);
  assert.equal(op.pending[0].state, "blocked");
  const report = managementReport({ boards: [board] }, "2026-03-10");
  assert.equal(report.projects[0].compliance.percent, 50);
  const strategic = strategicReport([board], "2026-03-10", { weekend: [6, 0], holidays: [] });
  assert.equal(strategic.weeks.length, 8);
  assert.equal(strategic.weeks.at(-1).done, 2);
});

test("ejecución medida por tareas, no por tablero", () => {
  const board = { stages: [{ id: "todo", name: "Por hacer" }, { id: "doing", name: "En curso" }, { id: "done", name: "Hecho", complete: true }], tasks: [
    { id: "e", title: "Épica", stage: "doing" },
    { id: "s1", title: "Sub 1", stage: "done", parentId: "e", due: "2026-03-01" },
    { id: "s2", title: "Sub 2", stage: "todo", parentId: "e", startDate: "2026-03-01", due: "2026-03-21" },
    { id: "c", title: "Con chequeo", stage: "doing", due: "2026-03-05", checklist: [{ id: "1", text: "a", done: true }, { id: "2", text: "b", done: false }] },
    { id: "x", title: "Sin fecha", stage: "todo" }
  ] };
  assert.deepEqual(workTasks(board).map((task) => task.id), ["s1", "s2", "c", "x"]);
  assert.equal(taskExpected(board.tasks[2], "2026-03-11"), 50);
  assert.equal(taskExpected(board.tasks[4], "2026-03-11"), null);
  assert.equal(taskEarned(board, board.tasks[3]), 50);
  const run = taskExecution(board, workTasks(board), "2026-03-11");
  assert.deepEqual([run.dated, run.undated, run.expectedSum, run.earnedSum, run.index], [3, 1, 250, 150, 0.6]);
  const report = managementReport({ boards: [board] }, "2026-03-11");
  assert.equal(report.projects[0].total, 4);
  assert.equal(report.totals.index, 0.6);
  assert.equal(report.projects[0].lateTasks[0].title, "Con chequeo");
});

test("mover tableros arriba y abajo en el menú", () => {
  const data = { boards: [{ id: "a" }, { id: "b" }, { id: "c" }] };
  assert.equal(moveBoard(data, "c", -1), true);
  assert.deepEqual(data.boards.map((board) => board.id), ["a", "c", "b"]);
  assert.equal(moveBoard(data, "a", -1), false);
  assert.equal(moveBoard(data, "b", 1), false);
  assert.equal(moveBoard(data, "a", 1), true);
  assert.deepEqual(data.boards.map((board) => board.id), ["c", "a", "b"]);
});

test("sprints semanales: nombre por número de semana, vigencia por fechas y paso de pendientes", () => {
  assert.deepEqual(isoWeek("2026-12-10"), { week: 50, year: 2026 });
  assert.deepEqual(isoWeek("2027-01-01"), { week: 53, year: 2026 });
  assert.deepEqual(weekFor("2026-12-10", 1), { name: "Semana 50 · 2026", start: "2026-12-07", end: "2026-12-13" });
  assert.deepEqual(weekFor("2026-12-10", 0), { name: "Semana 50 · 2026", start: "2026-12-06", end: "2026-12-12" });
  const board = { stages: [{ id: "todo", name: "Por hacer" }, { id: "done", name: "Hecho", complete: true }],
    tasks: [{ id: "a", title: "A", stage: "todo", sprintId: "s1" }, { id: "b", title: "B", stage: "done", sprintId: "s1" }, { id: "c", title: "C", stage: "todo", sprintId: "" }] };
  const data = { boards: [board], sprints: [{ id: "s1", name: "Semana 50 · 2026", start: "2026-12-07", end: "2026-12-13" }], activeSprintId: "s1", migrations: { globalSprints: true, weeklySprints: true } };
  const draft = sprintDraft(data, "2026-12-10");
  assert.deepEqual([draft.name, draft.start, draft.end], ["Semana 51 · 2026", "2026-12-14", "2026-12-20"]);
  assert.equal(draft.goal, "1", "75 % de 1 tarea no terminada, hacia arriba");
  board.tasks.push({ id: "d", title: "D", stage: "todo", sprintId: "s1" }, { id: "e", title: "E", stage: "todo", sprintId: "s1" }, { id: "f", title: "F", stage: "todo", sprintId: "s1" }, { id: "g", title: "G", stage: "todo", sprintId: "s1" });
  assert.equal(draftGoal(data, "2026-12-14", "2026-12-10"), "4", "75 % de 5 = 3,75 → 4");
  board.tasks.splice(3);
  assert.equal(sprintProblem(data, { ...draft, start: "2026-12-07", end: "2026-12-13" }), "Esa semana ya tiene el sprint «Semana 50 · 2026».");
  assert.equal(sprintProblem(data, draft), "");
  const { sprint } = createSprint(data, draft, "2026-12-10");
  assert.equal(board.tasks[0].sprintId, "s1", "no pasa antes de que empiece el nuevo sprint");
  assert.equal(activeSprint(data)?.id, "s1");
  shareSprints(data, "2026-12-15");
  assert.equal(data.activeSprintId, sprint.id);
  assert.equal(board.tasks[0].sprintId, sprint.id);
  assert.equal(board.tasks[1].sprintId, "s1");
  shareSprints(data, "2026-12-23");
  assert.equal(data.activeSprintId, "");
  assert.equal(board.tasks[0].sprintId, "", "sin sprint vigente queda «Sin sprint»");
  assert.equal(unfinishedInSprint(board, "s1").length, 0);
});

test("sprints comunes a todos los tableros: unifica los de igual nombre", () => {
  const stages = [{ id: "todo", name: "Por hacer" }, { id: "done", name: "Hecho", complete: true }];
  const data = { activeId: "b1", boards: [
    { id: "b1", name: "Uno", stages, sprints: [{ id: "x1", name: "Semana 1", start: "2026-12-01", end: "2026-12-07" }], activeSprintId: "x1",
      tasks: [{ id: "t1", title: "T1", stage: "todo", sprintId: "x1" }], sprintWork: { t1: [{ at: "2026-12-01T00:00:00Z", sprint: "x1" }] } },
    { id: "b2", name: "Dos", stages, sprints: [{ id: "y1", name: "semana 1", start: "2026-12-03", end: "2026-12-09" }, { id: "y2", name: "Sprint B", start: "2026-12-10", end: "2026-12-20" }], activeSprintId: "y2",
      tasks: [{ id: "t2", title: "T2", stage: "todo", sprintId: "y1" }, { id: "t3", title: "T3", stage: "todo", sprintId: "y2" }] }
  ] };
  assert.equal(shareSprints(data, "2026-12-10"), true);
  assert.deepEqual(data.sprints.map((sprint) => [sprint.id, sprint.name, sprint.start, sprint.end]),
    [["x1", "Semana 49 · 2026", "2026-11-30", "2026-12-06"], ["y2", "Semana 50 · 2026", "2026-12-07", "2026-12-13"]]);
  assert.equal(data.activeSprintId, "y2");
  assert.equal(data.boards[0].tasks[0].sprintId, "y2", "la tarea pendiente del sprint cerrado pasa al vigente");
  assert.equal(data.boards[1].tasks[1].sprintId, "y2");
  assert.deepEqual(data.boards[1].sprints.map((sprint) => sprint.id), ["x1", "y2"]);
  assert.equal(data.boards[1].activeSprintId, "y2");
  const board = newBoard("Nuevo", "2026-12-10");
  data.boards.push(board);
  shareSprints(data, "2026-12-10");
  assert.deepEqual(board.sprints.map((sprint) => sprint.id), ["x1", "y2"]);
  assert.equal(shareSprints(data, "2026-12-10"), false);
});

test("alertas de vencimiento: vencidas, hoy, 1 a 3 días y 4 a 7 días, sin terminadas", async () => {
  const { dueAlerts, dueAlertLevel } = await import("../src/model.js");
  assert.equal(dueAlertLevel(0), "today");
  assert.equal(dueAlertLevel(1), "tomorrow");
  assert.equal(dueAlertLevel(2), "three");
  assert.equal(dueAlertLevel(3), "three");
  assert.equal(dueAlertLevel(4), "seven");
  assert.equal(dueAlertLevel(8), "");
  assert.equal(dueAlertLevel(-1), "late");
  assert.equal(dueAlertLevel(-30), "late");
  const board = { name: "A", stages: [{ id: "todo", name: "Por hacer" }, { id: "done", name: "Hecho", complete: true }], tasks: [
    { id: "1", title: "hoy", stage: "todo", due: "2026-12-14" },
    { id: "2", title: "tres", stage: "todo", due: "2026-12-17" },
    { id: "3", title: "siete", stage: "todo", due: "2026-12-21" },
    { id: "4", title: "lejos", stage: "todo", due: "2026-12-22" },
    { id: "5", title: "vencida", stage: "todo", due: "2026-12-13" },
    { id: "6", title: "hecha", stage: "done", due: "2026-12-14" },
    { id: "7", title: "mañana", stage: "todo", due: "2026-12-15" },
  ] };
  const alerts = dueAlerts([board], "2026-12-14");
  assert.deepEqual(alerts.map((item) => [item.task.id, item.level]), [["5", "late"], ["1", "today"], ["7", "tomorrow"], ["2", "three"], ["3", "seven"]]);
});

test("reuniones: limpia datos y lista compromisos por nivel", async () => {
  const { cleanMeeting, meetingCommitments, commitmentProgress } = await import("../src/model.js");
  const meeting = cleanMeeting({ date: "2026-12-10", topic: " Obra ", participants: "Ana, Luis, Ana", commitments: [
    { text: "Enviar acta", due: "2026-12-12", owner: " Ana ", done: false },
    { text: "Revisar planos", due: "2026-12-16", done: false },
    { text: "Cotizar", due: "", done: false },
    { text: "Llamar", due: "2026-12-01", done: true },
    { text: "  " },
  ] });
  assert.deepEqual(meeting.participants, ["Ana", "Luis"]);
  assert.equal(meeting.topic, "Obra");
  assert.equal(meeting.commitments[0].owner, "Ana");
  assert.equal(meeting.commitments.length, 4);
  assert.deepEqual(commitmentProgress({ meeting }), { done: 1, total: 4 });
  const board = { name: "A", tasks: [{ id: "t", title: "T", meeting }, { id: "u", title: "U" }] };
  const levels = meetingCommitments([board], "2026-12-14").map((item) => [item.commitment.text, item.level]);
  assert.deepEqual(levels, [["Enviar acta", "late"], ["Revisar planos", "three"], ["Cotizar", "later"], ["Llamar", "done"]]);
  assert.equal(cleanMeeting(null), null);
});

test("descriptionText convierte la descripción con formato en texto plano", () => {
  assert.equal(descriptionText("Línea 1\nLínea 2 "), "Línea 1\nLínea 2");
  assert.equal(descriptionText("<h3>Alcance</h3><p><strong>Planos</strong> &amp; cortes</p><ul><li>Uno</li><li>Dos</li></ul><ol><li>A</li><li>B</li></ol>"),
    "Alcance\nPlanos & cortes\n\n• Uno\n• Dos\n\n1. A\n2. B");
  assert.equal(descriptionText("<p><br></p>"), "");
  assert.equal(isRichText("a < b"), false);
});

test("combineBoards une tableros, agrupa estados por nombre y conserva el tablero de cada tarea", async () => {
  const { combineBoards, dashboardSummary, roadmapData } = await import("../src/model.js");
  const sprint = { id: "s1", name: "Semana 1 · 2026", start: "2026-12-14", end: "2026-12-20" };
  const a = { id: "a", name: "A", sprints: [sprint], activeSprintId: "s1", start: "2026-12-01", end: "2027-01-31",
    tasks: [{ id: "t1", title: "Uno", stage: "todo", sprintId: "s1", history: [{ at: "2026-12-14T10:00:00Z", stage: "todo" }] }] };
  const b = { id: "b", name: "B", sprints: [sprint], activeSprintId: "s1", start: "2026-11-01", end: "2027-03-01",
    stages: [{ id: "x", name: "Por hacer" }, { id: "y", name: "Revisión" }, { id: "z", name: "Hechas", complete: true }],
    sprintWork: { t2: [{ at: "2026-12-14T10:00:00Z", sprint: "s1", stage: "z", name: "Hechas", points: 3, done: true }] },
    tasks: [{ id: "t2", title: "Dos", stage: "z", sprintId: "s1", points: 3, history: [{ at: "2026-12-14T10:00:00Z", stage: "z" }] }] };
  assert.equal(combineBoards([a]), a);
  const view = combineBoards([a, b], "Todos");
  assert.equal(view.combined, true);
  assert.deepEqual(view.stages.map((stage) => stage.name), ["Por hacer", "En curso", "Revisión", "Hechas"]);
  assert.equal(view.tasks.length, 2);
  const done = view.stages.find((stage) => stage.complete).id;
  assert.equal(view.tasks.find((task) => task.id === "t2").stage, done);
  assert.equal(view.tasks.find((task) => task.id === "t2").boardName, "B");
  assert.equal(view.sprintWork.t2[0].stage, done);
  assert.equal(view.start, "2026-11-01");
  assert.equal(view.end, "2027-03-01");
  const summary = dashboardSummary(view, sprint, "2026-12-17");
  assert.equal(summary.total, 2);
  assert.equal(summary.done, 1);
  assert.equal(roadmapData(view, "2026-12-17").sprints[0].tasks, 2);
  // Los datos originales no cambian.
  assert.equal(b.tasks[0].stage, "z");
});
