import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { AppError } from "./errors.js";
import type { GrokClient } from "./grokClient.js";
import { extractTextFromMessageContent, omitUndefined, safeJsonParse, truncate } from "./utils.js";

const IMAGE_SIZE_OPTIONS = ["1280x720", "720x1280", "1792x1024", "1024x1792", "1024x1024"] as const;
const IMAGE_RESPONSE_FORMAT_OPTIONS = ["url", "b64_json", "base64"] as const;
const VIDEO_ASPECT_RATIO_OPTIONS = ["16:9", "9:16", "1:1"] as const;

const timeoutArgSchema = z.number().int().min(1_000).max(300_000).optional();

const searchArgsSchema = z
  .object({
    query: z.string().trim().min(1).max(4000),
    temperature: z.number().min(0).max(2).optional(),
    max_tokens: z.number().int().min(64).max(4096).optional(),
    timeout_ms: timeoutArgSchema
  })
  .strict();

const imageGenerationArgsSchema = z
  .object({
    prompt: z.string().trim().min(1).max(4000),
    n: z.number().int().min(1).max(10).optional(),
    stream: z.boolean().optional(),
    size: z.enum(IMAGE_SIZE_OPTIONS).optional(),
    response_format: z.enum(IMAGE_RESPONSE_FORMAT_OPTIONS).optional(),
    timeout_ms: timeoutArgSchema
  })
  .strict();

const videoGenerationArgsSchema = z
  .object({
    prompt: z.string().trim().min(1).max(4000),
    duration_seconds: z.number().int().min(1).max(30).optional(),
    aspect_ratio: z.enum(VIDEO_ASPECT_RATIO_OPTIONS).optional(),
    seed: z.number().int().min(0).max(2147483647).optional(),
    size: z.enum(IMAGE_SIZE_OPTIONS).optional(),
    stream: z.boolean().optional(),
    max_tokens: z.number().int().min(64).max(4096).optional(),
    timeout_ms: timeoutArgSchema
  })
  .strict();

export type ToolName = "x_search" | "general_search" | "image_generation" | "video_generation";

export type ToolContext = {
  grok: GrokClient;
};

export type ToolDef<TArgsSchema extends z.ZodType = z.ZodType> = {
  name: ToolName;
  description: string;
  inputSchema: Tool["inputSchema"];
  argsSchema: TArgsSchema;
  handler: (args: z.infer<TArgsSchema>, context: ToolContext) => Promise<CallToolResult>;
};

