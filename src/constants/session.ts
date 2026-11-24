export const GUEST_SESSION_COOKIE_NAME = "guest_session";

export const ACCOUNT_SESSION_COOKIE_NAME = "account_session";

export const ACCOUNT_SESSION_STORAGE_KEY = "account_session_state";

export const ACCOUNT_IMPORT_STORAGE_KEY = "account_import_state";

export const GUEST_PROFILE_STORAGE_KEY = "guest_profile_state";

export const GUEST_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export const ACCOUNT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export const ACCOUNT_WORKSPACE_SUGGESTIONS = [
  "Pessoal",
  "Estudos",
  "Comércio",
  "Trabalho",
];

export const MINIMUM_SESSION_LOADING_REPEAT_MS = 1000;

export const SESSION_PROGRESS_COMPLETE_DISPLAY_MS = 500;

export const DATABASE_STARTUP_TIMEOUT_MS = 15_000;

export const DATABASE_HEALTH_POLL_INTERVAL_MS = 750;

export const DATABASE_HEALTH_REQUEST_TIMEOUT_MS = 2_500;

export const DATABASE_HEALTH_RETRY_INTERVAL_MS = 5_000;

export const SESSION_BOOTSTRAP_COMPLETED_STORAGE_KEY =
  "session_bootstrap_completed";

export const ACCOUNT_SESSION_EXPIRED_EVENT = "account-session-expired";

export const WORKSPACE_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
