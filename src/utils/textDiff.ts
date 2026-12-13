export type TypeDiffSegment = { text: string; changed: boolean };

export type TypeDiffLine =
  | { kind: "same"; text: string; oldNumber: number; newNumber: number }
  | { kind: "removed"; segments: TypeDiffSegment[]; oldNumber: number }
  | { kind: "added"; segments: TypeDiffSegment[]; newNumber: number };

export type TypeDiffRow = TypeDiffLine | { kind: "skip"; count: number };

export type TypeTextDiff = { rows: TypeDiffRow[]; added: number; removed: number };

// Acima disso a tabela da LCS fica pesada demais para rodar no navegador.
const MAX_CELLS = 4_000_000;

type TypeOp = { kind: "same" | "removed" | "added"; text: string };

function diffSequences(before: string[], after: string[]): TypeOp[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }

  const head = before.slice(0, start).map((text) => ({ kind: "same" as const, text }));
  const tail = before.slice(endBefore).map((text) => ({ kind: "same" as const, text }));
  const a = before.slice(start, endBefore);
  const b = after.slice(start, endAfter);

  if ((a.length + 1) * (b.length + 1) > MAX_CELLS) {
    return [
      ...head,
      ...a.map((text) => ({ kind: "removed" as const, text })),
      ...b.map((text) => ({ kind: "added" as const, text })),
      ...tail,
    ];
  }

  const width = b.length + 1;
  const lcs = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * width + j + 1] + 1
          : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
    }
  }

  const middle: TypeOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      middle.push({ kind: "same", text: a[i] });
      i++;
      j++;
    } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) {
      middle.push({ kind: "removed", text: a[i++] });
    } else {
      middle.push({ kind: "added", text: b[j++] });
    }
  }
  while (i < a.length) middle.push({ kind: "removed", text: a[i++] });
  while (j < b.length) middle.push({ kind: "added", text: b[j++] });

  return [...head, ...middle, ...tail];
}

const tokenize = (line: string) => line.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];

function merge(segments: TypeDiffSegment[]) {
  return segments.reduce<TypeDiffSegment[]>((result, segment) => {
    const last = result[result.length - 1];
    if (last && last.changed === segment.changed) last.text += segment.text;
    else result.push({ ...segment });

    return result;
  }, []);
}

// Palavras trocadas dentro de uma linha alterada, para destacar só o que mudou.
export function diffWords(before: string, after: string) {
  const ops = diffSequences(tokenize(before), tokenize(after));
  const removed = merge(ops.filter(({ kind }) => kind !== "added").map(({ kind, text }) => ({ text, changed: kind === "removed" })));
  const added = merge(ops.filter(({ kind }) => kind !== "removed").map(({ kind, text }) => ({ text, changed: kind === "added" })));
  const changedShare = (segments: TypeDiffSegment[], total: number) =>
    total === 0 ? 1 : segments.filter(({ changed }) => changed).reduce((sum, { text }) => sum + text.length, 0) / total;

  // Linha reescrita quase inteira: destacar palavra por palavra só polui.
  if (changedShare(removed, before.length) > 0.7 && changedShare(added, after.length) > 0.7) {
    return { removed: [{ text: before, changed: false }], added: [{ text: after, changed: false }] };
  }

  return { removed, added };
}

export function diffText(before: string, after: string, context = 2): TypeTextDiff {
  const toLines = (text: string) => (text === "" ? [] : text.split("\n"));
  const ops = diffSequences(toLines(before), toLines(after));
  const lines: TypeDiffLine[] = [];
  let oldNumber = 0;
  let newNumber = 0;
  let added = 0;
  let removed = 0;

  for (let index = 0; index < ops.length; ) {
    if (ops[index].kind === "same") {
      lines.push({ kind: "same", text: ops[index].text, oldNumber: ++oldNumber, newNumber: ++newNumber });
      index++;
      continue;
    }
    const removedTexts: string[] = [];
    const addedTexts: string[] = [];
    while (index < ops.length && ops[index].kind !== "same") {
      (ops[index].kind === "removed" ? removedTexts : addedTexts).push(ops[index].text);
      index++;
    }
    const pairs = Math.min(removedTexts.length, addedTexts.length);
    const removedLines = removedTexts.map((text, k) => ({
      kind: "removed" as const,
      segments: k < pairs ? diffWords(text, addedTexts[k]).removed : [{ text, changed: false }],
      oldNumber: ++oldNumber,
    }));
    const addedLines = addedTexts.map((text, k) => ({
      kind: "added" as const,
      segments: k < pairs ? diffWords(removedTexts[k], text).added : [{ text, changed: false }],
      newNumber: ++newNumber,
    }));
    removed += removedLines.length;
    added += addedLines.length;
    lines.push(...removedLines, ...addedLines);
  }

  const keep = lines.map(() => false);
  lines.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let k = Math.max(0, index - context); k <= Math.min(lines.length - 1, index + context); k++) keep[k] = true;
  });

  const rows: TypeDiffRow[] = [];
  lines.forEach((line, index) => {
    if (keep[index]) {
      rows.push(line);
      return;
    }
    const last = rows[rows.length - 1];
    if (last?.kind === "skip") last.count++;
    else rows.push({ kind: "skip", count: 1 });
  });

  return { rows, added, removed };
}
