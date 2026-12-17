#!/usr/bin/env node
"use strict";

// An optional loopback adapter solely for the local index.html menus. This
// is NOT a network MCP server; the agent transport is a separate stdio process.
const http = require("node:http");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { z } = require("zod/v4");
const { parseArgs, checkRoot, readProject } = require("./project.cjs");
const { checkMcp } = require("./check.cjs");
const { runGit } = require("./git.cjs");

const empty = z.strictObject({});
const paths = z.array(z.string().min(1).max(4096)).min(1).max(100);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const actions = {
  connect: empty,
  mcpCheck: empty,
  gitStatus: empty,
  gitLog: z.strictObject({ limit: z.number().int().min(1).max(100).optional() }),
  gitDiff: z.strictObject({ paths }),
  gitCommit: z.strictObject({ paths, message: z.string().min(1).max(16384), snapshot: hash }),
};
const requestShape = z.strictObject({
  action: z.enum(Object.keys(actions)),
  digest: hash,
  args: z.record(z.string(), z.unknown()),
});
const gitAction = { gitStatus: "status", gitDiff: "diff", gitLog: "log", gitCommit: "commit" };

async function handle(project, request) {
  const parsed = requestShape.safeParse(request);
  if (!parsed.success) throw Error("リクエストの形式を確認してください。");
  const { action, digest, args } = parsed.data;
  const fields = actions[action].safeParse(args);
  if (!fields.success) throw Error("引数の形式を確認してください。");
  // Do not silently match by folder name alone. In addition to this check the
  // GUI displays the server's actual absolute root at commit confirmation.
  const current = readProject(project);
  if (current.digest !== digest)
    throw Error(
      "開いているプロジェクトと連携先の名前またはファイルが一致しません。保存状態・接続先・外部変更を確認してください。",
    );
  if (action === "connect")
    return { ok: true, root: project.root, script: require.resolve("./mcp.cjs") };
  if (action === "mcpCheck") {
    const check = await checkMcp(project);
    if (check.revision !== current.revision)
      throw Error("診断中に変更がありました。再度確認してください。");
    return { ok: true, ...check };
  }
  checkRoot(project);
  return runGit(project.root, gitAction[action], fields.data);
}
async function listen(project) {
  readProject(project);
  const token = randomBytes(32).toString("base64url");
  const expected = Buffer.from("Bearer " + token);
  let host;
  let busy = false;
  const server = http.createServer({ maxHeaderSize: 8192, requestTimeout: 15000 }, async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(body == null ? "" : JSON.stringify(body));
    };
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      req.headers.host !== host ||
      req.headers.origin !== "null" ||
      req.url !== "/studio"
    )
      return send(403);
    // file:// is an opaque origin. CORS is not authentication: all POSTs
    // require the random capability printed to the launching terminal.
    res.setHeader("Access-Control-Allow-Origin", "null");
    if (req.method === "OPTIONS") {
      if (req.headers["access-control-request-method"] !== "POST") return send(403);
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
      return send(204);
    }
    const supplied = Buffer.from(req.headers.authorization || "");
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return send(403, { error: "接続コードを確認してください。" });
    if (busy)
      return send(409, { error: "ローカル連携が処理中です。少し待ってから再取得してください。" });
    busy = true;
    try {
      const chunks = [];
      let length = 0;
      for await (const data of req) {
        length += data.length;
        if (length > 128 * 1024) return send(413, { error: "リクエストが大きすぎます。" });
        chunks.push(data);
      }
      let request;
      try {
        request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return send(400, { error: "JSON を確認してください。" });
      }
      const result = await handle(project, request);
      send(result.ok ? 200 : 400, result);
    } catch (e) {
      send(400, {
        ok: false,
        error: e.syscall
          ? "ローカルファイルのアクセス権を確認してください。"
          : (e.message || "ローカル連携を確認してください。").slice(0, 2500),
      });
    } finally {
      busy = false;
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  host = "127.0.0.1:" + port;
  return { server, code: port + "." + token };
}
if (require.main === module) {
  Promise.resolve()
    .then(async () => {
      const { project } = parseArgs(process.argv.slice(2));
      const { code } = await listen(project);
      console.log("連携先:", project.root);
      console.log("Git → ローカル連携 に入力する接続コード（外部共有不可）:");
      console.log(code);
      console.log("終了: Ctrl+C。接続コードはプロセス終了とともに無効になります。");
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { listen };
