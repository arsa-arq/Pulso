// Editor de texto con formato para la descripción de las tareas (negrita, listas, títulos, enlaces…).
import { isRichText } from "./model.js";

// Etiquetas permitidas y su equivalente limpio. Las demás se quitan y se conserva su texto.
const richTags = {
  B: "strong", STRONG: "strong", I: "em", EM: "em", U: "u", S: "s", STRIKE: "s", DEL: "s",
  P: "p", DIV: "p", BR: "br", UL: "ul", OL: "ol", LI: "li", H1: "h3", H2: "h3", H3: "h3", H4: "h4", H5: "h4", H6: "h4",
  BLOCKQUOTE: "blockquote", PRE: "pre", CODE: "code", A: "a"
};
const droppedTags = new Set(["SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "NOSCRIPT", "SVG", "MATH", "META", "LINK", "TITLE", "HEAD", "IMG", "VIDEO", "AUDIO", "CANVAS", "INPUT", "BUTTON", "SELECT", "TEXTAREA"]);

export function sanitizeRichText(html) {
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
export function descriptionHtml(value) {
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
export function setupRichEditor({ editor, toolbar, field }) {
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
