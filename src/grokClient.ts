import { z } from "zod";

import { AppError } from "./errors.js";
import { HttpClient } from "./httpClient.js";

const chatCompletionSchema = z
  .object({
    id: z.string().optional(),
    created: z.number().optional(),
    model: z.string().optional(),
    choices: z
      .array(
        z.object({
          finish_reason: z.string().nullable().optional(),
          message: z
            .object({
              content: z.unknown().optional()
            })
            .optional()
        })
      )
      .default([]),
    usage: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough();

const imageGenerationSchema = z
  .object({
    created: z.number().optional(),
    data: z
      .array(
        z
          .object({
            url: z.string().optional(),
            b64_json: z.string().optional(),
            base64: z.string().optional()
          })
          .passthrough()
      )
      .default([])
  })
  .passthrough();

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatCompletionRequest = {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
};

export type ChatCompletionResult = z.infer<typeof chatCompletionSchema>;

export type ImageGenerationRequest = {
  model: string;
  prompt: string;
  n?: number;
  stream?: boolean;
  size?: string;
  response_format?: "url" | "b64_json" | "base64";
};

export type ImageGenerationResult = z.infer<typeof imageGenerationSchema>;

export type RequestOptions = {
  timeoutMs?: number;
};

export class GrokClient {
  constructor(private readonly httpClient: HttpClient) {}

  async chatCompletions(request: ChatCompletionRequest, options?: RequestOptions): Promise<ChatCompletionResult> {
    const raw = await this.httpClient.postJson<unknown>("v1/chat/completions", request, {
      timeoutMs: options?.timeoutMs
    });
    const parsed = chatCompletionSchema.safeParse(raw);

    if (!parsed.success) {
      throw new AppError("UPSTREAM", "Grok chat/completions 响应格式不符合预期", {
        details: parsed.error.issues
      });
    }

    return parsed.data;
  }

  async imageGenerations(request: ImageGenerationRequest, options?: RequestOptions): Promise<ImageGenerationResult> {
    const raw = await this.httpClient.postJson<unknown>("v1/images/generations", request, {
      timeoutMs: options?.timeoutMs
    });
    const parsed = imageGenerationSchema.safeParse(raw);

    if (!parsed.success) {
      throw new AppError("UPSTREAM", "Grok images/generations 响应格式不符合预期", {
        details: parsed.error.issues
      });
    }

    return parsed.data;
  }
}
