// Vistas del dashboard: burndown, burnup, CFD, roadmap y Gantt.
import { get, element, button } from "./dom.js";
import {
  boardStages, daysBetween, isWorkingDay, dependencyLinks, durationNumber, initials, localDate, nestedOrder, normalize, taskOwners, epicName, parentTask, shiftDate, sprintInsights, cfdInsights, roadmapData, kindLabels, statusLabels, taskProgress, taskStatus
} from "./model.js";


export function renderSprintChart(board, sprint, view, calendar) {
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

export function kpiTile(label, value, help, tone = "") {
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

export function reportStatus(tone, icon, label, text) {
  const status = element("p", "sprint-status " + tone);
  status.setAttribute("role", "status");
  status.append(element("strong", "", `${icon} ${label}.`), " " + text);
  return status;
}

export function reportHelp(title, lines, warning = "") {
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

export function renderRoadmap(board) {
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
