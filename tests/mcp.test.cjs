"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { parseArgs, projectAt, readProject, saveChanges } = require("../bridge/project.cjs");
const { checkMcp } = require("../bridge/check.cjs");
const { commands, operationDescriptions } = require("../bridge/commands.cjs");

const source =
  "package Motor { part Controller; requirement <'R-01'> Running; satisfy Running by Controller; }\n";
const helper = "// This file must remain byte-for-byte identical.\r\npackage Extra { part Def; }\r\n";
function setup(t, main = source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-mcp-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = projectAt(dir);
  const write = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  const read = (name) => fs.readFileSync(path.join(dir, name), "utf8");
  const nested = "補助/extra.sysml";
  fs.mkdirSync(path.join(dir, "補助"));
  write("model.sysml", main);
  write(nested, helper);
  write("unrelated.txt", "unrelated");
  write(project.name + "_Conventions.md", "# Manual\n");
  return { dir, read, write, project, nested };
}
async function connect(t, dir, write = false) {
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [require.resolve("../bridge/mcp.cjs"), "--project", dir, ...(write ? ["--write"] : [])],
    stderr: "pipe",
  });
  const errors = [];
  transport.stderr.on("data", (x) => errors.push(x.toString()));
  t.after(async () => {
    await client.close();
    assert.deepEqual(errors, []);
  });
  await client.connect(transport);
  const call = (name, args = {}) => client.callTool({ name: "sysml_" + name, arguments: args });
  const ok = async (...args) => {
    const result = await call(...args);
    assert(!result.isError, result.content[0].text);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    return result.structuredContent;
  };
  const fails = async (name, args, pattern) => {
    const r = await call(name, args);
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, pattern);
  };
  return { client, call, ok, fails };
}

