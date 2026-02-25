import { AppError } from "./errors.js";
import { safeJsonParse, truncate } from "./utils.js";

export type HttpClientOptions = {
  baseUrl: string;
  apiToken: string;
  timeoutMs: number;
};

export class HttpClient {
  private readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly timeoutMs: number;

  constructor(options: HttpClientOptions) {
    this.baseUrl = options.baseUrl;
    this.apiToken = options.apiToken;
    this.timeoutMs = options.timeoutMs;
  }

  async postJson<TResponse>(
    path: string,
    body: unknown,
    options?: { timeoutMs?: number }
  ): Promise<TResponse> {
    const timeoutMs = options?.timeoutMs ?? this.timeoutMs;
    const url = resolveApiUrl(this.baseUrl, path);
    const startedAt = Date.now();

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiToken}`
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      const elapsedMs = Date.now() - startedAt;
      const requestId = response.headers.get("x-request-id") ?? response.headers.get("request-id") ?? undefined;
      const contentType = response.headers.get("content-type") ?? "unknown";
      const responseText = await response.text();
      const parsedJson = responseText.length > 0 ? safeJsonParse<unknown>(responseText) : undefined;

      if (!response.ok) {
        const errorMessage = extractProviderErrorMessage(parsedJson, responseText, response.statusText);
        throw new AppError("HTTP", `Grok API 请求失败: ${errorMessage}`, {
          status: response.status,
          details: {
            url,
            timeoutMs,
            elapsedMs,
            requestId,
            body: parsedJson?.ok ? parsedJson.value : truncate(responseText, 1000)
          }
        });
      }

      if (responseText.length === 0) {
        return {} as TResponse;
      }

      if (contentType.includes("text/event-stream")) {
        throw new AppError("UPSTREAM", "Grok API 返回了流式数据（SSE），当前工具期望非流式 JSON", {
          details: {
            url,
            timeoutMs,
            elapsedMs,
            contentType,
            hint: "请确认调用 chat/completions 时设置 stream=false"
          }
        });
      }

      if (!parsedJson?.ok) {
        throw new AppError("UPSTREAM", "Grok API 返回了非 JSON 数据", {
          details: {
            url,
            timeoutMs,
            elapsedMs,
            contentType,
            body: truncate(responseText, 1000)
          }
        });
      }

      return parsedJson.value as TResponse;
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError("TIMEOUT", `请求超时（>${timeoutMs}ms）`, {
          details: {
            url,
            timeoutMs,
            elapsedMs: Date.now() - startedAt,
            hint: "可调大 GROK_REQUEST_TIMEOUT_MS 或工具级超时"
          }
        });
      }

      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("UPSTREAM", "调用 Grok API 时发生网络错误", {
        details: {
          url,
          timeoutMs,
          elapsedMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error)
        }
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }
}

function resolveApiUrl(baseUrl: string, path: string): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const base = new URL(normalizedBase);

  let normalizedPath = path.trim().replace(/^\/+/, "");

  const baseSegments = base.pathname.split("/").filter(Boolean);
  const baseEndsWithV1 = baseSegments.at(-1) === "v1";

  if (baseEndsWithV1 && normalizedPath.startsWith("v1/")) {
    normalizedPath = normalizedPath.slice(3);
  }

  if (baseEndsWithV1 && normalizedPath === "v1") {
    normalizedPath = "";
  }

  return new URL(normalizedPath, base).toString();
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function extractProviderErrorMessage(
  parsed: { ok: true; value: unknown } | { ok: false; error: string } | undefined,
  responseText: string,
  fallback: string
): string {
  if (parsed?.ok) {
    const value = parsed.value as Record<string, unknown>;
    const errorField = value.error;

    if (typeof errorField === "string") {
      return errorField;
    }

    if (errorField && typeof errorField === "object") {
      const message = (errorField as Record<string, unknown>).message;
      if (typeof message === "string") {
        return message;
      }
    }
  }

  if (responseText.length > 0) {
    return truncate(responseText, 500);
  }

  return fallback;
}
