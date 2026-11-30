import {
  GmailReviewConflictError,
  getGmailReviewFailureResponse,
} from "../gmailReviewErrors";
import { afterEach, describe, expect, test, vi } from "vitest";

describe("Gmail review error responses", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns a conflict response for expected review conflicts", () => {
    expect(
      getGmailReviewFailureResponse(
        new GmailReviewConflictError("Gmail message already reviewed"),
        12,
        34,
      ),
    ).toEqual({
      body: { error: "Gmail message already reviewed" },
      status: 409,
    });
  });

  test("returns a generic server error and logs safe context for unexpected failures", () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      getGmailReviewFailureResponse(
        new Error("Sensitive database details"),
        12,
        34,
      ),
    ).toEqual({
      body: { error: "Could not approve Gmail message" },
      status: 500,
    });
    expect(errorLog).toHaveBeenCalledWith("Gmail message review failed", {
      messageId: 12,
      integrationId: 34,
      errorName: "Error",
    });
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
      "Sensitive database details",
    );
  });
});
