"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { JSDOM } = require("jsdom");
const { runGit } = require("../bridge/git.cjs");

const dir = path.join(__dirname, "..");
const root = "/Projects/Local SysML";
const next = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const pending = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { pending, resolve, reject };
}
function getStatus(files = [], changes = {}) {
  return {
    ok: true,
    root,
    branch: "main",
    head: "a".repeat(40),
    snapshot: "b".repeat(64),
    canCommit: files.some((row) => row.canCommit),
    files,
    ...changes,
  };
}
function file(path, changes = {}) {
  return {
    path,
    index: "",
    worktree: "M",
    staged: false,
    untracked: false,
    deleted: false,
    canCommit: true,
    blockedReason: null,
    ...changes,
  };
}
function app(t, action, request, project = root) {
  const w = new JSDOM(fs.readFileSync(path.join(dir, "index.html"), "utf8"), {
    url: "https://test.invalid/",
    runScripts: "outside-only",
  }).window;
  t.after(() => w.close());
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
  };
  assert.ok(w.document.querySelector('link[href="git-dialog.css"]'));
  const script = w.document.querySelector('script[src="git-dialog.js"]');
  assert.ok(script, "Git dialog script is loaded by the Studio page");
  w.eval(fs.readFileSync(path.join(dir, script.getAttribute("src")), "utf8"));
  const calls = [];
  const dialog = w.openGitDialog(
    action,
    (type, args = {}) => {
      const record = JSON.parse(JSON.stringify({ type, args }));
      calls.push(record);
      return request(record.type, record.args);
    },
    project,
  );
  const $ = (sel) => dialog.querySelector(sel);
  const $$ = (sel) => [...dialog.querySelectorAll(sel)];
  const btn = (text) => {
    const match = $$("button").find((b) => b.textContent === text);
    assert.ok(match, "no button: " + text);
    return match;
  };
  const fill = (sel, value) => {
    const node = $(sel);
    node.value = value;
    node.dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  return { w, dialog, calls, $, $$, btn, fill };
}

test("shows scoped local status and safe, paged single-file diff previews", async (t) => {
  const hostile = "models/<img src=x onerror=alert(1)>.sysml";
  const patch =
    "diff --git a/b b/b\n@@ -1 +1 @@\n-old\n+<script>alert(1)</script>\n" +
    Array(431).fill(" unchanged").join("\n");
  const { dialog, $, $$, btn, calls, fill } = app(t, "gitStatus", async (type, args) => {
    if (type === "gitStatus")
      return getStatus([
        file(hostile),
        file("staged.sysml", { index: "A", staged: true, canCommit: false }),
        file("blocked.sysml", {
          worktree: "!",
          canCommit: false,
          blockedReason: "リンク先のため対象外です。",
        }),
      ]);
    assert.equal(type, "gitDiff");
    assert.deepEqual(args, { paths: [hostile] });
    return { ok: true, paths: args.paths, diff: patch, truncated: true };
  });
  assert.match(dialog.textContent, /取得中/);
  await next();
  assert.equal($(".git-project code").textContent, root);
  assert.match($(".git-scope").textContent, /node_modules/);
  assert.match($(".git-note")?.textContent || dialog.textContent, /ステージ済み/);
  assert.match($(".git-branch").textContent, /main/);
  assert.match($(".git-feedback").textContent, /取得時刻/);
  assert.equal($$("tbody tr").length, 3);
  assert.equal($$("tbody [data-git-diff]")[2].disabled, true);
  assert.match($$("tbody tr")[2].textContent, /リンク先のため対象外/);
  fill('input[type="search"]', "<img");
  assert.equal($$("tbody tr").length, 1);
  assert.equal($$("tbody th code")[0].textContent, hostile);
  assert.equal($("img"), null);
  btn("表示").click();
  await next();
  assert.deepEqual(
    calls.map((c) => c.type),
    ["gitStatus", "gitDiff"],
  );
  assert.match($(".git-diff-add").textContent, /<script>/);
  assert.equal($(".git-diff-del").textContent.trim(), "-old");
  assert.equal($(".git-diff script"), null);
  assert.match($(".git-diff .git-note").textContent, /一部を省略/);
  assert.equal($$(".git-diff-line").length, 400);
  btn("次へ").click();
  assert.equal($$(".git-diff-line").length, 35);
});

