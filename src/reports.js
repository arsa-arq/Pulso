// Informes: Gerencial (proyectos), Estratégico (sprints, épicas y entregas) y Operativo (equipo y tareas).
import { element } from "./dom.js";
import { durationNumber, healthLabels } from "./model.js";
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
// Avance real (barra) frente al avance esperado hoy según la vida del proyecto (marca vertical).
function bulletChart(projects) {
  const width = rpWidth();
  const left = 190;
  const right = 150;
  const rowHeight = 34;
  const top = 22;
  const height = top + projects.length * rowHeight + 6;
  const plot = width - left - right;
  const canvas = rpCanvas(width, height, "Avance real frente al esperado por proyecto");
  for (const tick of [0, 25, 50, 75, 100]) {
    const x = left + plot * tick / 100;
    canvas.append(rpSvg("line", { x1: x, x2: x, y1: top - 4, y2: height - 4, stroke: rpInk.grid, "stroke-width": 1 }),
      rpSvg("text", { x, y: 12, "text-anchor": "middle", class: "rp-axis" }, tick + " %"));
  }
  projects.forEach((project, index) => {
    const y = top + index * rowHeight;
    const expected = project.life && project.life.state !== "before" && project.life.percent ? project.life.percent : null;
    canvas.append(rpTip(rpSvg("text", { x: left - 8, y: y + 17, "text-anchor": "end", class: "rp-label" }, rpCut(project.name, 22)), project.name));
    canvas.append(rpSvg("rect", { x: left, y: y + 7, width: plot, height: 14, rx: 4, fill: rpInk.track }));
    const tip = `${project.name}: avance ${project.percent} %` + (expected === null ? " (sin fechas de inicio y fin)" : ` · esperado hoy ${expected} %`);
    if (project.percent > 0) canvas.append(rpBar(left, y + 7, plot * project.percent / 100, 14, rpInk.real, tip));
    if (expected !== null) {
      const x = left + plot * expected / 100;
      canvas.append(rpTip(rpSvg("line", { x1: x, x2: x, y1: y + 2, y2: y + 26, stroke: rpInk.strong, "stroke-width": 2.5, "stroke-linecap": "round" }), tip));
    }
    const [, icon] = levelInfo[project.scheduleLevel] ?? levelInfo.none;
    const text = expected === null ? `${project.percent} %` : `${icon} ${project.percent} % de ${expected} %`;
    canvas.append(rpSvg("text", { x: left + plot + 10, y: y + 18, class: "rp-value" }, text));
  });
  return rpFigure("Avance real frente al esperado hoy", canvas,
    [[rpInk.real, "Avance real (actividades terminadas)"], [rpInk.strong, "Avance esperado según la vida del proyecto", "line"]],
    "✓ en cronograma (índice ≥ 0,95) · ▲ leve atraso (0,80–0,94) · ✕ atrasado (< 0,80).");
}