export type ToolRuntimeConfig = {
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

function createSearchResult(content: string, meta: Record<string, unknown>): CallToolResult {
  const text = content.trim().length > 0 ? content : "模型没有返回文本结果。";

  return {
    content: [{ type: "text", text: truncate(text, 12000) }],
    structuredContent: meta
  };
}

function extractChatMeta(result: {
  id?: string;
  created?: number;
  model?: string;
  choices?: Array<{ finish_reason?: string | null }>;
  usage?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    id: result.id,
    created: result.created,
    model: result.model,
    finish_reason: result.choices?.[0]?.finish_reason ?? null,
    usage: result.usage ?? null
  };
}

const xSearchSystemPrompt = `You are an X (Twitter) search specialist.
Prioritize information that is likely from X posts/accounts.
Return concise findings, key points, and uncertainty notes.
If the model has source handles/links, include them.`;

const generalSearchSystemPrompt = `You are a general web research assistant.
Return a concise summary, key findings, and uncertainty notes.
If URLs are available in model context, include them.`;

const videoSystemPrompt = `You are a video generation orchestrator.
Use the request to generate a video with model capabilities.
Return JSON only with fields when available: status, video_url, asset_url, job_id, message.`;

export function createTools(config: ToolRuntimeConfig): ToolDef[] {
  const xSearchTool: ToolDef<typeof searchArgsSchema> = {
    name: "x_search",
    description: `Search and summarize X (Twitter)-oriented information using ${config.models.search}.`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for X (Twitter)." },
        temperature: { type: "number", minimum: 0, maximum: 2 },
        max_tokens: { type: "integer", minimum: 64, maximum: 4096 },
        timeout_ms: { type: "integer", minimum: 1000, maximum: 300000, description: "Optional timeout override" }
      },
      required: ["query"],
      additionalProperties: false
    },
    argsSchema: searchArgsSchema,
    handler: async (args, context) => {
      const response = await context.grok.chatCompletions(
        {
          model: config.models.search,
          messages: [
            { role: "system", content: xSearchSystemPrompt },
            { role: "user", content: args.query }
          ],
          temperature: args.temperature,
          max_tokens: args.max_tokens,
          stream: false
        },
        {
          timeoutMs: args.timeout_ms ?? config.toolTimeouts.xSearchMs
        }
      );

      const answer = extractTextFromMessageContent(response.choices[0]?.message?.content);

      return createSearchResult(answer, {
        ...extractChatMeta(response),
        timeout_ms: args.timeout_ms ?? config.toolTimeouts.xSearchMs
      });
    }
  };

  const generalSearchTool: ToolDef<typeof searchArgsSchema> = {
    name: "general_search",
    description: `Run general web-style search and summarization using ${config.models.search}.`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "General web search query." },
        temperature: { type: "number", minimum: 0, maximum: 2 },
        max_tokens: { type: "integer", minimum: 64, maximum: 4096 },
        timeout_ms: { type: "integer", minimum: 1000, maximum: 300000, description: "Optional timeout override" }
      },
      required: ["query"],
      additionalProperties: false
    },
    argsSchema: searchArgsSchema,
    handler: async (args, context) => {
      const response = await context.grok.chatCompletions(
        {
          model: config.models.search,
          messages: [
            { role: "system", content: generalSearchSystemPrompt },
            { role: "user", content: args.query }
          ],
          temperature: args.temperature,
          max_tokens: args.max_tokens,
          stream: false
        },
        {
          timeoutMs: args.timeout_ms ?? config.toolTimeouts.generalSearchMs
        }
      );

      const answer = extractTextFromMessageContent(response.choices[0]?.message?.content);

      return createSearchResult(answer, {
        ...extractChatMeta(response),
        timeout_ms: args.timeout_ms ?? config.toolTimeouts.generalSearchMs
      });
    }
  };

  const imageGenerationTool: ToolDef<typeof imageGenerationArgsSchema> = {
    name: "image_generation",
    description: `Generate images via /v1/images/generations using ${config.models.image}.`,
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Image generation prompt." },
        n: { type: "integer", minimum: 1, maximum: 10 },
        stream: { type: "boolean", description: "暂不支持 true；当前仅支持 false/留空" },
        size: {
          type: "string",
          enum: [...IMAGE_SIZE_OPTIONS]
        },
        response_format: {
          type: "string",
          enum: [...IMAGE_RESPONSE_FORMAT_OPTIONS]
        },
        timeout_ms: { type: "integer", minimum: 1000, maximum: 300000, description: "Optional timeout override" }
      },
      required: ["prompt"],
      additionalProperties: false
    },
    argsSchema: imageGenerationArgsSchema,
    handler: async (args, context) => {
      if (args.stream === true) {
        throw new AppError("VALIDATION", "image_generation 暂不支持 stream=true，请使用 false 或留空");
      }

      const response = await context.grok.imageGenerations(
        {
          model: config.models.image,
          prompt: args.prompt,
          n: args.n,
          stream: false,
          size: args.size,
          response_format: args.response_format
        },
        {
          timeoutMs: args.timeout_ms ?? config.toolTimeouts.imageMs
        }
      );

      const images = response.data.map((item, index) => {
        const hasUrl = typeof item.url === "string" && item.url.length > 0;
        const hasB64Json = typeof item.b64_json === "string" && item.b64_json.length > 0;
        const hasBase64 = typeof item.base64 === "string" && item.base64.length > 0;

        return {
          index,
          url: hasUrl ? item.url : undefined,
          b64_json: hasB64Json ? truncate(item.b64_json!, 24000) : undefined,
          base64: hasBase64 ? truncate(item.base64!, 24000) : undefined
        };
      });

      const urlList = images.filter((item) => item.url).map((item) => `${item.index + 1}. ${item.url}`);

      const text =
        urlList.length > 0
          ? `图像生成完成，共 ${images.length} 张：\n${urlList.join("\n")}`
          : `图像生成完成，共 ${images.length} 张。返回格式：${args.response_format ?? "url"}。`;

      return {
        content: [{ type: "text", text: text }],
        structuredContent: {
          model: config.models.image,
          created: response.created,
          timeout_ms: args.timeout_ms ?? config.toolTimeouts.imageMs,
          images
        }
      };
    }
  };

  const videoGenerationTool: ToolDef<typeof videoGenerationArgsSchema> = {
    name: "video_generation",
    description: `Generate videos via /v1/chat/completions using ${config.models.video}.`,
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Video generation prompt." },
        duration_seconds: { type: "integer", minimum: 1, maximum: 30 },
        aspect_ratio: {
          type: "string",
          enum: [...VIDEO_ASPECT_RATIO_OPTIONS]
        },
        seed: { type: "integer", minimum: 0, maximum: 2147483647 },
        size: {
          type: "string",
          enum: [...IMAGE_SIZE_OPTIONS]
        },
        stream: { type: "boolean" },
        max_tokens: { type: "integer", minimum: 64, maximum: 4096 },
        timeout_ms: { type: "integer", minimum: 1000, maximum: 300000, description: "Optional timeout override" }
      },
      required: ["prompt"],
      additionalProperties: false
    },
    argsSchema: videoGenerationArgsSchema,
    handler: async (args, context) => {
      const videoRequest = omitUndefined({
        prompt: args.prompt,
        duration_seconds: args.duration_seconds,
        aspect_ratio: args.aspect_ratio,
        seed: args.seed,
        size: args.size,
        stream: args.stream
      });

      const response = await context.grok.chatCompletions(
        {
          model: config.models.video,
          messages: [
            { role: "system", content: videoSystemPrompt },
            {
              role: "user",
              content: `Generate video with this request JSON:\n${JSON.stringify(videoRequest, null, 2)}`
            }
          ],
          max_tokens: args.max_tokens,
          stream: false
        },
        {
          timeoutMs: args.timeout_ms ?? config.toolTimeouts.videoMs
        }
      );

      const rawAnswer = extractTextFromMessageContent(response.choices[0]?.message?.content);
      const parsed = safeJsonParse<Record<string, unknown>>(rawAnswer);

      const structuredResponse = parsed.ok
        ? parsed.value
        : {
            raw_text: truncate(rawAnswer, 12000)
          };

      const userText = parsed.ok
        ? `视频生成请求已提交，模型返回：${JSON.stringify(structuredResponse)}`
        : truncate(rawAnswer || "模型未返回可解析结果。", 12000);

      return {
        content: [{ type: "text", text: userText }],
        structuredContent: {
          model: config.models.video,
          timeout_ms: args.timeout_ms ?? config.toolTimeouts.videoMs,
          meta: extractChatMeta(response),
          result: structuredResponse
        }
      };
    }
  };

  return [xSearchTool, generalSearchTool, imageGenerationTool, videoGenerationTool];
}
