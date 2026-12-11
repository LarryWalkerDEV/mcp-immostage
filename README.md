# ImmoStage Virtual Staging MCP Server

[![MCP](https://img.shields.io/badge/MCP-Compatible-blue)](https://modelcontextprotocol.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

AI-powered virtual staging MCP server for real estate professionals. Stage empty rooms, build floor plans, property text, Exposé PDFs, social posts, clips and videos for a property, and collect everything on one download page — all through the Model Context Protocol. Built for Immobilienmakler, PropTech platforms, and real estate photographers in the DACH market.

## Quick Start

Connect your MCP client to the ImmoStage server:

**Server URL:** `https://mcp.immostage.ai/api/mcp`

### Claude Desktop Configuration

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "immostage": {
      "url": "https://mcp.immostage.ai/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_KEY"
      }
    }
  }
}
```

Contact [goerz@immostage.ai](mailto:goerz@immostage.ai) for API access.

## Tools

| Tool | Description |
|------|-------------|
| `start_project` | Create a property (or import a portal listing) and get upload paths for photos and floor plans |
| `list_features` | Show the features available on the user's plan |
| `build` | Start the chosen features server-side: staging, floor plan, property text, Exposé PDF, social posts, clip, video |
| `project_status` | Progress of everything started with `build`, with links to finished results |
| `get_download_link` | Download page with all results (ZIP in structured folders, valid 3 days) |
| `stage_room` | Quick path: stage a single room photo |
| `check_staging` | Poll a `stage_room` job |
| `generate_marketing` | Marketing pack (social posts, Exposé, video) from staged images |

## Usage

Typical flow: `start_project` (upload photos) → `list_features` → `build` → `project_status` (repeat until done) → `get_download_link`.

In claude.ai the user gets an upload page; in Claude Code the tool returns `curl` lines for each file. The instructions the server sends to the client live in `src/instructions.ts` and are mirrored verbatim in `public/SKILL.md` and `public/index.html` (checked by `src/instructions.test.ts`).

## Authentication

All requests require a Bearer token in the Authorization header:

```
Authorization: Bearer YOUR_API_KEY
```

Contact [goerz@immostage.ai](mailto:goerz@immostage.ai) for API access. Free tier includes 10 staging credits for testing.

## Rate Limits

- **100 requests/minute** per API key
- Rate limit headers included in responses (`X-RateLimit-Remaining`)
- Paid features are gated by the plan of the connected account

## Links

- [ImmoStage Homepage](https://immostage.ai) — AI Virtual Staging Platform
- [GitHub](https://github.com/LarryWalkerDEV/mcp-immostage) — Source Code

## License

[MIT](./LICENSE) — Copyright 2026 [ImmoStage](https://immostage.ai)
