import { describe, expect, it } from "vitest";
import {
  parseInline,
  parseRichText,
  toggleCheckLine,
  richTextToPlain,
  checklistProgress,
  applyRichTextFormat,
} from "./richText";

describe("parseRichText", () => {
  it("reads headings, checklists, bullets, numbered items and paragraphs by line", () => {
    const blocks = parseRichText(
      "## Etapa\n[x] feito\n- [ ] pendente\n- item\n2. segundo\ntexto\n",
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "heading",
      "check",
      "check",
      "bullet",
      "ordered",
      "paragraph",
      "blank",
    ]);
    expect(blocks[1]).toMatchObject({ checked: true, line: 1 });
    expect(blocks[2]).toMatchObject({ checked: false, line: 2 });
    expect(blocks[4]).toMatchObject({ number: 2 });
  });

  it("keeps plain text that only looks like markup as text", () => {
    expect(parseInline("idc_api_extract 2 * 3 e uc...@")).toEqual([
      { type: "text", text: "idc_api_extract 2 * 3 e uc...@" },
    ]);
  });

  it("reads bold, italic, code and links inside a line", () => {
    expect(parseInline("**forte** e *leve* `cod` https://a.com/x.")).toEqual([
      { type: "bold", children: [{ type: "text", text: "forte" }] },
      { type: "text", text: " e " },
      { type: "italic", children: [{ type: "text", text: "leve" }] },
      { type: "text", text: " " },
      { type: "code", text: "cod" },
      { type: "text", text: " " },
      { type: "link", href: "https://a.com/x", text: "https://a.com/x" },
      { type: "text", text: "." },
    ]);
  });

  it("never turns a non-http scheme into a link", () => {
    expect(parseInline("javascript:alert(1)")).toEqual([
      { type: "text", text: "javascript:alert(1)" },
    ]);
  });
});

describe("toggleCheckLine", () => {
  it("toggles only the given line", () => {
    const text = "[ ] a\n[x] b\ntexto [ ]";

    expect(toggleCheckLine(text, 0)).toBe("[x] a\n[x] b\ntexto [ ]");
    expect(toggleCheckLine(text, 1)).toBe("[ ] a\n[ ] b\ntexto [ ]");
    expect(toggleCheckLine(text, 2)).toBe(text);
    expect(toggleCheckLine(text, 9)).toBe(text);
  });
});

describe("checklistProgress and richTextToPlain", () => {
  it("counts checklist items and strips the marks for the card", () => {
    const text = "## Título\n[x] **um**\n[ ] dois\n\n\n\n- três";

    expect(checklistProgress(text)).toEqual({ done: 1, total: 2 });
    expect(checklistProgress(null)).toEqual({ done: 0, total: 0 });
    expect(richTextToPlain(text)).toBe("Título\n☑ um\n☐ dois\n\n• três");
  });
});

describe("applyRichTextFormat", () => {
  it("wraps the selection and unwraps it on a second click", () => {
    const once = applyRichTextFormat("um dois", 3, 7, "bold");

    expect(once).toEqual({ value: "um **dois**", selectionStart: 5, selectionEnd: 9 });
    expect(
      applyRichTextFormat(once.value, once.selectionStart, once.selectionEnd, "bold").value,
    ).toBe("um dois");
  });

  it("inserts a selected placeholder when nothing is selected", () => {
    expect(applyRichTextFormat("ab", 1, 1, "italic", "texto")).toEqual({
      value: "a*texto*b",
      selectionStart: 2,
      selectionEnd: 7,
    });
  });

  it("turns every selected line into a checklist, numbered list or heading and back", () => {
    const text = "a\nb\nc";
    const checks = applyRichTextFormat(text, 0, 3, "check");

    expect(checks.value).toBe("[ ] a\n[ ] b\nc");
    expect(applyRichTextFormat(checks.value, 0, 6, "check").value).toBe("a\n[ ] b\nc");
    expect(applyRichTextFormat(checks.value, 0, 11, "check").value).toBe("a\nb\nc");
    expect(applyRichTextFormat("- a\n- b", 0, 7, "ordered").value).toBe("1. a\n2. b");
    expect(applyRichTextFormat("x\ntítulo", 4, 4, "heading").value).toBe("x\n## título");
  });

  it("formats only the line of the cursor when there is no selection", () => {
    expect(applyRichTextFormat("a\nb\nc", 2, 2, "bullet").value).toBe("a\n- b\nc");
  });
});
