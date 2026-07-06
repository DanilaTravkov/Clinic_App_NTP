import { ApiError } from "@/lib/api";

export function formatError(error: unknown): string {
  if (error instanceof ApiError) {
    return humanMessage(error.status, error.message);
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unexpected error";
}

function humanMessage(status: number, message: string): string {
  const cleaned = message.trim();
  if (cleaned) {
    return cleaned;
  }

  if (status === 400) return "Request is invalid.";
  if (status === 401) return "Authentication failed.";
  if (status === 403) return "You do not have permission for this action.";
  if (status === 404) return "Requested resource was not found.";
  if (status === 409) return "A conflicting record already exists.";
  if (status >= 500) return "Server error. Please try again.";
  return "Request failed.";
}
