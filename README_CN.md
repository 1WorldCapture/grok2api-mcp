# grok2api-mcp

[![npm version](https://img.shields.io/npm/v/grok2api-mcp.svg)](https://www.npmjs.com/package/grok2api-mcp)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18-green.svg)](https://nodejs.org/)

基于 Node.js + TypeScript 的 **MCP (Model Context Protocol) 服务器**，提供 [Grok AI API](https://x.ai/)（X/Twitter 的 AI 模型）接口。该服务器通过 stdio 运行，作为 MCP 客户端（如 Claude Desktop）与 Grok 的 OpenAI 兼容 API 端点之间的桥梁。

[English](./README.md)

## 功能特性

- **X 搜索** - 使用 Grok 搜索和总结 X (Twitter) 内容
- **通用搜索** - 通用网络搜索和总结
- **图像生成** - 通过 Grok 图像 API 生成图像
- **视频生成** - 通过 Grok 视频 API 生成视频

## 运行要求

- Node.js >= 18
- Grok API 访问权限（来自 X.AI 的 API Token）

## 安装

### 使用 npx 快速启动

```bash
npx grok2api-mcp
```

### 全局安装

```bash
npm install -g grok2api-mcp
grok2api-mcp
```

### 从源码安装

```bash
git clone https://github.com/1WorldCapture/grok2api-mcp.git
cd grok2api-mcp
npm install
npm run build
```

## 配置

### 必填环境变量

| 变量 | 描述 |
|------|------|
| `GROK_BASE_URL` | Grok API 基础 URL（如 `https://api.x.ai`） |
| `GROK_API_TOKEN` | 你的 Grok API 认证 Token |

### 可选环境变量

| 变量 | 默认值 | 描述 |
|------|--------|------|
| `GROK_REQUEST_TIMEOUT_MS` | `120000` | 全局请求超时时间（毫秒） |
| `GROK_X_SEARCH_TIMEOUT_MS` | (全局值) | x_search 工具超时时间 |
| `GROK_GENERAL_SEARCH_TIMEOUT_MS` | (全局值) | general_search 工具超时时间 |
| `GROK_IMAGE_TIMEOUT_MS` | (全局值) | image_generation 工具超时时间 |
| `GROK_VIDEO_TIMEOUT_MS` | (全局值) | video_generation 工具超时时间 |
| `GROK_SEARCH_MODEL` | `grok-4.20-beta` | 搜索工具使用的模型 |
| `GROK_IMAGE_MODEL` | `grok-imagine-1.0` | 图像生成使用的模型 |
| `GROK_VIDEO_MODEL` | `grok-imagine-1.0-video` | 视频生成使用的模型 |

### Base URL 说明

`GROK_BASE_URL` 支持以下格式：

- `https://api.example.com`
- `https://api.example.com/v1`
- `https://api.example.com/proxy`
- `https://api.example.com/proxy/v1`

服务端会自动处理 `/v1` 路径兼容，避免重复拼接。

## 使用方法

### 运行服务器

```bash
GROK_BASE_URL=https://api.x.ai GROK_API_TOKEN=your-token npx grok2api-mcp
```

### 开发模式

```bash
npm run dev
```

### 集成到 Claude Desktop

将以下配置添加到 Claude Desktop 配置文件：

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "grok": {
      "command": "npx",
      "args": ["-y", "grok2api-mcp"],
      "env": {
        "GROK_BASE_URL": "https://api.x.ai",
        "GROK_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

或者使用全局安装：

```json
{
  "mcpServers": {
    "grok": {
      "command": "grok2api-mcp",
      "env": {
        "GROK_BASE_URL": "https://api.x.ai",
        "GROK_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

## MCP 工具

### 1. x_search

搜索和总结 X (Twitter) 内容。

- **模型**: `grok-4.20-beta`（默认）
- **接口**: `POST /v1/chat/completions`
- **流式**: 禁用（`stream=false`）

### 2. general_search

执行通用网络搜索和总结。

- **模型**: `grok-4.20-beta`（默认）
- **接口**: `POST /v1/chat/completions`
- **流式**: 禁用（`stream=false`）

### 3. image_generation

使用 Grok 图像生成 API 生成图像。

- **模型**: `grok-imagine-1.0`（默认）
- **接口**: `POST /v1/images/generations`
- **流式**: 禁用（`stream=false`）

### 4. video_generation

使用 Grok 视频生成 API 生成视频。

- **模型**: `grok-imagine-1.0-video`（默认）
- **接口**: `POST /v1/chat/completions`
- **流式**: 禁用（`stream=false`）

## 项目结构

```
grok2api-mcp/
├── src/
│   ├── index.ts        # 主入口 - MCP 服务器设置
│   ├── config.ts       # 环境变量加载和验证
│   ├── tools.ts        # MCP 工具定义和处理
│   ├── grokClient.ts   # Grok API 客户端封装
│   ├── httpClient.ts   # HTTP 客户端（超时/中止处理）
│   ├── errors.ts       # 错误类型和归一化
│   ├── logger.ts       # 简单的 stderr 日志器
│   └── utils.ts        # 工具函数
├── dist/               # 编译后的 JavaScript 输出
├── package.json
├── tsconfig.json
└── README.md
```

## 架构

```
MCP 客户端 (stdio)
        │
        ▼
┌─────────────────────────────────────────┐
│  index.ts - MCP 服务器                   │
│  - ListToolsRequestSchema 处理器         │
│  - CallToolRequestSchema 处理器          │
└─────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────┐
│  tools.ts - 工具定义                     │
│  - Zod schema 验证                       │
│  - x_search, general_search 等           │
└─────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────┐
│  grokClient.ts - Grok API 客户端         │
│  - chatCompletions()                     │
│  - imageGenerations()                    │
└─────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────┐
│  httpClient.ts - HTTP 客户端             │
│  - Bearer token 认证                     │
│  - 超时和 AbortController                │
│  - URL 路径归一化                        │
└─────────────────────────────────────────┘
```

## 错误处理

- **参数验证**: 所有工具参数使用 Zod schema 进行验证
- **统一 HTTP 客户端**: 单一客户端处理超时、中止信号和错误归一化
- **启动验证**: 启动时检查必需的环境变量
- **丰富的错误上下文**: 错误包含超时阈值、URL、耗时和提示信息
- **SSE 检测**: 如果服务器返回 SSE 而非 JSON，会抛出明确错误

## 开发

### 脚本命令

| 命令 | 描述 |
|------|------|
| `npm run clean` | 删除 dist 目录 |
| `npm run build` | 清理并编译 TypeScript |
| `npm run dev` | 开发模式（热重载） |
| `npm start` | 运行编译后的服务器 |

### 构建

```bash
npm run build
```

## 依赖

- [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk) - 官方 MCP SDK
- [zod](https://www.npmjs.com/package/zod) - 运行时类型验证

## 许可证

[ISC](LICENSE)

## 贡献

欢迎贡献代码！请随时提交 Pull Request。
