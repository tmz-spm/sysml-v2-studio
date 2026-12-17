"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { projectAt, readProject } = require("../bridge/project.cjs");
const { listen } = require("../bridge/local.cjs");

async function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-bridge-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = projectAt(root);
  const write = (p, text) => fs.writeFileSync(path.join(root, p), text);
  write("model.sysml", "package P { part Motor; }\n");
  const { server, code } = await listen(project);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const [port, token] = code.split(".");
  assert.equal(server.address().address, "127.0.0.1");
  const url = "http://127.0.0.1:" + port + "/studio";
  const { digest } = readProject(project);
  const post = (action, args = {}, headers = {}, extra = {}) =>
    fetch(url, {
      method: "POST",
      headers: {
        Origin: "null",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ action, args, digest, ...extra }),
    });
  const ok = async (...args) => {
    const response = await post(...args);
    const data = await response.json();
    assert.equal(response.status, 200, data.error);
    assert.equal(data.ok, true);
    return data;
  };
  return { post, ok, root, write, url };
}
test("bridge requires a scoped local session, matching disk snapshot and allowlisted operations", async (t) => {
  const { post, ok, root, write, url } = await fixture(t);
  const options = await fetch(url, {
    method: "OPTIONS",
    headers: { Origin: "null", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("access-control-allow-origin"), "null");
  assert.equal((await post("connect", {}, { Authorization: "" })).status, 403);
  assert.equal((await post("connect", {}, { Origin: "https://example.com" })).status, 403);
  assert.equal((await post("gitStatus", { directory: "elsewhere" })).status, 400);
  assert.equal((await post("arbitrary")).status, 400);
  assert.equal((await post("connect", {}, {}, { digest: "0".repeat(64) })).status, 400);
  assert.equal((await ok("connect")).root, root);
  const status = await ok("mcpCheck");
  assert.equal(status.counts.element, 1);
  assert.equal(status.mode, "read-only");
  write("model.sysml", "package P { part Changed; }\n");
  assert.match((await (await post("gitStatus")).json()).error, /一致しません/);
});
test("loopback bridge can inspect, commit and read back a selected local change", async (t) => {
  const { post, ok, root, write } = await fixture(t);
  const git = (...args) =>
    execFileSync("git", ["-C", root, "-c", "core.hooksPath=" + os.devNull, ...args], {
      env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Studio Tester");
  git("config", "user.email", "studio@example.test");
  write("unrelated.txt", "separate change");
  git("add", "unrelated.txt");
  const status = await ok("gitStatus");
  assert.deepEqual(
    status.files.map((f) => f.path),
    ["model.sysml"],
  );
  const paths = ["model.sysml"];
  assert.match((await ok("gitDiff", { paths })).diff, /part Motor/);
  const args = { paths, snapshot: status.snapshot, message: "初期モデル" };
  const commit = await ok("gitCommit", args);
  assert.equal(git("rev-parse", "HEAD"), commit.hash);
  assert.equal(git("diff", "--cached", "--name-only"), "unrelated.txt");
  assert.equal((await ok("gitLog")).commits[0].subject, "初期モデル");
  assert.equal((await post("gitCommit", args)).status, 400);
});
