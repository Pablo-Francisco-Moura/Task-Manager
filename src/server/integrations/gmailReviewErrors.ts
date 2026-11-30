export class GmailReviewConflictError extends Error {}

export function getGmailReviewFailureResponse(
  error: unknown,
  messageId: number,
  integrationId: number,
) {
  if (error instanceof GmailReviewConflictError) {
    return {
      body: { error: error.message },
      status: 409 as const,
    };
  }

  console.error("Gmail message review failed", {
    messageId,
    integrationId,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return {
    body: { error: "Could not approve Gmail message" },
    status: 500 as const,
  };
}
