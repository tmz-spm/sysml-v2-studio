"use strict";

const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const EXCLUDED = [".git", ".svn", ".hg", "node_modules"];
const MAX_OUTPUT = 32 * 1024 * 1024;
const MAX_FILE = 4 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const MAX_DIFF = 512 * 1024;
const VALID_MODE = /^(100644|100755)$/;
const OID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const snapshotKey = crypto.randomBytes(32);
class GitError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const fail = (code, message) => {
  throw new GitError(code, message);
};
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const decode = (b) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b);
const nul = (b) => b.toString("utf8").split("\0").slice(0, -1);
const env = () => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      [
        "PATH",
        "PATHEXT",
        "SYSTEMROOT",
        "WINDIR",
        "HOME",
        "USERPROFILE",
        "HOMEDRIVE",
        "HOMEPATH",
        "TMPDIR",
        "TMP",
        "TEMP",
      ].includes(k.toUpperCase()),
    ),
  ),
  LC_ALL: "C",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_ATTR_NOSYSTEM: "1",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  GIT_NO_LAZY_FETCH: "1",
  GIT_NO_REPLACE_OBJECTS: "1",
  GIT_LITERAL_PATHSPECS: "0",
  GIT_PROTOCOL_FROM_USER: "0",
  GIT_ALLOW_PROTOCOL: "",
});
function git(ctx, args, options = {}) {
  const { cwd = ctx?.repo, index, input, allow = [0], global = false } = options;
  const e = env();
  if (global) delete e.GIT_CONFIG_GLOBAL;
  if (index) e.GIT_INDEX_FILE = index;
  const configs = [
    "-c",
    "core.hooksPath=" + os.devNull,
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.untrackedCache=false",
    "-c",
    "core.splitIndex=false",
    "-c",
    "core.quotePath=false",
    "-c",
    "core.excludesFile=" + os.devNull,
    "-c",
    "core.attributesFile=" + os.devNull,
    "-c",
    "core.sparseCheckout=false",
    "-c",
    "index.sparse=false",
    "-c",
    "commit.gpgSign=false",
    "-c",
    "color.ui=false",
    "-c",
    "maintenance.auto=false",
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(
      "git",
      [
        "--no-pager",
        ...configs,
        ...(ctx ? ["--git-dir=" + ctx.dot, "--work-tree=" + ctx.repo] : []),
        ...args,
      ],
      { cwd, env: e, shell: false, windowsHide: true },
    );
    const chunks = [];
    let size = 0,
      interrupted = false;
    function stop() {
      interrupted = true;
      child.kill();
    }
    const timer = setTimeout(stop, 15000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(
        new GitError(
          err.code === "ENOENT" ? "git_unavailable" : "git_failed",
          err.code === "ENOENT"
            ? "Git が見つかりません。Git をインストールしてください。"
            : "Git を起動できませんでした。",
        ),
      );
    });
    child.stdout.on("data", (b) => {
      size += b.length;
      if (size > MAX_OUTPUT) stop();
      else chunks.push(b);
    });
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (interrupted)
        reject(new GitError("git_limit", "Git の処理が時間またはデータ量の上限に達しました。"));
      else if (!allow.includes(code))
        reject(
          new GitError(
            "git_failed",
            "Git の処理に失敗しました。リポジトリの状態と権限を確認してください。",
          ),
        );
      else resolve({ data: Buffer.concat(chunks), code });
    });
  });
}
async function stat(p) {
  try {
    return await fs.lstat(p);
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return null;
    throw e;
  }
}
function unsafeRepo() {
  fail(
    "unsafe_repository",
    "この Git リポジトリの構成はローカル連携に対応していません（リンク、別管理領域、または外部設定）。",
  );
}
function safePart(part) {
  return (
    part.length > 0 &&
    part.length <= 255 &&
    part !== "." &&
    part !== ".." &&
    !EXCLUDED.includes(part.toLowerCase()) &&
    !/[<>:"\\|?*\x00-\x1f\x7f\ufffd]|[. ]$/.test(part) &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part) &&
    !/^(?:\.git[ .]|git~[0-9]+(?:\.|$))/i.test(part)
  );
}
function inScope(ctx, p) {
  return (
    typeof p === "string" &&
    p.length <= 4096 &&
    p.split("/").every(safePart) &&
    (p.endsWith(".sysml") || p === ctx.convention)
  );
}
function literal(name) {
  return ":(top,literal)" + name;
}
function globEscape(s) {
  return s.replace(/[\[\]\\*?]/g, "\\$&");
}
function pathspec(ctx) {
  const p = globEscape(ctx.prefix);
  return [
    ":(top,glob)" + p + "**/*.sysml",
    literal(ctx.prefix + ctx.convention),
    ...EXCLUDED.map((d) => ":(top,exclude,icase,glob)" + p + "**/" + d + "/**"),
  ];
}
async function metadataTree(dir, depth = 0, state = { count: 0 }) {
  if (depth > 32) unsafeRepo();
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    if (++state.count > 200000) unsafeRepo();
    if (item.isDirectory()) await metadataTree(path.join(dir, item.name), depth + 1, state);
    else if (!item.isFile() || item.name.endsWith(".promisor")) unsafeRepo();
  }
}
async function readLocalConfig(ctx) {
  const p = path.join(ctx.dot, "config");
  const st = await stat(p);
  if (!st?.isFile() || st.nlink !== 1 || st.size > MAX_FILE) unsafeRepo();
  const { data } = await git(null, ["config", "--file", p, "--no-includes", "--null", "--list"], {
    cwd: ctx.repo,
  });
  const conf = new Map(
    nul(data).map((row) => {
      const i = row.indexOf("\n");
      return i === -1 ? [row.toLowerCase(), "true"] : [row.slice(0, i).toLowerCase(), row.slice(i + 1)];
    }),
  );
  for (const key of conf.keys()) {
    if (
      /^(?:include(?:if)?\.|core\.(?:worktree|bare|fsmonitor|attributesfile)$|extensions\.(?!objectformat$)|remote\..*\.promisor$)/.test(
        key,
      )
    ) {
      if (["core.bare", "core.fsmonitor"].includes(key) && /^(?:false|no|off|0)$/i.test(conf.get(key)))
        continue;
      unsafeRepo();
    }
  }
  return conf;
}
async function findRepo(root) {
  if (typeof root !== "string" || !path.isAbsolute(root) || !(await stat(root))?.isDirectory())
    fail("bad_root", "Studio のプロジェクトフォルダーを開いてください。");
  if ((await fs.realpath(root)) !== root)
    fail("bad_root", "リンクを経由するプロジェクトフォルダーには対応していません。");
  let repo = root;
  for (;;) {
    const dot = path.join(repo, ".git");
    const st = await stat(dot);
    if (st) {
      if (!st.isDirectory()) unsafeRepo();
      const prefix = path.relative(repo, root).split(path.sep).join("/");
      if (prefix && !prefix.split("/").every(safePart)) unsafeRepo();
      const ctx = {
        root,
        repo,
        dot,
        prefix: prefix ? prefix + "/" : "",
        convention: path.basename(root) + "_Conventions.md",
      };
      for (const name of [
        "commondir",
        "gitdir",
        "config.worktree",
        "objects/info/alternates",
        "objects/info/http-alternates",
        "shallow",
      ]) {
        if (await stat(path.join(dot, name))) unsafeRepo();
      }
      for (const name of [
        "HEAD",
        "index",
        "packed-refs",
        "info/exclude",
        "info/attributes",
        "logs/HEAD",
        "hooks",
      ]) {
        const meta = await stat(path.join(dot, name));
        if (meta && (name === "hooks" ? !meta.isDirectory() : !meta.isFile() || meta.nlink !== 1))
          unsafeRepo();
      }
      for (const name of ["objects", "refs", "info", "logs"]) {
        const dir = path.join(dot, name),
          meta = await stat(dir);
        if (!meta) continue;
        if (!meta.isDirectory()) unsafeRepo();
        await metadataTree(dir);
      }
      ctx.conf = await readLocalConfig(ctx);
      ctx.format = ctx.conf.get("extensions.objectformat") || "sha1";
      if (!["sha1", "sha256"].includes(ctx.format)) unsafeRepo();
      return ctx;
    }
    const parent = path.dirname(repo);
    if (parent === repo) fail("not_repository", "このフォルダーは Git リポジトリに含まれていません。");
    repo = parent;
  }
}
async function headInfo(ctx) {
  const branch = await git(ctx, ["symbolic-ref", "--quiet", "--no-recurse", "HEAD"], { allow: [0, 1] });
  const head = await git(ctx, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], { allow: [0, 1] });
  const ref = branch.code ? null : branch.data.toString("utf8").replace(/\r?\n$/, "");
  const hash = head.code ? null : head.data.toString("ascii").trim();
  if (ref && (!ref.startsWith("refs/heads/") || /[\0-\x20\x7f\ufffd]/.test(ref))) unsafeRepo();
  if (hash && !OID.test(hash)) unsafeRepo();
  return { ref, head: hash, branch: ref ? ref.slice(11) : null };
}
const repoRelative = (ctx, name) =>
  name.startsWith(ctx.prefix) && inScope(ctx, name.slice(ctx.prefix.length))
    ? name.slice(ctx.prefix.length)
    : null;
