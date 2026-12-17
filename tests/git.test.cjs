"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { runGit } = require("../bridge/git.cjs");

function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, "-c", "core.hooksPath=" + os.devNull, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: os.devNull,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function repo(t, name = "project") {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-git-test-")));
  t.after(() => fs.rmSync(tmp, { force: true, recursive: true }));
  const cwd = path.join(tmp, name);
  fs.mkdirSync(cwd);
  git(cwd, "init", "-b", "main");
  git(cwd, "config", "user.name", "Studio Tester");
  git(cwd, "config", "user.email", "studio@example.test");
  return { tmp, cwd };
}
function write(cwd, file, content) {
  const dest = path.join(cwd, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content);
}
function base(cwd, files) {
  for (const [f, text] of Object.entries(files)) write(cwd, f, text);
  git(cwd, "add", ".");
  git(cwd, "commit", "-m", "base");
}
async function ok(cwd, action, args) {
  const answer = await runGit(cwd, action, args);
  assert.equal(answer.ok, true, JSON.stringify(answer));
  return answer;
}

test("scopes literal file paths and commits new/modified/deleted files without disturbing the index", async (t) => {
  const { cwd } = repo(t);
  base(cwd, {
    "models/既存.sysml": "old\n",
    "gone.sysml": "delete\n",
    "same.sysml": "original\n",
    "ignored.txt": "original\n",
    "other_Conventions.md": "avoid\n",
  });
  write(cwd, "models/既存.sysml", "new\n");
  write(cwd, "-new model.sysml", "new model\n");
  write(cwd, "project_Conventions.md", "rule\n");
  write(cwd, "ignored.txt", "unrelated staged\n");
  write(cwd, "same.sysml", "staged in scope but unselected\n");
  write(cwd, "other_Conventions.md", "modified unrelated conventions\n");
  write(cwd, "nested/not-root_Conventions.md", "unrelated nested conventions\n");
  write(cwd, "node_modules/hidden.sysml", "excluded\n");
  write(cwd, ".gitignore", "skip.sysml\n");
  write(cwd, "skip.sysml", "ignored\n");
  git(cwd, "add", "ignored.txt", "same.sysml");
  fs.unlinkSync(path.join(cwd, "gone.sysml"));

  const status = await ok(cwd, "status");
  assert.equal(status.branch, "main");
  assert.equal(status.canCommit, true);
  assert.deepEqual(
    status.files.map((r) => r.path),
    ["-new model.sysml", "gone.sysml", "models/既存.sysml", "project_Conventions.md", "same.sysml"],
  );
  assert.equal(status.files.find((r) => r.path === "gone.sysml").deleted, true);
  assert.equal(status.files.find((r) => r.path === "-new model.sysml").untracked, true);
  assert.equal(status.files.find((r) => r.path === "same.sysml").canCommit, false);

  const selected = ["-new model.sysml", "gone.sysml", "models/既存.sysml"];
  const preview = await ok(cwd, "diff", { paths: selected });
  assert.match(preview.diff, /diff --git "a\/-new model\.sysml" "b\/-new model\.sysml"/);
  assert.match(preview.diff, /^-delete$/m);
  assert.match(preview.diff, /^\+new$/m);
  assert.doesNotMatch(preview.diff, /unrelated staged|rule/);
  const blocked = await runGit(cwd, "commit", {
    paths: ["models/既存.sysml", "same.sysml"],
    message: "must not mix",
    snapshot: status.snapshot,
  });
  assert.equal(blocked.code, "path_blocked");

  const commit = await ok(cwd, "commit", {
    paths: selected,
    message: "selected files",
    snapshot: status.snapshot,
  });
  assert.equal(commit.hash, git(cwd, "rev-parse", "HEAD"));
  assert.deepEqual(commit.paths, selected);
  assert.equal(git(cwd, "diff", "--name-only", "--cached"), "ignored.txt\nsame.sysml");
  assert.equal(git(cwd, "show", ":ignored.txt"), "unrelated staged");
  assert.equal(git(cwd, "show", ":same.sysml"), "staged in scope but unselected");
  assert.equal(git(cwd, "show", "HEAD:same.sysml"), "original");
  assert.equal(
    git(cwd, "diff", "--name-only", "HEAD^", "HEAD"),
    '-new model.sysml\ngone.sysml\n"models/\\346\\227\\242\\345\\255\\230.sysml"',
  );
  assert.equal((await ok(cwd, "log")).commits[0].subject, "selected files");
  assert.equal((await ok(cwd, "log", { limit: 1 })).commits.length, 1);
});

