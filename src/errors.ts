import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ZodError } from "zod";

import { truncate } from "./utils.js";

export type AppErrorCode =
  | "CONFIG"
  | "VALIDATION"
  | "HTTP"
  | "TIMEOUT"
  | "UPSTREAM"
  | "UNKNOWN";

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly status?: number;
  public readonly details?: unknown;

  constructor(code: AppErrorCode, message: string, options?: { status?: number; details?: unknown }) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = options?.status;
    this.details = options?.details;
  }
}

function normalizeDetails(details: unknown): string | undefined {
  if (details === undefined) {
    return undefined;
  }

  if (typeof details === "string") {
    return truncate(details, 2000);
  }

  try {
    return truncate(JSON.stringify(details), 4000);
  } catch {
    return String(details);
  }
}

function fromZodError(error: ZodError): AppError {
  const messages = error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
      return `${path}: ${issue.message}`;
    })
    .join("; ");

  return new AppError("VALIDATION", `参数校验失败: ${messages}`, {
    details: error.issues
  });
}

export function toToolErrorResult(error: unknown): CallToolResult {
  const appError =
    error instanceof AppError
      ? error
      : error instanceof ZodError
        ? fromZodError(error)
        : new AppError(
            "UNKNOWN",
            error instanceof Error ? error.message : "Unknown error occurred"
          );

  const statusSuffix = appError.status ? ` (status: ${appError.status})` : "";
  const message = `[${appError.code}] ${appError.message}${statusSuffix}`;

  return {
    isError: true,
    content: [{ type: "text", text: message }],
    structuredContent: {
      error: {
        code: appError.code,
        status: appError.status,
        message: appError.message,
        details: normalizeDetails(appError.details)
      }
    }
  };
}
