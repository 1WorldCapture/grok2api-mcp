import { z } from "zod";

import { AppError } from "./errors.js";

const DEFAULT_TIMEOUT_MS = 120_000;

const envSchema = z.object({
  GROK_BASE_URL: z.url().trim(),
  GROK_API_TOKEN: z.string().trim().min(1),
  GROK_REQUEST_TIMEOUT_MS: z.string().trim().optional(),
  GROK_X_SEARCH_TIMEOUT_MS: z.string().trim().optional(),
  GROK_GENERAL_SEARCH_TIMEOUT_MS: z.string().trim().optional(),
  GROK_IMAGE_TIMEOUT_MS: z.string().trim().optional(),
  GROK_VIDEO_TIMEOUT_MS: z.string().trim().optional(),
  GROK_SEARCH_MODEL: z.string().trim().min(1).optional(),
  GROK_IMAGE_MODEL: z.string().trim().min(1).optional(),
  GROK_VIDEO_MODEL: z.string().trim().min(1).optional()
});

export type AppConfig = {
  grokBaseUrl: string;
  grokApiToken: string;
  requestTimeoutMs: number;
  models: {
    search: string;
    image: string;
    video: string;
  };
  toolTimeouts: {
    xSearchMs: number;
    generalSearchMs: number;
    imageMs: number;
    videoMs: number;
  };
};

function parsePositiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new AppError("CONFIG", `${name} 必须是正整数`, {
      details: { value }
    });
  }

  return Math.floor(parsed);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    throw new AppError("CONFIG", "环境变量配置无效，请检查 GROK_BASE_URL / GROK_API_TOKEN", {
      details: parsed.error.issues
    });
  }

  const requestTimeoutMs = parsePositiveInt(
    parsed.data.GROK_REQUEST_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS,
    "GROK_REQUEST_TIMEOUT_MS"
  );

  return {
    grokBaseUrl: parsed.data.GROK_BASE_URL.replace(/\/+$/, ""),
    grokApiToken: parsed.data.GROK_API_TOKEN,
    requestTimeoutMs,
    models: {
      search: parsed.data.GROK_SEARCH_MODEL ?? "grok-4.20-beta",
      image: parsed.data.GROK_IMAGE_MODEL ?? "grok-imagine-1.0",
      video: parsed.data.GROK_VIDEO_MODEL ?? "grok-imagine-1.0-video"
    },
    toolTimeouts: {
      xSearchMs: parsePositiveInt(parsed.data.GROK_X_SEARCH_TIMEOUT_MS, requestTimeoutMs, "GROK_X_SEARCH_TIMEOUT_MS"),
      generalSearchMs: parsePositiveInt(
        parsed.data.GROK_GENERAL_SEARCH_TIMEOUT_MS,
        requestTimeoutMs,
        "GROK_GENERAL_SEARCH_TIMEOUT_MS"
      ),
      imageMs: parsePositiveInt(parsed.data.GROK_IMAGE_TIMEOUT_MS, requestTimeoutMs, "GROK_IMAGE_TIMEOUT_MS"),
      videoMs: parsePositiveInt(parsed.data.GROK_VIDEO_TIMEOUT_MS, requestTimeoutMs, "GROK_VIDEO_TIMEOUT_MS")
    }
  };
}