test("requires an explicit commit confirmation and exact paths and message; preserves excluded stages", async (t) => {
  const pending = deferred();
  const { w, dialog, $, $$, btn, fill, calls } = app(t, "gitCommit", async (type) => {
    if (type === "gitStatus")
      return getStatus([
        file("first.sysml"),
        file("deleted.sysml", { worktree: "D", deleted: true }),
        file("staged.sysml", { index: "M", staged: true, canCommit: false }),
      ]);
    return pending.pending;
  });
  await next();
  assert.equal(btn("内容を確認").disabled, true);
  const checkboxes = $$("tbody input");
  assert.equal(checkboxes[2].disabled, true);
  assert.match($$("tbody tr")[2].textContent, /ステージ済みの変更を保持/);
  checkboxes[1].click();
  fill("textarea", "あ".repeat(5462));
  assert.equal(btn("内容を確認").disabled, true);
  const message = "状態モデルを変更\n補足: <img src=x>";
  fill("textarea", message);
  btn("内容を確認").click();
  assert.deepEqual(
    $$(".git-confirm li").map((li) => li.textContent),
    ["deleted.sysml"],
  );
  assert.equal($(".git-commit-message").textContent, message);
  assert.equal($("img"), null);
  assert.deepEqual(
    calls.map((c) => c.type),
    ["gitStatus"],
  );
  btn("選択に戻る").click();
  assert.equal($$("tbody input")[1].checked, true);
  assert.equal($("textarea").value, message);
  btn("内容を確認").click();
  const commit = btn("ローカルコミットを作成");
  commit.click();
  commit.click();
  btn("閉じる").click();
  const esc = new w.Event("cancel", { cancelable: true });
  assert.equal(dialog.dispatchEvent(esc), false);
  assert.equal(dialog.open, true);
  assert.deepEqual(calls.at(-1), {
    type: "gitCommit",
    args: {
      paths: ["deleted.sysml"],
      message,
      snapshot: "b".repeat(64),
    },
  });
  assert.deepEqual(
    calls.map((c) => c.type),
    ["gitStatus", "gitCommit"],
  );
  pending.resolve({
    ok: true,
    shortHash: "abc1234",
    paths: ["deleted.sysml"],
    indexWarning: "インデックス未同期",
  });
  await next();
  assert.match($(".git-success").textContent, /abc1234.*1 件/);
  assert.match($(".git-error").textContent, /インデックス未同期/);
  assert.equal($("input[type='checkbox']"), null);
  btn("再取得").click();
  await next();
  assert.equal($("textarea").value, "");
  assert.equal($$("tbody input")[1].checked, false);
});

test("a rejected commit requires fresh status rather than replaying stale paths", async (t) => {
  let statusCount = 0;
  const { $, btn, fill, calls } = app(t, "gitCommit", async (type) => {
    if (type === "gitCommit")
      throw Error("確認後にファイルが変わりました。変更一覧を再取得してください。");
    if (++statusCount === 2) return getStatus([file("changed.sysml")], { snapshot: "c".repeat(64) });
    return getStatus([file("original.sysml")]);
  });
  await next();
  $("tbody input").click();
  fill("textarea", "残すメッセージ");
  btn("内容を確認").click();
  btn("ローカルコミットを作成").click();
  await next();
  assert.match($(".git-error").textContent, /ファイルが変わりました/);
  assert.equal($(".git-confirm"), null);
  assert.equal($("tbody input"), null);
  btn("再取得").click();
  await next();
  assert.match($("tbody th").textContent, /changed.sysml/);
  assert.equal($("textarea").value, "残すメッセージ");
  assert.deepEqual(
    calls.map((c) => c.type),
    ["gitStatus", "gitCommit", "gitStatus"],
  );
  assert.equal(btn("内容を確認").disabled, true);
});