test("actual MCP stdio entrypoint is read-only by default and supports discovery, structured results, resources and prompts", async (t) => {
  const { dir, read, project } = setup(t);
  const { client, ok, fails } = await connect(t, dir);
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  assert.equal(names.length, 11);
  assert(tools.every((t) => t.annotations.readOnlyHint && !t.annotations.openWorldHint));
  assert(names.includes("sysml_preview_changes"));
  assert(!names.includes("sysml_apply_changes"));
  const catalog = fs.readFileSync("integrations.js", "utf8");
  for (const name of [...names, ...commands.map((c) => c.name)])
    assert(catalog.includes('"' + name + '"'), name);
  assert.equal(Object.keys(operationDescriptions).length, 16);
  const a = await ok("overview", { kind: "package" });
  assert.equal(a.mode, "read-only");
  assert.equal(a.counts.file, 2);
  assert.equal(a.counts.element, 3);
  assert.equal(a.revision, readProject(project).revision);
  assert.equal((await ok("trace", { coverage: "missing_verify" })).page.total, 1);
  const { resources } = await client.listResources();
  assert.equal(resources.length, 2);
  const response = await client.readResource({ uri: "sysml://project/overview" });
  assert.equal(JSON.parse(response.contents[0].text).projectName, project.name);
  const prompts = await client.listPrompts();
  assert.equal(prompts.prompts.length, 2);
  assert.match(
    (await client.getPrompt({ name: "plan_changes", arguments: { goal: "Review model" } })).messages[0]
      .content.text,
    /Stop at the preview/,
  );
  const id = a.records.find((r) => r.name === "Motor").id;
  const draft = {
    expectedRevision: a.revision,
    changes: [{ op: "element.create", parentId: id, type: "part", name: "New" }],
  };
  const preview = await ok("preview_changes", draft);
  assert.match(preview.diff, /\+.*'New'/);
  assert.equal(preview.dryRun, true);
  await fails("preview_changes", { ...draft, dryRun: false }, /dryRun|Unrecognized/);
  await fails("overview", { path: "model.sysml" }, /path|Unrecognized/);
  assert.equal(read("model.sysml"), source);
  const check = await checkMcp(project);
  assert.deepEqual(check.tools, names);
  assert.equal(check.mode, "read-only");
});
test("MCP approved-mode writes require a matching preview, survive disk reload and preserve untouched files", async (t) => {
  const { dir, project, read, nested } = setup(t);
  const { client, ok, fails } = await connect(t, dir, true);
  const tool = (await client.listTools()).tools.find((t) => t.name === "sysml_apply_changes");
  assert(tool && !tool.annotations.readOnlyHint && tool.annotations.destructiveHint);
  const first = await ok("search", { type: "requirement" });
  const req = first.records[0];
  const args = {
    expectedRevision: first.revision,
    changes: [
      {
        op: "element.create",
        parentId: req.packageId,
        alias: "test",
        type: "verification",
        name: "動作確認",
      },
      { op: "relation.create", alias: "link", type: "verify", fromId: "$test", toId: req.id },
      { op: "metadata.set", id: "$test", key: "priority", value: "high" },
      {
        op: "view.create",
        alias: "view",
        parentId: req.packageId,
        name: "Review",
        targetIds: ["$test", req.id],
      },
    ],
  };
  await fails("apply_changes", { ...args, dryRun: false }, /previewHash/);
  const preview = await ok("apply_changes", args);
  assert.equal(read("model.sysml"), source);
  assert.deepEqual(preview.paths, ["model.sysml"]);
  assert.match(preview.diff, /動作確認/);
  const apply = { ...args, dryRun: false, previewHash: preview.previewHash };
  await fails("apply_changes", { ...apply, changes: args.changes.slice(0, 2) }, /previewHash/);
  const saved = await ok("apply_changes", apply);
  assert.equal(saved.revision, preview.nextRevision);
  assert.equal(saved.previousRevision, first.revision);
  assert.equal(saved.dryRun, false);
  assert.equal(saved.aliases.test, preview.aliases.test);
  assert.equal(read(nested), helper);
  assert.equal(read("unrelated.txt"), "unrelated");
  assert.equal(read(project.name + "_Conventions.md"), "# Manual\n");
  assert.equal((await ok("validate")).valid, true);
  assert.equal((await ok("trace")).coverageCounts.complete, 1);
  assert.equal((await ok("view_contents", { viewId: saved.aliases.view })).elementCount, 2);
  assert.equal((await ok("get_record", { id: saved.aliases.link })).record.type, "verify");
  assert.equal((await ok("metadata", { elementId: saved.aliases.test })).fields[0].value, "high");
  await fails("apply_changes", apply, /Stale/);
  const second = await connect(t, dir);
  assert.equal((await second.ok("search", { query: "動作確認" })).records[0].id, saved.aliases.test);
  assert(!fs.readdirSync(dir).some((s) => s.endsWith(".tmp") || s.endsWith(".lock")));
});
test("previews are paginated; changing any project source invalidates a prior plan", async (t) => {
  const { dir, read, write, nested } = setup(t);
  const { ok, fails } = await connect(t, dir, true);
  const { records, revision } = await ok("search", { query: "Controller", kind: "element" });
  const args = {
    expectedRevision: revision,
    changes: [{ op: "element.update", id: records[0].id, patch: { doc: "走".repeat(20000) } }],
  };
  const preview = await ok("apply_changes", args);
  assert.equal(preview.nextOffset, 16000);
  const { previewHash } = preview;
  const last = await ok("preview_diff", { previewHash, offset: preview.nextOffset });
  assert.equal(last.nextOffset, null);
  assert.match(last.diff, /走/);
  write(nested, "package Extra { part ManualEdit; }");
  await fails("preview_diff", { previewHash, offset: 0 }, /changed/);
  await fails("apply_changes", { ...args, previewHash, dryRun: false }, /Stale/);
  assert.equal(read("model.sysml"), source);
});
test("syntax errors are returned as model diagnostics instead of blocking discovery", async (t) => {
  const { dir } = setup(t, "package Broken { part ; }");
  const { ok, fails } = await connect(t, dir);
  const validation = await ok("validate");
  assert.equal(validation.valid, false);
  assert.match(validation.diagnostics[0], /行目/);
  const inventory = await ok("overview", { kind: "file" });
  assert.equal(inventory.modelAvailable, false);
  assert.equal(inventory.counts, undefined);
  assert.equal(inventory.page.total, 2);
  const sourceOf = async (name) =>
    ok("read_source", { fileId: inventory.records.find((r) => r.name === name).id });
  assert.equal((await sourceOf("model.sysml")).source, "package Broken { part ; }");
  assert.equal((await sourceOf("extra.sysml")).source, helper);
  assert.equal((await ok("edit_help")).modelAvailable, false);
  await fails("search", {}, /行目/);
  await fails(
    "preview_changes",
    {
      expectedRevision: inventory.revision,
      changes: [{ op: "element.create", parentId: "id", type: "part", name: "Test" }],
    },
    /行目/,
  );
});
test("project roots and edits are bounded to selected existing Studio files", (t) => {
  const { project, dir, read } = setup(t);
  assert.throws(() => parseArgs(["--project", "relative"]), /絶対パス/);
  assert.throws(() => parseArgs(["--project", dir, "--write"]), /書式/);
  assert.throws(() => parseArgs(["--project", dir, "--extra"], true), /書式/);
  const base = readProject(project);
  const bad = structuredClone(base.tree);
  bad.files.set(project.name + "_Conventions.md", "no");
  assert.throws(() => saveChanges(project, base, bad), /既存の/);
  const extra = structuredClone(base.tree);
  extra.files.set("new.sysml", "package P {}");
  assert.throws(() => saveChanges(project, base, extra), /変更できません/);
  const badPath = structuredClone(base.tree);
  badPath.files.delete("model.sysml");
  badPath.files.set("../other.sysml", "package P {}");
  assert.throws(() => saveChanges(project, base, badPath), /新規作成/);
  assert.equal(read("model.sysml"), source);
  if (process.platform !== "win32") {
    fs.symlinkSync("model.sysml", path.join(dir, "redirect.sysml"));
    assert.throws(() => readProject(project), /リンク/);
  }
});
test("multi-file save rolls back prior replacements on a late write failure", (t) => {
  const { project, dir, read, nested } = setup(t);
  const base = readProject(project);
  const target = structuredClone(base.tree);
  for (const [p, text] of target.files) if (p.endsWith(".sysml")) target.files.set(p, text + "\n");
  const rename = fs.renameSync;
  let count = 0;
  t.mock.method(fs, "renameSync", (...args) => {
    if (++count === 2) throw Error("simulated write failure");
    return rename(...args);
  });
  assert.throws(() => saveChanges(project, base, target), /simulated/);
  assert.equal(count, 3);
  assert.equal(read("model.sysml"), source);
  assert.equal(read(nested), helper);
  assert(
    !fs.readdirSync(dir, { recursive: true }).some((s) => s.endsWith(".tmp") || s.endsWith(".lock")),
  );
});
