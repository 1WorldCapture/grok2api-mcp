function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function write(level: "INFO" | "WARN" | "ERROR", message: string, meta?: unknown): void {
  const suffix = meta === undefined ? "" : ` ${safeStringify(meta)}`;
  process.stderr.write(`[${new Date().toISOString()}] [${level}] ${message}${suffix}\n`);
}

export const log = {
  info: (message: string, meta?: unknown): void => write("INFO", message, meta),
  warn: (message: string, meta?: unknown): void => write("WARN", message, meta),
  error: (message: string, meta?: unknown): void => write("ERROR", message, meta)
};