test("unborn branch and root conventions, including literal brackets and an empty new file", async (t) => {
  const { cwd } = repo(t, "scope [one]");
  write(cwd, "[x].sysml", "");
  write(cwd, "scope [one]_Conventions.md", "rule\n");
  const status = await ok(cwd, "status");
  assert.equal(status.head, null);
  assert.equal((await ok(cwd, "log")).commits.length, 0);
  assert.deepEqual(
    status.files.map((r) => r.path),
    ["[x].sysml", "scope [one]_Conventions.md"],
  );
  const result = await ok(cwd, "commit", {
    paths: ["[x].sysml", "scope [one]_Conventions.md"],
    message: "init",
    snapshot: status.snapshot,
  });
  assert.equal(git(cwd, "show", "HEAD:[x].sysml"), "");
  assert.equal(git(cwd, "show", "HEAD:scope [one]_Conventions.md"), "rule");
  assert.equal(git(cwd, "rev-parse", "HEAD"), result.hash);
  assert.deepEqual((await ok(cwd, "status")).files, []);
});

test("subfolder status, diff and history are scoped and read-only", async (t) => {
  const { cwd } = repo(t);
  const project = path.join(cwd, "A[b]");
  base(cwd, {
    "A[b]/scope.sysml": "inside\n",
    "A[b]/A[b]_Conventions.md": "notes\n",
    "alternate.scope.sysml": "outside\n",
    "Ab/scope.sysml": "other folder\n",
  });
  write(cwd, "Ab/scope.sysml", "outside history\n");
  git(cwd, "add", ".");
  git(cwd, "commit", "-m", "outside only");
  write(cwd, "A[b]/scope.sysml", "changed inside\n");
  write(cwd, "A[b]/A[b]_Conventions.md", "changed notes\n");
  write(cwd, "alternate.scope.sysml", "outside work tree\n");
  const status = await ok(project, "status");
  assert.deepEqual(
    status.files.map((r) => r.path),
    ["A[b]_Conventions.md", "scope.sysml"],
  );
  assert.equal(status.canCommit, false);
  const patch = await ok(project, "diff", { paths: ["scope.sysml", "A[b]_Conventions.md"] });
  assert.match(patch.diff, /changed inside/);
  assert.doesNotMatch(patch.diff, /outside/);
  assert.deepEqual(
    (await ok(project, "log")).commits.map((c) => c.subject),
    ["base"],
  );
  assert.equal(
    (
      await runGit(project, "commit", {
        paths: ["scope.sysml"],
        snapshot: status.snapshot,
        message: "no",
      })
    ).code,
    "commit_blocked",
  );
});

test("stale snapshots, changed indexes, busy locks and invalid paths cannot change HEAD", async (t) => {
  const { cwd } = repo(t);
  base(cwd, { "source.sysml": "base\n", "other.txt": "not in scope\n" });
  write(cwd, "source.sysml", "first\n");
  const previousHead = git(cwd, "rev-parse", "HEAD");
  const initial = await ok(cwd, "status");
  write(cwd, "source.sysml", "second\n");
  const request = { paths: ["source.sysml"], message: "cannot commit", snapshot: initial.snapshot };
  assert.equal((await runGit(cwd, "commit", request)).code, "stale_snapshot");
  for (const unsafe of [
    "../source.sysml",
    "other.txt",
    "dir\\source.sysml",
    "/source.sysml",
    "node_modules/x.sysml",
    ":(glob)*.sysml",
  ]) {
    assert.equal((await runGit(cwd, "diff", { paths: [unsafe] })).code, "bad_paths", unsafe);
  }
  assert.equal((await runGit(cwd, "pull", {})).code, "unknown_action");
  assert.equal(
    (await runGit(cwd, "commit", { ...request, snapshot: "0".repeat(64) })).code,
    "stale_snapshot",
  );
  const updated = await ok(cwd, "status");
  write(cwd, "other.txt", "staged since snapshot\n");
  git(cwd, "add", "other.txt");
  assert.equal(
    (await runGit(cwd, "commit", { ...request, snapshot: updated.snapshot })).code,
    "stale_snapshot",
  );
  const lock = path.join(cwd, ".git", "index.lock");
  fs.writeFileSync(lock, "other operation");
  assert.equal((await runGit(cwd, "commit", request)).code, "git_busy");
  assert.equal(fs.readFileSync(lock, "utf8"), "other operation");
  assert.equal(previousHead, git(cwd, "rev-parse", "HEAD"));
});

