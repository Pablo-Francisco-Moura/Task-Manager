// Formatação leve da descrição das tarefas, no estilo Markdown. O texto continua salvo como texto puro
// (mesmo campo, mesmo limite); aqui só se interpreta para exibir e se aplicam os botões da barra.

export type TypeRichInline =
  | { type: "text"; text: string }
  | { type: "bold"; children: TypeRichInline[] }
  | { type: "italic"; children: TypeRichInline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; text: string };

export type TypeRichBlock =
  | { type: "heading"; level: 1 | 2 | 3; line: number; inlines: TypeRichInline[] }
  | { type: "paragraph"; line: number; inlines: TypeRichInline[] }
  | { type: "bullet"; line: number; inlines: TypeRichInline[] }
  | { type: "ordered"; line: number; number: number; inlines: TypeRichInline[] }
  | { type: "check"; line: number; checked: boolean; inlines: TypeRichInline[] }
  | { type: "blank"; line: number };

export type TypeRichFormat =
  | "bold"
  | "italic"
  | "code"
  | "heading"
  | "bullet"
  | "ordered"
  | "check";

const HEADING = /^(#{1,3})\s+(.*)$/;
const CHECK = /^(\s*)(?:[-*]\s+)?\[( |x|X)\]\s?(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,4})[.)]\s+(.*)$/;
const INLINE =
  /(`[^`\n]+`)|(\*\*(?=\S)[^\n]*?\S\*\*)|(\*(?=[^\s*])[^*\n]*?[^\s*]\*|\*[^\s*]\*)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

export function parseInline(text: string): TypeRichInline[] {
  const result: TypeRichInline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) result.push({ type: "text", text: text.slice(last, index) });
    const [whole, code, bold, italic, url] = match;
    if (code) result.push({ type: "code", text: code.slice(1, -1) });
    else if (bold) result.push({ type: "bold", children: parseInline(bold.slice(2, -2)) });
    else if (italic) result.push({ type: "italic", children: parseInline(italic.slice(1, -1)) });
    else if (url) result.push({ type: "link", href: url, text: url });
    last = index + whole.length;
  }
  if (last < text.length) result.push({ type: "text", text: text.slice(last) });

  return result;
}

export function parseRichText(text: string): TypeRichBlock[] {
  return text.split("\n").map((raw, line): TypeRichBlock => {
    if (raw.trim() === "") return { type: "blank", line };
    const heading = raw.match(HEADING);
    if (heading) {
      return {
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        line,
        inlines: parseInline(heading[2]),
      };
    }
    const check = raw.match(CHECK);
    if (check) {
      return {
        type: "check",
        line,
        checked: check[2] !== " ",
        inlines: parseInline(check[3]),
      };
    }
    const bullet = raw.match(BULLET);
    if (bullet) return { type: "bullet", line, inlines: parseInline(bullet[1]) };
    const ordered = raw.match(ORDERED);
    if (ordered) {
      return {
        type: "ordered",
        line,
        number: Number(ordered[1]),
        inlines: parseInline(ordered[2]),
      };
    }

    return { type: "paragraph", line, inlines: parseInline(raw) };
  });
}

export function toggleCheckLine(text: string, line: number): string {
  const lines = text.split("\n");
  const current = lines[line];
  if (current === undefined) return text;
  const check = current.match(CHECK);
  if (!check) return text;
  lines[line] = current.replace(/\[( |x|X)\]/, check[2] === " " ? "[x]" : "[ ]");

  return lines.join("\n");
}

export function checklistProgress(text: string | null | undefined) {
  let done = 0;
  let total = 0;
  for (const block of parseRichText(text ?? "")) {
    if (block.type !== "check") continue;
    total += 1;
    if (block.checked) done += 1;
  }

  return { done, total };
}

function inlineToPlain(inlines: TypeRichInline[]): string {
  return inlines
    .map((inline) => {
      if (inline.type === "bold" || inline.type === "italic") return inlineToPlain(inline.children);

      return inline.text;
    })
    .join("");
}

// Texto sem as marcas, para o resumo do card.
export function richTextToPlain(text: string | null | undefined): string {
  return parseRichText(text ?? "")
    .map((block) => {
      switch (block.type) {
        case "blank":
          return "";
        case "check":
          return `${block.checked ? "☑" : "☐"} ${inlineToPlain(block.inlines)}`;
        case "bullet":
          return `• ${inlineToPlain(block.inlines)}`;
        case "ordered":
          return `${block.number}. ${inlineToPlain(block.inlines)}`;
        default:
          return inlineToPlain(block.inlines);
      }
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface IRichTextEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

const WRAP: Record<"bold" | "italic" | "code", string> = {
  bold: "**",
  italic: "*",
  code: "`",
};

function stripLinePrefix(line: string): string {
  return line
    .replace(HEADING, "$2")
    .replace(/^(\s*)(?:[-*]\s+)?\[( |x|X)\]\s?/, "$1")
    .replace(/^(\s*)[-*•]\s+/, "$1")
    .replace(/^(\s*)\d{1,4}[.)]\s+/, "$1");
}

function hasPrefix(line: string, format: TypeRichFormat): boolean {
  if (format === "heading") return HEADING.test(line);
  if (format === "check") return CHECK.test(line);
  if (format === "bullet") return !CHECK.test(line) && BULLET.test(line);

  return ORDERED.test(line);
}

// Aplica um botão da barra ao texto e devolve o novo texto e a seleção.
export function applyRichTextFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  format: TypeRichFormat,
  placeholder = "texto",
): IRichTextEdit {
  const start = Math.max(0, Math.min(selectionStart, selectionEnd, value.length));
  const end = Math.min(value.length, Math.max(selectionStart, selectionEnd));

  if (format === "bold" || format === "italic" || format === "code") {
    const mark = WRAP[format];
    const selected = value.slice(start, end);
    const before = value.slice(Math.max(0, start - mark.length), start);
    const after = value.slice(end, end + mark.length);
    if (selected && before === mark && after === mark) {
      return {
        value: value.slice(0, start - mark.length) + selected + value.slice(end + mark.length),
        selectionStart: start - mark.length,
        selectionEnd: end - mark.length,
      };
    }
    const inner = selected || placeholder;

    return {
      value: value.slice(0, start) + mark + inner + mark + value.slice(end),
      selectionStart: start + mark.length,
      selectionEnd: start + mark.length + inner.length,
    };
  }

  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const filled = lines.filter((line) => line.trim() !== "");
  const removing = filled.length > 0 && filled.every((line) => hasPrefix(line, format));
  let counter = 0;
  const changed = lines.map((line) => {
    if (removing) return stripLinePrefix(line);
    if (line.trim() === "" && lines.length > 1) return line;
    const base = stripLinePrefix(line);
    counter += 1;
    if (format === "heading") return `## ${base}`;
    if (format === "check") return `[ ] ${base}`;
    if (format === "bullet") return `- ${base}`;

    return `${counter}. ${base}`;
  });
  const block = changed.join("\n");

  return {
    value: value.slice(0, lineStart) + block + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + block.length,
  };
}