// Barra 100 % con la composición de las actividades del portafolio.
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
  canvas.append(rpSvg("text", { x: 0, y: 44, class: "rp-axis" }, `${total} actividades`));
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
  const step = rpStep(max);
  const top = Math.ceil(max / step) * step;
  const scaleY = (value) => margin.top + plotHeight - plotHeight * value / top;
  const canvas = rpCanvas(width, height, "Puntos comprometidos y terminados por sprint");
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
    const tip = `${label}: comprometido ${durationNumber.format(sprint.committed)} pts, terminado ${durationNumber.format(sprint.done)} pts (${sprint.percent} %)${sprint.closed ? "" : " · en curso"}`;
    canvas.append(rpBar(center - bar - 1, scaleY(sprint.committed), bar, scaleY(0) - scaleY(sprint.committed), rpInk.real, tip),
      rpBar(center + 1, scaleY(sprint.done), bar, scaleY(0) - scaleY(sprint.done), rpInk.done, tip),
      rpSvg("text", { x: center, y: scaleY(Math.max(sprint.committed, sprint.done)) - 6, "text-anchor": "middle", class: "rp-value" }, sprint.percent + " %"),
      rpTip(rpSvg("text", { x: center, y: height - 24, "text-anchor": "middle", class: "rp-label" }, rpCut(sprint.name, 14)), label),
      rpSvg("text", { x: center, y: height - 10, "text-anchor": "middle", class: "rp-axis" }, sprint.closed ? rpDate(sprint.end) : "en curso"));
  });
  canvas.append(rpSvg("line", { x1: margin.left, x2: width - margin.right, y1: scaleY(0), y2: scaleY(0), stroke: rpInk.text }));
  return rpFigure("Compromiso frente a resultado por sprint (puntos)", canvas,
    [[rpInk.real, "Comprometido"], [rpInk.done, "Terminado"]], "El porcentaje sobre cada par es el cumplimiento del sprint.");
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
  return rpFigure("Rendimiento: tareas terminadas por semana (últimas 8)", canvas,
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
  // Índice del portafolio: avance real ÷ avance esperado, ponderado por el número de actividades de cada proyecto.
  const dated = projects.filter((project) => project.scheduleIndex !== null && project.total);
  const weight = dated.reduce((sum, project) => sum + project.total, 0);
  const expected = weight ? dated.reduce((sum, project) => sum + project.life.percent * project.total, 0) / weight : 0;
  const real = weight ? dated.reduce((sum, project) => sum + project.done, 0) / weight * 100 : 0;
  const index = expected ? Math.round(real / expected * 100) / 100 : null;
  const compliance = totals.measured ? Math.round(totals.onTime / totals.measured * 100) : null;
  const late = projects.filter((project) => project.scheduleLevel === "bad");
  const tone = !totals.total ? "info" : late.length || totals.blocks ? "bad" : totals.atRisk || totals.overdue ? "warn" : "ok";
  const sentence = !totals.total ? ["info", "○", "Sin actividades", "Crea actividades en los tableros para ver el informe."]
    : tone === "ok" ? ["ok", "✓", "Portafolio en cronograma", `Avance global de ${totals.percent} %, sin vencidas ni bloqueos.`]
      : [tone, tone === "bad" ? "✕" : "▲", tone === "bad" ? "Requiere decisión" : "Atención",
        [late.length ? `${late.length} ${late.length === 1 ? "proyecto atrasado" : "proyectos atrasados"} frente a su cronograma (${late.map((project) => project.name).join(", ")})` : "",
          totals.overdue ? `${totals.overdue} ${totals.overdue === 1 ? "actividad vencida" : "actividades vencidas"}` : "",
          totals.blocks ? `${totals.blocks} ${totals.blocks === 1 ? "bloqueo" : "bloqueos"} por resolver` : ""].filter(Boolean).join("; ") + "."];
  body.append(reportStatus(...sentence));
  body.append(rpKpis([
    ["Avance global", totals.percent + " %", `${totals.done} de ${totals.total} actividades terminadas`, ""],
    ["Índice de cronograma", index === null ? "—" : String(index).replace(".", ","), "portafolio: avance real ÷ esperado (1 = al día)", toneFor(index, 0.95, 0.8)],
    ["Cumplimiento de plazos", rpPercent(compliance), totals.measured ? `${totals.onTime} de ${totals.measured} cerradas a tiempo` : "aún sin cierres con fecha", toneFor(compliance, 90, 75)],
    ["Vencidas", String(totals.overdue), "abiertas con fecha pasada", totals.overdue ? "warn" : "ok"],
    ["Bloqueos", String(totals.blocks), "actividades detenidas", totals.blocks ? "warn" : "ok"],
    ["Proyectos en riesgo", `${totals.atRisk} de ${totals.projects}`, "atrasados, con vencidas o bloqueos", totals.atRisk ? "warn" : "ok"]
  ]));
  const charts = element("div", "rp-grid");
  if (projects.length) charts.append(bulletChart(projects));
  if (totals.total) charts.append(compositionBar([
    { label: "Terminadas", value: totals.done, color: rpInk.done },
    { label: "En curso", value: totals.progress, color: rpInk.real },
    { label: "Sin iniciar", value: totals.pending, color: rpInk.pending }
  ], "Composición de las actividades", "Actividades terminadas, en curso y sin iniciar"));
  body.append(rpSection("Cumplimiento por proyecto", charts));
  body.append(reportHelp("¿Cómo leer el informe gerencial?", [
    "Responde: ¿los proyectos van al ritmo que exige su calendario y qué decisión se necesita?",
    "La barra es el avance real; la marca vertical, el avance que debería llevar hoy según los días transcurridos entre el inicio y el fin del tablero.",
    "Índice de cronograma = avance real ÷ avance esperado. 1 o más: al día; entre 0,80 y 0,94: leve atraso; menos de 0,80: atrasado.",
    "Cumplimiento de plazos = actividades terminadas a tiempo ÷ actividades terminadas que tenían fecha de vencimiento."
  ], "Un proyecto sin fechas de inicio y fin no tiene avance esperado: defínelas en Configurar tablero."));

  const rows = projects.map((project) => {
    const row = element("tr");
    const name = element("th", "", project.name);
    name.scope = "row";
    if (project.sprint) name.append(element("small", "report-sub", "Sprint activo: " + project.sprint));
    if (project.life) name.append(element("small", "report-sub", `Vida: ${rpDate(project.life.start)} – ${rpDate(project.life.end)}`));
    const health = element("td");
    health.append(element("span", "report-health health-" + project.health, healthLabels[project.health]));
    const progress = element("td");
    progress.append(rpMeter(project.percent));
    const schedule = element("td");
    schedule.append(rpLevel(project.scheduleLevel));
    if (project.scheduleIndex !== null) schedule.append(element("small", "report-sub", "Índice " + String(project.scheduleIndex).replace(".", ",")));
    row.append(name, health, progress, schedule, cell("td", rpPercent(project.compliance.percent), "num"),
      cell("td", project.total, "num"), cell("td", project.pending, "num"), cell("td", project.progress, "num"), cell("td", project.done, "num"),
      cell("td", project.overdue, "num" + (project.overdue ? " warn" : "")), cell("td", project.blocks.length, "num" + (project.blocks.length ? " warn" : "")));
    return row;
  });
  const status = rpSection("Estatus de las actividades",
    reportTable([["Proyecto"], ["Estado general"], ["Avance"], ["Cronograma"], ["Plazos", "num"], ["Total", "num"], ["Sin iniciar", "num"], ["En curso", "num"], ["Terminadas", "num"], ["Vencidas", "num"], ["Bloqueos", "num"]],
      rows, "Actividades principales por proyecto. Plazos: % de actividades terminadas a tiempo."));
  const detail = element("div", "report-stages");
  for (const project of projects) {
    if (!project.total) continue;
    const line = element("p");
    line.append(element("strong", "", project.name + ": "), project.stages.map((stage) => `${stage.name} ${stage.count}`).join(" · "));
    detail.append(line);
  }
  if (detail.childElementCount) status.append(element("h4", "", "Por estado del tablero"), detail);
  body.append(status);

  const blocks = projects.flatMap((project) => project.blocks.map((block) => ({ ...block, project: project.name })));
  body.append(rpSection("Bloqueos", blocks.length ? reportTable([["Proyecto"], ["Actividad"], ["Motivo del bloqueo"], ["Responsable"], ["Estado"], ["Vencimiento"]],
    blocks.map((block) => {
      const row = element("tr");
      const title = element("td", "", block.title);
      if (block.parent) title.append(element("small", "report-sub", "Subtarea de " + block.parent));
      row.append(cell("td", block.project), title, cell("td", block.reason), cell("td", block.owner || "Sin responsable"), cell("td", block.stage),
        cell("td", rpDate(block.due), block.due && block.due < today ? "warn" : ""));
      return row;
    }), "Actividades abiertas con un motivo de bloqueo registrado.") : element("p", "report-empty", "No hay actividades bloqueadas.")));
}