test("honors project-wide read-only state and discards a late status result after switching to history", async (t) => {
  const old = deferred();
  let statusCount = 0;
  const { $, btn, calls, dialog } = app(t, "gitStatus", async (type) => {
    if (type === "gitLog")
      return {
        ok: true,
        commits: [
          {
            hash: "d".repeat(40),
            shortHash: "ddddddd",
            author: "<script>x</script>",
            subject: "<img>日本語",
            date: "2026-12-17T17:00:00+09:00",
          },
        ],
      };
    if (++statusCount === 1) return old.pending;
    return getStatus([file("locked.sysml")], {
      canCommit: false,
      commitBlockedReason: "サブフォルダーを開いています。",
    });
  });
  btn("履歴").click();
  await next();
  assert.equal($(".git-subject").textContent, "<img>日本語");
  assert.equal($(".git-history bdi").textContent, "<script>x</script>");
  assert.equal($("script"), null);
  assert.equal($("time").dateTime, "2026-12-17T17:00:00+09:00");
  old.resolve(getStatus([file("old.sysml")]));
  await next();
  assert.equal($("tbody"), null);
  assert.match(dialog.textContent, /Git \/ 履歴/);
  btn("コミット").click();
  await next();
  assert.match($(".git-note").textContent, /サブフォルダー/);
  assert.equal($("tbody input").disabled, true);
  assert.equal($("textarea"), null);
  assert.deepEqual(calls[1], { type: "gitLog", args: { limit: 20 } });
});

test("can search a large file list and ignores an older diff response", async (t) => {
  const old = deferred();
  const { $, $$, btn, fill } = app(t, "gitStatus", async (type, args) => {
    if (type === "gitStatus")
      return getStatus(Array.from({ length: 120 }, (_, i) => file("parts/item-" + i + ".sysml")));
    if (args.paths[0].endsWith("-0.sysml")) return old.pending;
    return { ok: true, paths: args.paths, diff: "+newer\n", truncated: false };
  });
  await next();
  assert.equal($$("tbody tr").length, 50);
  $$("tbody button")[0].click();
  $$("tbody button")[1].click();
  await next();
  assert.match($(".git-patch").textContent, /newer/);
  old.resolve({ ok: true, paths: ["parts/item-0.sysml"], diff: "+old late\n", truncated: false });
  await next();
  assert.doesNotMatch($(".git-patch").textContent, /old late/);
  btn("次へ").click();
  assert.match($("tbody tr").textContent, /item-50.sysml/);
  fill("input[type='search']", "item-119.");
  assert.equal($$("tbody tr").length, 1);
  assert.match($("tbody tr").textContent, /item-119.sysml/);
});

test("the page dialog can preview and commit one real local SysML change via the Git backend", async (t) => {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-git-dialog-")));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-C", temp, "-c", "core.hooksPath=" + os.devNull, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: os.devNull,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
    }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Studio Tester");
  git("config", "user.email", "studio@example.test");
  fs.writeFileSync(path.join(temp, "one.sysml"), "package Base;\n");
  fs.writeFileSync(path.join(temp, "two.sysml"), "package Kept;\n");
  git("add", ".");
  git("commit", "-m", "baseline");
  fs.writeFileSync(path.join(temp, "one.sysml"), "package Updated;\n");
  fs.writeFileSync(path.join(temp, "two.sysml"), "package Staged;\n");
  git("add", "two.sysml");

  const operations = [];
  const { $, $$, btn, fill } = app(
    t,
    "gitCommit",
    async (type, args) => {
      const operation = runGit(temp, type.slice(3).toLowerCase(), args);
      operations.push(operation);
      const result = await operation;
      if (!result.ok) throw Error(result.error);
      return result;
    },
    temp,
  );
  await operations[0];
  await next();
  assert.equal($(".git-project code").textContent, temp);
  assert.equal($$("tbody input")[1].disabled, true);
  $$("tbody button")[0].click();
  await operations[1];
  await next();
  assert.match($(".git-diff-add").textContent, /Updated/);
  $$("tbody input")[0].click();
  fill("textarea", "モデルを変更");
  btn("内容を確認").click();
  btn("ローカルコミットを作成").click();
  await operations[2];
  await next();
  assert.match($(".git-success").textContent, /作成しました/);
  assert.equal(git("log", "-1", "--format=%s"), "モデルを変更");
  assert.equal(git("show", "HEAD:one.sysml"), "package Updated;");
  assert.equal(git("show", "HEAD:two.sysml"), "package Kept;");
  assert.equal(git("show", ":two.sysml"), "package Staged;");
});