function parseTree(ctx, data) {
  const entries = new Map();
  for (const row of nul(data)) {
    const i = row.indexOf("\t");
    const p = repoRelative(ctx, row.slice(i + 1));
    if (!p) continue;
    const [mode, type, oid] = row.slice(0, i).split(" ");
    entries.set(p, { mode, oid, invalid: type !== "blob" || !OID.test(oid) || !VALID_MODE.test(mode) });
  }
  return entries;
}
function parseIndex(ctx, data) {
  const entries = new Map();
  for (const row of nul(data)) {
    const i = row.indexOf("\t");
    const p = repoRelative(ctx, row.slice(i + 1));
    if (!p) continue;
    const [mode, oid, stage] = row.slice(0, i).split(" ");
    if (stage !== "0" || entries.has(p) || !VALID_MODE.test(mode) || !OID.test(oid))
      entries.set(p, { conflict: stage !== "0", invalid: true });
    else entries.set(p, { mode, oid });
  }
  return entries;
}
async function fileAttrs(ctx, names) {
  const attrs = new Map(names.map((name) => [name, {}]));
  if (!names.length) return attrs;
  const input = names.map((name) => ctx.prefix + name + "\0").join("");
  const vals = nul(
    (
      await git(
        ctx,
        [
          "check-attr",
          "-z",
          "--stdin",
          "filter",
          "working-tree-encoding",
          "ident",
          "text",
          "eol",
          "crlf",
        ],
        { input },
      )
    ).data,
  );
  for (let i = 0; i < vals.length; i += 3) {
    const name = repoRelative(ctx, vals[i]);
    if (name && attrs.has(name)) attrs.get(name)[vals[i + 1]] = vals[i + 2];
  }
  return attrs;
}
function enabled(attr) {
  return attr !== undefined && attr !== "unspecified" && attr !== "unset";
}
async function diskFile(ctx, name, attrs, base, budget) {
  try {
    let prev = ctx.root;
    const pieces = name.split("/");
    for (let i = 0; i < pieces.length; i++) {
      const p = path.join(prev, pieces[i]),
        st = await stat(p);
      if (!st) return null;
      const last = i === pieces.length - 1;
      if (!last) {
        if (!st.isDirectory() || (await stat(path.join(p, ".git"))))
          return { blocked: "リンクまたは別の Git リポジトリを経由するパスです。" };
        prev = p;
        continue;
      }
      if (!st.isFile() || st.nlink !== 1 || (await fs.realpath(p)) !== p)
        return { blocked: "通常のファイルではないため操作できません。" };
      if (st.size > MAX_FILE) return { blocked: "ファイルが 4 MiB の上限を超えています。" };
      if (["filter", "working-tree-encoding", "ident"].some((attr) => enabled(attrs?.[attr])))
        return { blocked: "Git 属性に外部フィルターまたは未対応の変換が設定されています。" };
      budget.used += st.size;
      if (budget.used > MAX_TOTAL)
        fail("git_limit", "Git 対象ファイルの合計が 64 MiB を超えています。");
      const h = await fs.open(
        p,
        constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0),
      );
      let data;
      try {
        const actual = await h.stat();
        if (
          !actual.isFile() ||
          actual.dev !== st.dev ||
          actual.ino !== st.ino ||
          actual.size !== st.size ||
          actual.nlink !== 1
        )
          return { blocked: "読み取り中にファイルが変更されました。再取得してください。" };
        data = Buffer.alloc(st.size);
        let read = 0;
        while (read < data.length) {
          const { bytesRead } = await h.read(data, read, data.length - read, read);
          if (!bytesRead) break;
          read += bytesRead;
        }
        const after = await h.stat();
        if (
          read !== data.length ||
          after.size !== st.size ||
          after.mtimeMs !== st.mtimeMs ||
          after.ctimeMs !== st.ctimeMs
        )
          return { blocked: "読み取り中にファイルが変更されました。再取得してください。" };
      } finally {
        await h.close();
      }
      let source;
      try {
        source = decode(data);
      } catch {
        return { blocked: "UTF-8 の Studio ファイルではありません。" };
      }
      if (source.includes("\0")) return { blocked: "テキスト形式の Studio ファイルではありません。" };
      const normalize =
        attrs?.text !== "unset" &&
        attrs?.crlf !== "unset" &&
        (enabled(attrs?.text) ||
          enabled(attrs?.eol) ||
          enabled(attrs?.crlf) ||
          /^(?:true|input|yes|on|1)$/i.test(ctx.conf.get("core.autocrlf") || ""));
      const rawDigest = sha(data);
      if (normalize && source.includes("\r\n"))
        data = Buffer.from(source.replace(/\r\n/g, "\n"), "utf8");
      const mode =
        /^(?:false|no|off|0)$/i.test(ctx.conf.get("core.filemode") || "") ||
        process.platform === "win32"
          ? base?.mode || "100644"
          : st.mode & 0o100
            ? "100755"
            : "100644";
      return {
        data,
        rawDigest,
        mode,
        oid: crypto
          .createHash(ctx.format)
          .update("blob " + data.length + "\0")
          .update(data)
          .digest("hex"),
      };
    }
  } catch (e) {
    if (e instanceof GitError) throw e;
    return { blocked: "ファイルにアクセスできません。再取得してください。" };
  }
}
function diffCode(a, b) {
  if (!a) return b ? "A" : "";
  if (!b) return "D";
  return a.mode !== b.mode || a.oid !== b.oid ? "M" : "";
}
async function indexBytes(ctx) {
  const file = path.join(ctx.dot, "index"),
    st = await stat(file);
  if (!st) return null;
  if (!st.isFile() || st.nlink !== 1 || st.size > MAX_OUTPUT) unsafeRepo();
  return fs.readFile(file);
}
// Never silently bypass a user's signing or commit checks. A repository
// requiring these is available for review, but commits belong in a full
// Git client. No hook or signing helper is executed here.
async function commitPolicy(ctx) {
  const { data } = await git(
    null,
    [
      "config",
      "--global",
      "--no-includes",
      "--null",
      "--get-regexp",
      "^(core[.]hookspath|commit[.]gpgsign)$",
    ],
    { cwd: ctx.repo, allow: [0, 1], global: true },
  );
  const policy = new Map(
    nul(data).map((row) => {
      const i = row.indexOf("\n");
      return i < 0 ? [row.toLowerCase(), "true"] : [row.slice(0, i).toLowerCase(), row.slice(i + 1)];
    }),
  );
  for (const key of ["core.hookspath", "commit.gpgsign"])
    if (ctx.conf.has(key)) policy.set(key, ctx.conf.get(key));
  if (policy.has("commit.gpgsign") && !/^(?:false|no|off|0)$/i.test(policy.get("commit.gpgsign")))
    return "コミット署名が設定されています。署名対応の Git クライアントでコミットしてください。";
  const hooks =
    "コミットに関わる Git フックが設定されています。通常の Git クライアントでコミットしてください。";
  if (policy.has("core.hookspath")) return hooks;
  for (const hook of [
    "pre-commit",
    "prepare-commit-msg",
    "commit-msg",
    "post-commit",
    "reference-transaction",
    "post-index-change",
  ]) {
    if (await stat(path.join(ctx.dot, "hooks", hook))) return hooks;
  }
  return null;
}
async function operationBlock(ctx, proposed, ref) {
  if (ctx.prefix)
    return "サブフォルダーを開いているときは Git の参照のみ利用できます。コミットするにはリポジトリのルートを開いてください。";
  if (!ref) return "ブランチをチェックアウトしてからコミットしてください。";
  for (const f of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "REBASE_HEAD",
    "rebase-merge",
    "rebase-apply",
    "sequencer",
    "BISECT_LOG",
  ])
    if (await stat(path.join(ctx.dot, f)))
      return "進行中の Git 操作を終了してからコミットしてください。";
  if (!proposed) return "コミットできる未ステージの Studio ファイルの変更がありません。";
  return commitPolicy(ctx);
}
async function observe(ctx, selected = null) {
  const info = await headInfo(ctx),
    spec = pathspec(ctx);
  const beforeIndex = await indexBytes(ctx);
  const [tree, stage, untracked, flags] = await Promise.all([
    info.head ? git(ctx, ["ls-tree", "-r", "-z", info.head]) : null,
    git(ctx, ["ls-files", "--stage", "-z", "--", ...spec]),
    git(ctx, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...spec]),
    git(ctx, ["ls-files", "-v", "-z", "--", ...spec]),
  ]);
  const base = tree ? parseTree(ctx, tree.data) : new Map();
  const index = parseIndex(ctx, stage.data);
  const others = new Set(
    nul(untracked.data)
      .map((p) => repoRelative(ctx, p))
      .filter(Boolean),
  );
  const specialFlags = new Set(
    nul(flags.data)
      .filter((row) => /^(?:S|[a-z]) /.test(row))
      .map((row) => repoRelative(ctx, row.slice(2)))
      .filter(Boolean),
  );
  const names = [...new Set([...base.keys(), ...index.keys(), ...others])].sort();
  if (names.length > 10000) fail("git_limit", "Git 対象の Studio ファイルが 10,000 件を超えています。");
  const attrs = await fileAttrs(ctx, names),
    rows = new Map(),
    stamps = [];
  const budget = { used: 0 };
  for (const name of names) {
    const a = base.get(name) || null,
      b = index.get(name) || null;
    const file = await diskFile(ctx, name, attrs.get(name), b || a, budget);
    const blockedReason =
      a?.invalid || b?.invalid
        ? "競合、リンク、または通常ファイル以外の履歴があるため操作できません。"
        : specialFlags.has(name)
          ? "Git インデックスに特殊なフラグが設定されています。"
          : file?.blocked || null;
    const indexCode = b?.conflict ? "U" : diffCode(a, b);
    const isNew = !b && !a && !!file;
    const worktree = blockedReason ? "!" : isNew ? "?" : diffCode(b, file);
    const staged = !!indexCode;
    const canCommitFile = !blockedReason && !staged && !!worktree;
    if (indexCode || worktree) {
      const item = {
        path: name,
        index: indexCode || (isNew ? "?" : ""),
        worktree,
        staged,
        untracked: isNew,
        deleted: indexCode === "D" || worktree === "D",
        canCommit: canCommitFile,
        blockedReason,
      };
      rows.set(name, {
        item,
        base: a,
        index: b,
        file: file && { ...file, data: selected?.has(name) ? file.data : undefined },
      });
    }
    stamps.push([
      name,
      a?.oid,
      a?.mode,
      b?.oid,
      b?.mode,
      file?.oid,
      file?.mode,
      file?.rawDigest,
      blockedReason,
    ]);
  }
  const afterIndex = await indexBytes(ctx),
    afterHead = await headInfo(ctx);
  if (
    sha(beforeIndex || "") !== sha(afterIndex || "") ||
    info.head !== afterHead.head ||
    info.ref !== afterHead.ref
  )
    fail("stale_snapshot", "確認中に Git の状態が変わりました。変更一覧を再取得してください。");
  const commitBlockedReason = await operationBlock(
    ctx,
    [...rows.values()].some((r) => r.item.canCommit),
    info.ref,
  );
  const snapshot = crypto
    .createHmac("sha256", snapshotKey)
    .update(
      JSON.stringify([
        ctx.root,
        info.head,
        info.ref,
        sha(beforeIndex || ""),
        commitBlockedReason,
        stamps,
      ]),
    )
    .digest("hex");
  return {
    ...info,
    root: ctx.root,
    rows,
    snapshot,
    commitBlockedReason,
    indexBytes: beforeIndex,
    canCommit: !commitBlockedReason,
  };
}
function namesFrom(ctx, values, required) {
  if (values === undefined && !required) return null;
  if (
    !Array.isArray(values) ||
    values.length < 1 ||
    values.length > 100 ||
    !values.every((p) => inScope(ctx, p)) ||
    new Set(values).size !== values.length
  )
    fail("bad_paths", "プロジェクト内の .sysml または規約ファイルを 1〜100 件選択してください。");
  return new Set(values);
}
function headerPath(name, prefix) {
  return /\s/.test(name) ? JSON.stringify(prefix + "/" + name) : prefix + "/" + name;
}
async function showDiff(ctx, args) {
  const names = namesFrom(ctx, args.paths, false);
  const first = await observe(ctx, names);
  const paths = names
    ? [...names]
    : [...first.rows]
        .filter(([, r]) => !r.item.blockedReason)
        .map(([p]) => p)
        .slice(0, 100);
  const current = names || !paths.length ? first : await observe(ctx, new Set(paths));
  let diff = "",
    truncated = !names && first.rows.size > paths.length,
    shown = [];
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "studio-git-diff-"));
  try {
    for (const p of paths) {
      const row = current.rows.get(p);
      if (!row) fail("not_changed", "変更一覧にないファイルです: " + p);
      if (row.item.blockedReason) fail("unsafe_path", row.item.blockedReason + " " + p);
      const { base, index, file } = row;
      const a = headerPath(p, "a"),
        b = headerPath(p, "b");
      const parts =
        diffCode(base, index) && diffCode(index, file)
          ? [
              [base, index, "# ステージ済み\n"],
              [index, file, "# 作業ツリー\n"],
            ]
          : [[base, file, ""]];
      for (const [old, fresh, label] of parts) {
        if (!diffCode(old, fresh)) continue;
        let oversized = false;
        for (const [entry, name] of [
          [old, "old"],
          [fresh, "new"],
        ]) {
          if (!entry) continue;
          let data = entry.data;
          if (!data) {
            const size = Number(
              (await git(ctx, ["cat-file", "-s", entry.oid])).data.toString("ascii").trim(),
            );
            if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE) {
              data = null;
            } else {
              data = (await git(ctx, ["cat-file", "blob", entry.oid])).data;
            }
          }
          if (!data) {
            oversized = true;
            break;
          }
          await fs.writeFile(path.join(tmp, name), data, { mode: 0o600 });
        }
        if (oversized) {
          truncated = true;
          for (const name of ["old", "new"]) await fs.rm(path.join(tmp, name), { force: true });
          continue;
        }
        const { data } = await git(
          null,
          [
            "diff",
            "--no-index",
            "--no-ext-diff",
            "--no-textconv",
            "--",
            old ? "old" : os.devNull,
            fresh ? "new" : os.devNull,
          ],
          { cwd: tmp, allow: [0, 1] },
        );
        for (const name of ["old", "new"]) await fs.rm(path.join(tmp, name), { force: true });
        let patch = label + "diff --git " + a + " " + b + "\n";
        if (old && fresh && old.mode !== fresh.mode)
          patch += "old mode " + old.mode + "\nnew mode " + fresh.mode + "\n";
        patch += data
          .toString("utf8")
          .split("\n")
          .slice(1)
          .map((line) => {
            if (line === "--- a/old") return "--- " + a;
            if (line === "+++ b/new") return "+++ " + b;
            if (line.startsWith("new file mode ") && fresh) return "new file mode " + fresh.mode;
            if (line.startsWith("deleted file mode ") && old) return "deleted file mode " + old.mode;
            if (line === "Binary files a/old and b/new differ")
              return "Binary files " + a + " and " + b + " differ";
            return line;
          })
          .join("\n");
        if (Buffer.byteLength(diff + patch) > MAX_DIFF) {
          const avail = MAX_DIFF - Buffer.byteLength(diff);
          diff += Buffer.from(patch)
            .subarray(0, avail)
            .toString("utf8")
            .replace(/\ufffd$/, "");
          truncated = true;
          break;
        }
        diff += patch;
      }
      shown.push(p);
      if (Buffer.byteLength(diff) >= MAX_DIFF - 3) break;
    }
    return { paths: shown, diff, truncated };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
