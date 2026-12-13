import { describe, expect, it } from "vitest";
import { findMentionedMember, splitMentions } from "./mentions";

const members = [
  { userId: "u1", displayName: "Pablo Moura", username: "pablo.moura" },
  { userId: "u2", displayName: "Claudinho da Solar View", username: "claudinho.solar.view" },
  { userId: "u3", displayName: "Ana Lima", username: null },
  { userId: "u4", displayName: "Ana Souza", username: "ana.souza" },
];

describe("findMentionedMember", () => {
  it("matches by first name, ignoring case and accents", () => {
    expect(findMentionedMember("pablo", members)?.userId).toBe("u1");
    expect(findMentionedMember("PÁBLO", members)?.userId).toBe("u1");
  });

  it("matches by username and by the full name without spaces", () => {
    expect(findMentionedMember("claudinho.solar.view", members)?.userId).toBe("u2");
    expect(findMentionedMember("PabloMoura", members)?.userId).toBe("u1");
  });

  it("ignores an ambiguous first name and unknown names", () => {
    expect(findMentionedMember("ana", members)).toBeNull();
    expect(findMentionedMember("ana.souza", members)?.userId).toBe("u4");
    expect(findMentionedMember("joao", members)).toBeNull();
  });
});

describe("splitMentions", () => {
  it("splits the mention out and keeps the trailing punctuation as text", () => {
    expect(splitMentions("aguarda o @Pablo.", members)).toEqual([
      { type: "text", text: "aguarda o " },
      { type: "mention", text: "@Pablo", userId: "u1" },
      { type: "text", text: "." },
    ]);
  });

  it("handles several mentions, the start of the text and parentheses", () => {
    expect(splitMentions("@claudinho veja (@pablo.moura)", members)).toEqual([
      { type: "mention", text: "@claudinho", userId: "u2" },
      { type: "text", text: " veja (" },
      { type: "mention", text: "@pablo.moura", userId: "u1" },
      { type: "text", text: ")" },
    ]);
  });

  it("leaves e-mails, unknown names and texts without members untouched", () => {
    const email = "envie para autenticacao@equatorialenergia.com.br e @joao";
    expect(splitMentions(email, members)).toEqual([{ type: "text", text: email }]);
    expect(splitMentions("oi @Pablo", [])).toEqual([{ type: "text", text: "oi @Pablo" }]);
  });
});
