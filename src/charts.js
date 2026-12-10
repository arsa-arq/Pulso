// Vistas del dashboard: burndown, burnup, CFD, roadmap y Gantt.
import { get, element, button } from "./dom.js";
import {
  boardStages, daysBetween, isWorkingDay, dependencyLinks, durationNumber, initials, localDate, nestedOrder, normalize, taskOwners, epicName, parentTask, shiftDate, sprintTimeline, sprintInsights, statusLabels, taskProgress, taskStatus
} from "./model.js";

const chartColors = ["#6346ca", "#087c71", "#b05b14", "#216bbb", "#bd4576", "#617d22", "#7052a0"];

export function renderSprintChart(board, sprint, view, calendar) {
  const panel = get("report-content");
  if (!sprint) {
    panel.append(element("p", "chart-note", "Crea o selecciona un sprint para ver el gráfico."));
    return;
  }
  if (view === "burndown" || view === "burnup") {
    renderSprintReport(panel, board, sprint, view, calendar);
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
const weekStartOf = () => Number(ganttCalendar?.weekStart ?? 1);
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
      const monday = shiftDate(origin, offset - (date.getDay() - weekStartOf() + 7) % 7);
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

export function renderGantt(board, { openTask, reschedule, calendar }) {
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
  groupPicker.append(...Array.from(ganttGroups, ([value, label]) => new Option(label, value, false, value === ganttView.group)));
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
  if (ganttView.zoom === "day" || ganttView.zoom === "week") first = shiftDate(first, -((firstDate.getDay() - weekStartOf() + 7) % 7));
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

  const groupKey = (item) => ganttView.group === "owner" ? (taskOwners(item.task).join(", ") || "Sin responsable")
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
  title.append(element("small", "", `${stage?.name ?? "Sin estado"} · ${statusLabels[status]}`));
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
