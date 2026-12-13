export type TypeMentionMember = {
  userId: string;
  displayName: string;
  username: string | null;
};

export type TypeMentionPart =
  | { type: "text"; text: string }
  | { type: "mention"; text: string; userId: string };

// @nome no começo do texto ou depois de espaço/parêntese. Ponto e hífen só no meio
// (@pablo.moura), para "@Pablo." no fim da frase não levar o ponto junto.
const MENTION_PATTERN = /(^|[\s(])@([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)/gu;

const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function findMentionedMember<TMember extends TypeMentionMember>(
  token: string,
  members: TMember[],
): TMember | null {
  const wanted = normalize(token);
  const byUsername = members.find(
    ({ username }) => username !== null && normalize(username) === wanted,
  );
  if (byUsername) return byUsername;

  const byFullName = members.find(
    ({ displayName }) => normalize(displayName.replace(/\s+/g, "")) === wanted,
  );
  if (byFullName) return byFullName;

  // Primeiro nome só vale quando não é ambíguo.
  const byFirstName = members.filter(
    ({ displayName }) => normalize(displayName.trim().split(/\s+/)[0] ?? "") === wanted,
  );

  return byFirstName.length === 1 ? byFirstName[0] : null;
}

export function splitMentions(
  text: string,
  members: TypeMentionMember[],
): TypeMentionPart[] {
  if (members.length === 0 || !text.includes("@")) return [{ type: "text", text }];

  const parts: TypeMentionPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const member = findMentionedMember(match[2], members);
    if (!member) continue;
    const start = (match.index ?? 0) + match[1].length;
    if (start > cursor) parts.push({ type: "text", text: text.slice(cursor, start) });
    const mention = `@${match[2]}`;
    parts.push({ type: "mention", text: mention, userId: member.userId });
    cursor = start + mention.length;
  }
  if (cursor < text.length) parts.push({ type: "text", text: text.slice(cursor) });

  return parts.length > 0 ? parts : [{ type: "text", text }];
}