async function history(ctx, args) {
  const limit = args.limit ?? 20;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    fail("bad_limit", "履歴の件数は 1〜100 件で指定してください。");
  const { head } = await headInfo(ctx);
  if (!head) return { commits: [] };
  const values = nul(
    (
      await git(ctx, [
        "log",
        "--max-count=" + limit,
        "--no-notes",
        "--no-show-signature",
        "--no-decorate",
        "--no-renames",
        "-z",
        "--format=%H%x00%h%x00%an%x00%aI%x00%s",
        head,
        "--",
        ...pathspec(ctx),
      ])
    ).data,
  );
  const commits = [];
  for (let i = 0; i + 4 < values.length; i += 5) {
    const [hash, shortHash, author, date, subject] = values.slice(i, i + 5);
    commits.push({ hash, shortHash, author, date, subject });
  }
  return { commits };
}
async function identity(ctx) {
  const result = {};
  for (const [key, field] of [
    ["user.name", "name"],
    ["user.email", "email"],
  ]) {
    let value = ctx.conf.get(key);
    if (!value) {
      const r = await git(null, ["config", "--global", "--no-includes", "--get", key], {
        cwd: ctx.repo,
        allow: [0, 1],
        global: true,
      });
      if (!r.code) value = r.data.toString("utf8").replace(/\r?\n$/, "");
    }
    if (!value || /[\x00-\x1f\x7f<>]/.test(value))
      fail("missing_identity", "Git の user.name と user.email を設定してからコミットしてください。");
    result[field] = value;
  }
  return result;
}
// Git may resolve file-directory collisions while applying index updates.
// Verify the effective commit and index changes, not just the requested input.
async function validateCommitScope(ctx, observed, selected, tree, nextIndex) {
  const expected = new Set([...selected].map((p) => ctx.prefix + p));
  const [delta, before, after] = await Promise.all([
    observed.head
      ? git(ctx, [
          "diff-tree",
          "--no-commit-id",
          "--name-only",
          "-r",
          "-z",
          "--no-renames",
          observed.head,
          tree,
        ])
      : git(ctx, ["ls-tree", "--name-only", "-r", "-z", tree]),
    git(ctx, ["ls-files", "--stage", "-v", "-z"]),
    git(ctx, ["ls-files", "--stage", "-v", "-z"], { index: nextIndex }),
  ]);
  const changed = nul(delta.data);
  if (changed.length !== expected.size || changed.some((p) => !expected.has(p)))
    fail(
      "scope_conflict",
      "選択していないファイルも変更されるため、コミットを中止しました。ファイルとフォルダーの構成を確認してください。",
    );
  // Keep raw bytes for pre-existing paths, including names the Studio cannot display.
  const unrelated = (data) => {
    const parts = [];
    let start = 0;
    for (let end = 0; end < data.length; end++) {
      if (data[end] !== 0) continue;
      const tab = data.indexOf(9, start);
      if (tab < 0 || tab > end || !expected.has(data.subarray(tab + 1, end).toString("utf8")))
        parts.push(data.subarray(start, end + 1));
      start = end + 1;
    }
    return Buffer.concat(parts);
  };
  if (!unrelated(before.data).equals(unrelated(after.data)))
    fail(
      "scope_conflict",
      "選択していないファイルのステージ状態に影響するため、コミットを中止しました。",
    );
}
async function commit(ctx, args) {
  const selected = namesFrom(ctx, args.paths, true);
  if (
    typeof args.message !== "string" ||
    !args.message.trim() ||
    args.message.includes("\0") ||
    Buffer.byteLength(args.message) > 16384
  )
    fail("bad_message", "16 KiB 以下のコミットメッセージを入力してください。");
  if (typeof args.snapshot !== "string" || !/^[a-f0-9]{64}$/.test(args.snapshot))
    fail("stale_snapshot", "コミットする前に Git の変更一覧を取得してください。");
  if (ctx.prefix) fail("commit_blocked", await operationBlock(ctx, true, "placeholder"));
  const actor = await identity(ctx);
  const lockPath = path.join(ctx.dot, "index.lock");
  let lock;
  try {
    lock = await fs.open(lockPath, "wx", 0o600);
  } catch (e) {
    if (e.code === "EEXIST")
      fail("git_busy", "別の Git 操作が実行中です。終了後に変更一覧を再取得してください。");
    throw e;
  }
  let tmp,
    installed = false;
  try {
    const observed = await observe(ctx, selected);
    if (observed.snapshot !== args.snapshot)
      fail(
        "stale_snapshot",
        "確認後に Git の状態またはファイルが変わりました。変更一覧を再取得してください。",
      );
    if (!observed.canCommit) fail("commit_blocked", observed.commitBlockedReason);
    for (const p of selected) {
      const row = observed.rows.get(p);
      if (!row?.item.canCommit)
        fail(
          "path_blocked",
          (row?.item.blockedReason ||
            (row?.item.staged
              ? "ステージ済みの変更を保護するため、このファイルを含められません。"
              : "コミットできる変更がありません。")) +
            " " +
            p,
        );
    }
    // Only Studio-selected object IDs are applied to the HEAD-based commit index.
    // Start the replacement index with the real index to retain unrelated staged work.
    tmp = await fs.mkdtemp(path.join(ctx.dot, "studio-git-"));
    const commitIndex = path.join(tmp, "commit-index"),
      nextIndex = path.join(tmp, "next-index");
    await git(ctx, observed.head ? ["read-tree", observed.head] : ["read-tree", "--empty"], {
      index: commitIndex,
    });
    if (observed.indexBytes) await fs.writeFile(nextIndex, observed.indexBytes, { mode: 0o600 });
    else
      await git(ctx, observed.head ? ["read-tree", observed.head] : ["read-tree", "--empty"], {
        index: nextIndex,
      });
    const zero = "0".repeat(ctx.format === "sha256" ? 64 : 40);
    const entries = [];
    for (const p of selected) {
      const { file } = observed.rows.get(p);
      if (file) {
        const oid = (
          await git(ctx, ["hash-object", "-w", "--stdin", "--no-filters"], { input: file.data })
        ).data
          .toString("ascii")
          .trim();
        if (oid !== file.oid) fail("git_failed", "確認した内容と Git が登録した内容が一致しません。");
        entries.push(file.mode + " " + oid + "\t" + ctx.prefix + p + "\0");
      } else entries.push("0 " + zero + "\t" + ctx.prefix + p + "\0");
    }
    for (const index of [commitIndex, nextIndex])
      await git(ctx, ["update-index", "-z", "--index-info"], { index, input: entries.join("") });
    const tree = (await git(ctx, ["write-tree"], { index: commitIndex })).data.toString("ascii").trim();
    if (!OID.test(tree)) unsafeRepo();
    await validateCommitScope(ctx, observed, selected, tree, nextIndex);
    const hash = (
      await git(
        ctx,
        [
          "-c",
          "user.name=" + actor.name,
          "-c",
          "user.email=" + actor.email,
          "commit-tree",
          "--no-gpg-sign",
          tree,
          ...(observed.head ? ["-p", observed.head] : []),
          "-F",
          "-",
        ],
        { input: args.message },
      )
    ).data
      .toString("ascii")
      .trim();
    if (!OID.test(hash)) unsafeRepo();
    await lock.writeFile(await fs.readFile(nextIndex));
    await lock.sync();
    await lock.close();
    lock = null;
    const current = await headInfo(ctx);
    if (
      current.head !== observed.head ||
      current.ref !== observed.ref ||
      sha((await indexBytes(ctx)) || "") !== sha(observed.indexBytes || "") ||
      (await operationBlock(ctx, true, current.ref))
    )
      fail("stale_snapshot", "コミット直前に Git の状態が変わりました。変更一覧を再取得してください。");
    try {
      await git(ctx, [
        "-c",
        "user.name=" + actor.name,
        "-c",
        "user.email=" + actor.email,
        "update-ref",
        "--no-deref",
        "-m",
        "Studio: local commit",
        observed.ref,
        hash,
        observed.head || zero,
      ]);
    } catch (e) {
      const now = await headInfo(ctx);
      if (now.ref !== observed.ref || (now.head !== observed.head && now.head !== hash))
        fail(
          "stale_snapshot",
          "コミット直前に Git の状態が変わりました。変更一覧を再取得してください。",
        );
      if (now.head !== hash) throw e;
    }
    try {
      await fs.rename(lockPath, path.join(ctx.dot, "index"));
      installed = true;
    } catch {
      return {
        hash,
        shortHash: hash.slice(0, 7),
        paths: [...selected],
        indexWarning:
          "コミットは作成されましたが、インデックスを同期できませんでした。Git の状態を確認してください。",
      };
    }
    return { hash, shortHash: hash.slice(0, 7), paths: [...selected] };
  } finally {
    if (lock) await lock.close().catch(() => {});
    if (!installed) await fs.rm(lockPath, { force: true }).catch(() => {});
    if (tmp) await fs.rm(tmp, { force: true, recursive: true }).catch(() => {});
  }
}
async function runGit(projectRoot, action, args = {}) {
  try {
    if (!["status", "diff", "log", "commit"].includes(action))
      fail("unknown_action", "この Git 操作には対応していません。");
    if (!args || typeof args !== "object" || Array.isArray(args))
      fail("bad_args", "Git コマンドの引数を確認してください。");
    const ctx = await findRepo(projectRoot);
    let data;
    if (action === "status") {
      const { rows, indexBytes: _, ref: _ref, ...summary } = await observe(ctx);
      data = { ...summary, files: [...rows.values()].map((r) => r.item) };
    } else if (action === "diff") data = await showDiff(ctx, args);
    else if (action === "log") data = await history(ctx, args);
    else data = await commit(ctx, args);
    return { ok: true, ...data };
  } catch (e) {
    if (e instanceof GitError) return { ok: false, code: e.code, error: e.message };
    return {
      ok: false,
      code: "git_io",
      error: "Git リポジトリまたはファイルにアクセスできませんでした。",
    };
  }
}
module.exports = { runGit };
