#!/usr/bin/env node
"use strict";

// Exercise the same entry point as a real MCP host. Only the fixed, bundled
// script is started; the GUI cannot set a command, executable or environment.
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { parseArgs } = require("./project.cjs");

async function checkMcp(project) {
  const client = new Client({ name: "studio-self-check", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [require.resolve("./mcp.cjs"), "--project", project.root],
    cwd: __dirname,
    stderr: "ignore",
  });
  const timeout = { timeout: 20000 };
  try {
    await client.connect(transport, timeout);
    const { tools } = await client.listTools({}, timeout);
    const check = async (name) => {
      const r = await client.callTool({ name, arguments: {} }, undefined, timeout);
      if (r.isError) throw Error(r.content[0]?.text || "MCP ツールを実行できませんでした。");
      return r.structuredContent;
    };
    const validation = await check("sysml_validate");
    if (!validation.valid) throw Error(validation.diagnostics[0]);
    const { counts, projectName, revision, mode } = await check("sysml_overview");
    if (mode !== "read-only" || revision !== validation.revision)
      throw Error("検証中にプロジェクトが変更されました。再実行してください。");
    return { name: projectName, mode, counts, revision, tools: tools.map((t) => t.name) };
  } finally {
    await client.close();
  }
}
if (require.main === module) {
  Promise.resolve()
    .then(() => checkMcp(parseArgs(process.argv.slice(2)).project))
    .then((status) => console.log(JSON.stringify(status, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { checkMcp };
