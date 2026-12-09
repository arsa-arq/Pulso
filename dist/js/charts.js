// Vistas del dashboard: burndown, burnup, CFD, roadmap y Gantt.
import { get, element, button } from "./dom.js";
import { boardStages, durationNumber, ganttPeriods, localDate, normalize, sprintTimeline } from "./model.js";

const chartColors = ["#6346ca", "#087c71", "#b05b14", "#216bbb", "#bd4576", "#617d22", "#7052a0"];

export function renderSprintChart(board, sprint, view) {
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

export function renderRoadmap(board) {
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

export function renderGantt(board, openTask) {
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
