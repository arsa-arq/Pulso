// Informes: Gerencial (cumplimiento de las tareas), Estratégico (sprints, épicas y entregas) y Operativo (equipo y tareas).
import { element } from "./dom.js";
import { durationNumber } from "./model.js";
import { kpiTile, reportStatus, reportHelp } from "./charts.js";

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
  return Math.max(560, Math.min(1100, (body?.clientWidth || 680) - 26));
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

export function cell(tag, text, className = "") {
  return element(tag, className, text);
}
export function reportTable(headers, rows, caption) {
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
export function renderManagementReport(body, report, projects, totals, today) {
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
export function renderStrategicReport(body, data) {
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
export function renderOperationalReport(body, data, today) {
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
