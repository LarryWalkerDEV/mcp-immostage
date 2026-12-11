import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  registerStageRoom,
  registerCheckStaging,
  registerDownloadLink,
  registerGenerateMarketing,
  registerStartProject,
  registerListFeatures,
  registerBuild,
  registerProjectStatus,
} from './tools/index.js';
import { INSTRUCTIONS } from './instructions.js';

/**
 * A fresh server is built per request (stateless transport). The validated
 * Bearer key is threaded in here so the tool handler can forward it to the app.
 */
export function createServer(apiKey: string): McpServer {
  const server = new McpServer(
    { name: 'immostage-virtual-staging', version: '2.0.0' },
    { instructions: INSTRUCTIONS }
  );

  registerStartProject(server, apiKey);
  registerListFeatures(server, apiKey);
  registerBuild(server, apiKey);
  registerProjectStatus(server, apiKey);
  registerStageRoom(server, apiKey);
  registerCheckStaging(server, apiKey);
  registerGenerateMarketing(server, apiKey);
  registerDownloadLink(server, apiKey);

  return server;
}
