"use strict";

// Optional end-to-end test. Requires Playwright and Chromium (see README).
// Only the native directory picker and its handles are replaced; reads and
// writes target the exact temporary file below. The browser uses the real file://
// entry point, local bridge, CORS checks, MCP subprocess and Git operations.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { listen } = require("../bridge/local.cjs");
const { projectAt } = require("../bridge/project.cjs");

const model = [
  "package Motor {",
  "  metadata def Tag { attribute 'StatusInfo.status' : ScalarValues::String; }",
  "  part Controller { @Tag { 'StatusInfo.status' = \"open\"; } }",
  "  part Backup;",
  "  requirement <'R-01'> Active;",
  "  satisfy Active by Controller;",
  "  verification VerifyActive { objective { verify Active; } }",
  "}",
  "package Diagnostics { part Recorder; }",
].join("\n");

test("file:// menus → real local Git and stdio MCP → views/table", { timeout: 90000 }, async (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-browser-")));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, "Motor");
  fs.mkdirSync(dir);
  const git = (...args) =>
    execFileSync("git", ["-C", dir, "-c", "core.hooksPath=" + os.devNull, ...args], {
      env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Studio Tester");
  git("config", "user.email", "studio@example.test");
  const file = path.join(dir, "model.sysml");
  fs.writeFileSync(file, "package Motor { part Controller; }\n");
  git("add", "model.sysml");
  git("commit", "-m", "Initial");
  fs.writeFileSync(file, model);
  fs.writeFileSync(path.join(dir, "notes.txt"), "unrelated work");
  git("add", "notes.txt");
  const { code, server } = await listen(projectAt(dir));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.STUDIO_CHROMIUM_PATH || undefined,
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "ja-JP" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => {
    errors.push(d.message());
    d.dismiss();
  });
  page.setDefaultTimeout(8000);
  const shot = async (name) => {
    if (process.env.STUDIO_SCREENSHOTS)
      await page.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOTS, name + ".png") });
  };
  const menu = async (name, action) => {
    await page.locator('#menus [data-menu="' + name + '"]').click();
    await page.locator('#menu [data-act="' + action + '"]').click();
  };
  const click = (text) => page.getByRole("button", { name: text, exact: true }).click();
  const current = page.locator("dialog[open]");
  await page.exposeFunction("readTestFile", () => fs.readFileSync(file, "utf8"));
  await page.exposeFunction("writeTestFile", (data) => fs.writeFileSync(file, data, "utf8"));
  await page.addInitScript(() => {
    const handle = {
      kind: "file",
      name: "model.sysml",
      getFile: async () => new File([await window.readTestFile()], "model.sysml"),
      createWritable: async () => {
        let bytes;
        return {
          async write(data) {
            bytes = data;
          },
          async close() {
            await window.writeTestFile(bytes);
          },
          async abort() {},
        };
      },
    };
    window.showDirectoryPicker = async () => ({
      name: "Motor",
      kind: "directory",
      async *values() {
        yield handle;
      },
      async getFileHandle(name) {
        if (name !== handle.name) throw new DOMException("No such file", "NotFoundError");
        return handle;
      },
    });
  });
  await page.goto(pathToFileURL(path.resolve("index.html")).href);
  await page.locator("#work #outline table").waitFor();
  assert.equal(
    await page.locator("#stage,header [data-act=save],#tools [data-view-settings]").count(),
    0,
  );
  await menu("ファイル", "open");
  await page.locator('#outline tr:has-text("Controller")').first().waitFor();
  assert.equal(await page.locator("#stage").count(), 0);
  await shot("model-table");
  await menu("MCP", "mcpSetup");
  await current.locator("[data-root]").fill(dir);
  const config = () => current.locator("[data-config]").inputValue();
  const serverConfig = JSON.parse(await config()).mcpServers["sysml-studio"];
  assert.equal(serverConfig.command, "node");
  assert.equal(path.resolve(serverConfig.args[0]), path.resolve("bridge/mcp.cjs"));
  assert.deepEqual(serverConfig.args.slice(1), ["--project", dir]);
  await shot("mcp-settings");
  await current.locator("[data-write]").check();
  assert.equal(JSON.parse(await config()).mcpServers["sysml-studio"].args.at(-1), "--write");
  await current.locator("[data-format]").selectOption("toml");
  assert.match(await config(), /\[mcp_servers\.sysml-studio\]/);
  await current.locator("[data-help]").click();
  await current.locator("[data-filter]").fill("trace");
  assert.equal(await current.locator(".tool-list details:visible").count(), 1);
  await current.locator("[data-filter]").fill("unknown-command");
  assert(await current.locator("[data-empty]").isVisible());
  await current.locator("[data-filter]").clear();
  await current.locator(".tool-list details").first().locator("summary").click();
  await shot("mcp-tools");
  await current.locator("[data-setup]").click();
  assert.equal(await current.locator("[data-root]").inputValue(), dir);
  assert(await current.locator("[data-write]").isChecked());
  assert.match(await config(), /mcp_servers/);
  await current.locator("[data-dismiss]").click();
  await menu("Git", "gitStatus");
  await current.locator("[data-pair]").fill(code);
  await current.locator("[data-connect]").click();
  await page.locator(".git-branch,.integration-message.danger").first().waitFor();
  assert.equal(
    await page.locator(".integration-message.danger").count(),
    0,
    await current
      .locator(".integration-message")
      .allTextContents()
      .then((texts) => texts.join(" ")),
  );
  await current.locator("[data-git-diff]").click();
  await current.locator(".git-diff-add").first().waitFor();
  assert.match(await current.locator(".git-patch").innerText(), /Recorder/);
  await shot("git-diff");
  await click("コミット");
  await current.locator("tbody input").check();
  await current.locator("textarea").fill("動作モデルを追加");
  await click("内容を確認");
  assert.equal(git("log", "-1", "--format=%s"), "Initial");
  await click("ローカルコミットを作成");
  await current.locator(".git-success").waitFor();
  assert.equal(git("log", "-1", "--format=%s"), "動作モデルを追加");
  assert.equal(git("diff", "--cached", "--name-only"), "notes.txt");
  await click("履歴");
  await current.locator(".git-subject").first().waitFor();
  assert.match(await current.locator(".git-subject").first().innerText(), /動作モデル/);
  await current.getByRole("button", { name: "閉じる", exact: true }).click();
  await menu("MCP", "mcpCheck");
  await current
    .locator(".integration-info.good,.integration-message.danger")
    .first()
    .waitFor({ timeout: 22000 });
  assert.match(await current.innerText(), /ローカル接続・モデル検証 OK/);
  await shot("mcp-test");
  await current.locator("[data-dismiss]").click();
  await menu("表示", "graph");
  const settings = page.locator("#tools [data-act=add] + [data-view-settings]");
  for (const width of [1366, 1280, 1024, 740, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const visible = await settings.evaluate(
      (el) => el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right,
    );
    assert(visible, "View settings clipped at " + width);
  }
  await shot("view-toolbar");
  await settings.click();
  assert.equal(await current.locator("h2").innerText(), "自動生成ビュー設定");
  assert.equal(await page.locator("#general .view-options").count(), 0);
  await current.locator("[name=range]").selectOption("custom");
  await current.locator("[data-view-kind]").selectOption("element");
  await current.locator("[data-view-search]").fill("Recorder");
  await current.locator("[data-view-add]").click();
  await current.locator("button.primary").click();
  assert.match(await page.locator("#stage").innerText(), /Recorder/);
  await page.locator("#tools [data-act=undo]").click();
  assert.match(await page.locator("#stage").innerText(), /Controller/);
  await menu("追加", "view");
  await current.locator("[name=name]").fill("Review");
  await current.locator("[data-view-kind]").selectOption("metadata");
  await current.locator("[data-view-key]").selectOption({ label: "StatusInfo.status" });
  await current.locator("[data-view-value]").selectOption({ label: "open" });
  await current.locator("[data-view-add-matches]").click();
  await shot("view-picker");
  await current.locator("[data-view-kind]").selectOption("package");
  await current
    .locator(".view-pick-item")
    .filter({ hasText: "Diagnostics" })
    .locator("[data-view-add]")
    .click();
  await current.locator("button.primary").click();
  const diagram = await page.locator("#stage").innerText();
  assert.match(diagram, /Controller/);
  assert.match(diagram, /Recorder/);
  assert.doesNotMatch(diagram, /Backup/);
  await menu("ファイル", "save");
  await page.waitForFunction(
    () => document.querySelector("#saved").textContent === "フォルダーに保存済み",
  );
  assert.match(fs.readFileSync(file, "utf8"), /view .*Review/);
  await menu("ファイル", "open");
  await page.locator("#work #outline table").waitFor();
  await page.locator("#left .row").filter({ hasText: "Review" }).dblclick();
  const reopened = await page.locator("#stage").innerText();
  assert.match(reopened, /Controller/);
  assert.match(reopened, /Recorder/);
  assert.doesNotMatch(reopened, /Backup/);
  assert.deepEqual(errors, []);
});
