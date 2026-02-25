const DEFAULT_TRUNCATE_LENGTH = 12000;

export function truncate(text: string, maxLength = DEFAULT_TRUNCATE_LENGTH): string {
  if (text.length <= maxLength) {
    return text;
  }

  const remaining = text.length - maxLength;
  return `${text.slice(0, maxLength)}\n...[truncated ${remaining} chars]`;
}

export function safeJsonParse<T = unknown>(text: string):
  | { ok: true; value: T }
  | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) as T };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown JSON parse error"
    };
  }
}

export function extractTextFromMessageContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }

        if (part && typeof part === "object") {
          const partRecord = part as Record<string, unknown>;

          if (typeof partRecord.text === "string") {
            return partRecord.text;
          }

          if (typeof partRecord.content === "string") {
            return partRecord.content;
          }
        }

        return JSON.stringify(part);
      })
      .join("\n")
      .trim();
  }

  if (content && typeof content === "object") {
    const contentRecord = content as Record<string, unknown>;
    if (typeof contentRecord.text === "string") {
      return contentRecord.text;
    }
  }

  if (content === null || content === undefined) {
    return "";
  }

  return String(content);
}

export function omitUndefined<T extends Record<string, unknown>>(input: T): Partial<T> {
  const entries = Object.entries(input).filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Partial<T>;
}
