"use client";

import { Box } from "@mui/material";
import { useWorkspaceMembers } from "@/hooks/useWorkspaceMembers";
import { splitMentions } from "@/utils/mentions";
import { getWorkspaceMemberColor } from "@/utils/workspaceMemberColors";

export function MentionText({ text }: { text: string }) {
  const members = useWorkspaceMembers();
  const parts = splitMentions(text, members);
  if (parts.length === 1 && parts[0].type === "text") return <>{text}</>;

  return (
    <>
      {parts.map((part, index) => {
        if (part.type === "text") return part.text;
        const member = members.find(({ userId }) => userId === part.userId);

        return (
          <Box
            key={index}
            component="span"
            title={member?.displayName}
            sx={{
              color: getWorkspaceMemberColor(member?.colorIndex ?? null),
              fontWeight: 700,
            }}
          >
            {part.text}
          </Box>
        );
      })}
    </>
  );
}