test("hooks, clean filters, and external diff programs do not run", async (t) => {
  const { cwd, tmp } = repo(t);
  base(cwd, { "safe.sysml": "base\n", "filter.sysml": "base\n" });
  const marker = path.join(tmp, "ran");
  const script = ["#!/bin/sh", "printf used > " + JSON.stringify(marker), "cat"].join("\n");
  for (const name of ["pre-commit", "reference-transaction", "post-commit"]) {
    write(cwd, ".git/hooks/" + name, script);
    fs.chmodSync(path.join(cwd, ".git/hooks", name), 0o755);
  }
  git(cwd, "config", "filter.studio.clean", "sh -c " + JSON.stringify(script.split("\n")[1]));
  git(cwd, "config", "diff.studio.command", "sh -c " + JSON.stringify(script.split("\n")[1]));
  git(cwd, "config", "diff.studio.textconv", "sh -c " + JSON.stringify(script.split("\n")[1]));
  write(cwd, ".gitattributes", "filter.sysml filter=studio\nsafe.sysml diff=studio\n");
  write(cwd, "filter.sysml", "filtered content\n");
  write(cwd, "safe.sysml", "safe change\n");
  const status = await ok(cwd, "status");
  assert.equal(status.files.find((r) => r.path === "filter.sysml").canCommit, false);
  assert.equal((await runGit(cwd, "diff", { paths: ["filter.sysml"] })).code, "unsafe_path");
  assert.match((await ok(cwd, "diff", { paths: ["safe.sysml"] })).diff, /safe change/);
  assert.equal(status.canCommit, false);
  assert.match(status.commitBlockedReason, /フック/);
  assert.equal(
    (await runGit(cwd, "commit", { paths: ["safe.sysml"], snapshot: status.snapshot, message: "safe" }))
      .code,
    "commit_blocked",
  );
  assert.equal(fs.existsSync(marker), false);
  assert.equal(git(cwd, "show", "HEAD:filter.sysml"), "base");
});

test(
  "does not follow symlinks or accept an external Git control file",
  { skip: process.platform === "win32" },
  async (t) => {
    const { cwd, tmp } = repo(t);
    base(cwd, { "safe.sysml": "base\n", "deep/local.sysml": "base\n" });
    write(tmp, "outside.sysml", "outside secret\n");
    fs.unlinkSync(path.join(cwd, "safe.sysml"));
    fs.symlinkSync(path.join(tmp, "outside.sysml"), path.join(cwd, "safe.sysml"));
    fs.rmSync(path.join(cwd, "deep"), { recursive: true });
    fs.symlinkSync(tmp, path.join(cwd, "deep"));
    const status = await ok(cwd, "status");
    assert.equal(status.canCommit, false);
    assert.equal((await runGit(cwd, "diff", { paths: ["safe.sysml"] })).code, "unsafe_path");
    assert.equal((await runGit(cwd, "diff", { paths: ["deep/local.sysml"] })).code, "unsafe_path");
    write(tmp, "linked/.git", "gitdir: " + path.join(cwd, ".git") + "\n");
    assert.equal((await runGit(path.join(tmp, "linked"), "status")).code, "unsafe_repository");
    git(cwd, "config", "include.path", path.join(tmp, "external-config"));
    assert.equal((await runGit(cwd, "status")).code, "unsafe_repository");
  },
);

test("selection cannot replace a directory that contains an unselected tracked or staged file", async (t) => {
  const { cwd } = repo(t);
  base(cwd, { "collision.sysml/keep.txt": "preserve\n", "source.sysml": "source\n" });
  write(cwd, "collision.sysml/keep.txt", "preserve the index, too\n");
  git(cwd, "add", "collision.sysml/keep.txt");
  const before = git(cwd, "rev-parse", "HEAD");
  fs.rmSync(path.join(cwd, "collision.sysml"), { recursive: true });
  write(cwd, "collision.sysml", "new file\n");
  const status = await ok(cwd, "status");
  assert.equal(status.files.find((row) => row.path === "collision.sysml").untracked, true);
  const result = await runGit(cwd, "commit", {
    paths: ["collision.sysml"],
    snapshot: status.snapshot,
    message: "must not displace directory",
  });
  assert.equal(result.ok, false);
  assert.equal(git(cwd, "rev-parse", "HEAD"), before);
  assert.equal(git(cwd, "show", ":collision.sysml/keep.txt"), "preserve the index, too");
  assert.equal(git(cwd, "show", "HEAD:collision.sysml/keep.txt"), "preserve");
});

test("repositories with signing or custom hooks remain read-only", async (t) => {
  const { cwd } = repo(t);
  base(cwd, { "model.sysml": "base\n" });
  write(cwd, "model.sysml", "updated\n");
  git(cwd, "config", "commit.gpgsign", "true");
  let status = await ok(cwd, "status");
  assert.equal(status.canCommit, false);
  assert.match(status.commitBlockedReason, /署名/);
  git(cwd, "config", "commit.gpgsign", "false");
  git(cwd, "config", "core.hooksPath", ".local-hooks");
  status = await ok(cwd, "status");
  assert.equal(status.canCommit, false);
  assert.match(status.commitBlockedReason, /フック/);
  assert.equal(git(cwd, "show", "HEAD:model.sysml"), "base");
});
