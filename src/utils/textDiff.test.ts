import { describe, expect, it } from "vitest";
import { diffText, diffWords } from "./textDiff";

const description = (step: string) =>
  ["## Resumo", "Equatorial sem coleta", "", "## 4. Robô", "[x] Login aceito", step, "[ ] Baixar faturas", "", "## 5. Fora", "[ ] NF"].join("\n");

describe("diffText", () => {
  it("shows only the changed line with two lines of context and collapses the rest", () => {
    const diff = diffText(description("[ ] Código por e-mail"), description("[x] Código por e-mail"));

    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.rows[0]).toEqual({ kind: "skip", count: 3 });
    expect(diff.rows.map((row) => row.kind)).toEqual(["skip", "same", "same", "removed", "added", "same", "same", "skip"]);
    expect(diff.rows[diff.rows.length - 1]).toEqual({ kind: "skip", count: 2 });
  });

  it("highlights only the changed word inside a modified line", () => {
    const diff = diffText(description("[ ] Código por e-mail"), description("[x] Código por e-mail"));
    const removed = diff.rows.find((row) => row.kind === "removed");
    const added = diff.rows.find((row) => row.kind === "added");

    expect(removed?.kind === "removed" && removed.segments).toEqual([
      { text: "[", changed: false },
      { text: " ", changed: true },
      { text: "] Código por e-mail", changed: false },
    ]);
    expect(added?.kind === "added" && added.segments).toEqual([
      { text: "[", changed: false },
      { text: "x", changed: true },
      { text: "] Código por e-mail", changed: false },
    ]);
  });

  it("reports inserted lines as added only, with their new line numbers", () => {
    const before = "a\nb\nc";
    const diff = diffText(before, "a\nb\nnova\nc");

    expect(diff).toMatchObject({ added: 1, removed: 0 });
    expect(diff.rows).toContainEqual({ kind: "added", segments: [{ text: "nova", changed: false }], newNumber: 3 });
  });

  it("handles empty values on either side", () => {
    expect(diffText("", "linha")).toMatchObject({ added: 1, removed: 0 });
    expect(diffText("linha", "")).toMatchObject({ added: 0, removed: 1 });
    expect(diffText("igual", "igual")).toEqual({ rows: [{ kind: "skip", count: 1 }], added: 0, removed: 0 });
  });
});

describe("diffWords", () => {
  it("does not highlight word by word when the line was rewritten", () => {
    expect(diffWords("texto antigo completo", "outra coisa nova")).toEqual({
      removed: [{ text: "texto antigo completo", changed: false }],
      added: [{ text: "outra coisa nova", changed: false }],
    });
  });
});
