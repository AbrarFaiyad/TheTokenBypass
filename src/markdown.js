// Reconstruct Markdown from rendered DOM; only copy-code contains original source.
// Keep every helper inside this function for Playwright's browser-side evaluate().
export function domToMarkdown(root) {
  const skip = '[data-markdown-copy="exclude"], button, svg, [hidden]';
  const children = (node) => Array.from(node.childNodes);
  const visible = (node) => node.nodeType === 1 && !node.matches(skip);
  const tag = (node) => node.tagName.toLowerCase();
  const descendants = (node) => children(node).filter((n) => n.nodeType === 1)
    .flatMap((n) => [n, ...descendants(n)]);
  const inline = (text) => [{ kind: "inline", text }];
  const block = (text, kind = "block") => [{ kind, text }];
  const parts = (node) => children(node).flatMap(render);

  function flow(items, inList = false) {
    const blocks = [];
    let pending = "";
    function flush() {
      if (pending.trim()) blocks.push({ kind: "block", text: pending.trim() });
      pending = "";
    }
    for (const item of items) {
      if (item.kind === "inline") pending += item.text;
      else {
        flush();
        if (item.text) blocks.push(item);
      }
    }
    flush();
    return blocks.map((item, i) => (i ? (inList && item.kind === "list" ? "\n" : "\n\n") : "") + item.text).join("");
  }

  function ticks(text, minimum) {
    let length = minimum;
    for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
    return "`".repeat(length);
  }

  function fenced(raw, language = "") {
    const fence = ticks(raw, 3);
    // Never trim, indent-normalize or collapse blank lines in the copy value.
    return fence + language + "\n" + raw + "\n" + fence;
  }

  function list(node) {
    const ordered = tag(node) === "ol" ||
      (node.getAttribute("data-d-marker") !== null && node.getAttribute("data-d-marker") !== "bullet");
    let number = Number(node.getAttribute("start") || 1);
    return children(node).filter((n) => visible(n) && tag(n) === "li").map((li) => {
      if (ordered && li.getAttribute("value") !== null) number = Number(li.getAttribute("value"));
      const marker = ordered ? `${number++}. ` : "- ";
      const lines = flow(parts(li), true).split("\n");
      return marker + lines.map((line, i) => i && line ? " ".repeat(marker.length) + line : line).join("\n");
    }).join("\n");
  }

  function table(node) {
    const rows = [];
    function collect(parent) {
      for (const child of children(parent).filter(visible)) {
        if (tag(child) === "tr") {
          rows.push(children(child).filter((n) => visible(n) && /^(th|td)$/.test(tag(n)))
            .map((cell) => flow(parts(cell)).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>")));
        } else if (/^(thead|tbody|tfoot)$/.test(tag(child))) collect(child);
      }
    }
    collect(node);
    if (!rows.length) return "";
    const width = Math.max(...rows.map((row) => row.length));
    if (!width) return "";
    const pipe = (row) => "| " + Array.from({ length: width }, (_, i) => row[i] ?? "").join(" | ") + " |";
    return [pipe(rows[0]), pipe(Array(width).fill("---")), ...rows.slice(1).map(pipe)].join("\n");
  }

  function render(node) {
    if (node.nodeType === 3) return inline(node.textContent);
    if (!visible(node)) return [];
    const name = tag(node);
    if (node.getAttribute("data-client-defined-widget") === "code_block") {
      const all = [node, ...descendants(node)];
      const copy = all.find((n) => n.getAttribute("data-chatgpt-copy-code") !== null);
      if (!copy) return []; // A streamed widget may not have its copy payload yet.
      const label = all.find((n) => n.matches(".truncate") && n.closest('[data-markdown-copy="exclude"]'));
      const codeEl = all.find((n) => n.getAttribute("data-language"));
      const language = codeEl ? codeEl.getAttribute("data-language").trim().toLowerCase()
        : label ? label.textContent.trim().toLowerCase() : "";
      return block(fenced(copy.getAttribute("data-chatgpt-copy-code"), language));
    }
    if (name === "br" || (name === "span" && node.getAttribute("data-d-whitespace") === "preserve" && node.textContent === "\n")) {
      return inline("  \n");
    }
    if (name === "ul" || name === "ol") return block(list(node), "list");
    if (name === "table") return block(table(node));
    if (name === "hr") return block("---");
    const content = parts(node);
    if (name === "p") return block(flow(content));
    if (/^h[1-6]$/.test(name)) return block("#".repeat(Number(name[1])) + " " + flow(content));
    if (name === "blockquote") return block(flow(content).split("\n").map((line) => line ? "> " + line : ">").join("\n"));
    if (name === "code" || name === "strong" || name === "em" || name === "a") {
      const text = content.map((p) => p.text).join("");
      if (!text) return [];
      if (name === "code") {
        const fence = ticks(text, 1);
        const pad = /^`|`$|^ .* $/s.test(text) && /[^ ]/.test(text) ? " " : "";
        return inline(fence + pad + text + pad + fence);
      }
      if (name === "strong") return inline("**" + text + "**");
      if (name === "em") return inline("*" + text + "*");
      const href = node.getAttribute("href");
      return inline(href ? `[${text}](${href.replace(/([()])/g, "\\$1")})` : text);
    }
    return content;
  }

  return flow(render(root));
}