// ---- Informe estratégico ----
export function renderStrategicReport(body, data) {
  const trend = data.before ? Math.round((data.recent - data.before) / data.before * 100) : null;
  const trendText = trend === null ? (data.recent ? "sin datos previos" : "sin cierres") : `${trend >= 0 ? "↑" : "↓"} ${Math.abs(trend)} % frente a las 4 anteriores`;
  const reliability = data.reliability;
  const tone = reliability === null ? "info" : toneFor(reliability, 85, 70);
  const late = data.items.filter((item) => item.late);
  const sentence = reliability === null
    ? ["info", "○", "Sin sprints cerrados", "Cuando cierre el primer sprint con puntos estimados se medirá la confiabilidad del equipo."]
    : [tone, tone === "ok" ? "✓" : tone === "warn" ? "▲" : "✕", tone === "ok" ? "Compromisos confiables" : tone === "warn" ? "Confiabilidad media" : "Compromisos incumplidos",
      `En promedio se terminó el ${reliability} % de lo comprometido por sprint` + (late.length ? `; ${late.length} ${late.length === 1 ? "épica o entrega vencida" : "épicas o entregas vencidas"}.` : ".")];
  body.append(reportStatus(...sentence));
  body.append(rpKpis([
    ["Confiabilidad de sprints", rpPercent(reliability), "terminado ÷ comprometido (sprints cerrados)", toneFor(reliability, 85, 70)],
    ["Velocidad promedio", data.velocity === null ? "—" : durationNumber.format(data.velocity) + " pts", "puntos terminados por sprint", ""],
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
    "Confiabilidad = puntos terminados ÷ puntos comprometidos, promediada en los sprints cerrados. 85 % o más es una planificación confiable.",
    "Velocidad = puntos terminados por sprint; úsala para planear cuánto comprometer en el siguiente.",
    "Rendimiento semanal = tareas cerradas cada semana; la línea punteada es el promedio. Una caída sostenida anticipa retrasos."
  ], "Las tareas sin puntos no cuentan en la confiabilidad ni en la velocidad: estímalas para que el indicador sea fiel."));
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
    body.append(rpSection("Detalle por sprint", reportTable([["Sprint"], ["Proyecto"], ["Periodo"], ["Comprometido", "num"], ["Terminado", "num"], ["Cumplimiento", "num"]],
      data.sprints.map((sprint) => {
        const row = element("tr");
        row.append(cell("td", sprint.name + (sprint.closed ? "" : " (en curso)")), cell("td", sprint.board), cell("td", `${rpDate(sprint.start)} – ${rpDate(sprint.end)}`),
          cell("td", durationNumber.format(sprint.committed) + " pts", "num"), cell("td", durationNumber.format(sprint.done) + " pts", "num"),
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
    ["Tareas abiertas", String(data.open), "sin terminar, incluye subtareas", ""],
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
    title.append(element("small", "report-sub", item.board));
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
