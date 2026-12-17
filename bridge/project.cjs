"use strict";

// The only path supplied by a person is the startup directory. A tool cannot
// choose a root, create files, write the conventions, or supply any path here.
const fs = require("node:fs");
const path = require("node:path");
const { homedir } = require("node:os");
const { createHash, randomBytes } = require("node:crypto");

const MAX_FILE = 4 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const EXCLUDED = new Set([".git", ".svn", ".hg", "node_modules"]);
const LOCK = ".sysml-studio-write.lock";
const sha = (data) => createHash("sha256").update(data).digest("hex");
const invalid = (message) => {
  throw Error(message);
};
const unchanged = (a, b) => a.dev === b.dev && a.ino === b.ino;
const changed = () => invalid("プロジェクトが変更されました。保存状態を確認し、再取得してください。");
function segment(s) {
  return (
    s &&
    s.length <= 255 &&
    !EXCLUDED.has(s.toLowerCase()) &&
    !/[<>:"/\\|?*\x00-\x1f\x7f\ufffd]|[. ]$/.test(s) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)
  );
}
function projectAt(input) {
  if (typeof input !== "string" || !path.isAbsolute(input) || /^[/\\]{2}/.test(input))
    invalid("--project にローカルのプロジェクトフォルダーの絶対パスを指定してください。");
  const root = fs.realpathSync.native(input);
  const stat = fs.lstatSync(root);
  if (
    !stat.isDirectory() ||
    root === path.parse(root).root ||
    root === homedir() ||
    !segment(path.basename(root)) ||
    fs.lstatSync(path.resolve(input)).isSymbolicLink() ||
    root.split(path.sep).some((s) => EXCLUDED.has(s.toLowerCase()))
  )
    invalid(
      "専用のプロジェクトフォルダーを指定してください。リンク、管理領域、ホームやドライブ全体は選べません。",
    );
  return Object.freeze({ root, name: path.basename(root), dev: stat.dev, ino: stat.ino });
}
function parseArgs(argv, allowWrite = false) {
  const usage = "書式: --project <プロジェクトの絶対パス>" + (allowWrite ? " [--write]" : "");
  const write = allowWrite && argv[2] === "--write";
  if (argv[0] !== "--project" || argv.length !== (write ? 3 : 2)) invalid(usage);
  return { project: projectAt(argv[1]), write };
}
function checkRoot(project) {
  const st = fs.lstatSync(project.root);
  if (
    !st.isDirectory() ||
    !unchanged(project, st) ||
    fs.realpathSync.native(project.root) !== project.root
  )
    changed();
}
function checkedPath(project, rel) {
  checkRoot(project);
  const parts = rel.split("/");
  if (!parts.every(segment)) invalid("無効なプロジェクト内パスです。");
  let file = project.root;
  for (const part of parts.slice(0, -1)) {
    file = path.join(file, part);
    if (!fs.lstatSync(file).isDirectory() || fs.existsSync(path.join(file, ".git"))) changed();
  }
  file = path.join(file, parts.at(-1));
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || fs.realpathSync.native(file) !== file)
    invalid("通常ファイルのみ扱えます（リンク不可）: " + rel);
  if (stat.size > MAX_FILE) invalid("ファイルが 4 MiB を超えています: " + rel);
  return { file, stat };
}
function readFile(project, rel) {
  const { file, stat } = checkedPath(project, rel);
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0),
  );
  try {
    const same = () => {
      const s = fs.fstatSync(fd);
      if (
        !s.isFile() ||
        !unchanged(stat, s) ||
        s.nlink !== 1 ||
        s.size !== stat.size ||
        s.mtimeMs !== stat.mtimeMs ||
        s.ctimeMs !== stat.ctimeMs
      )
        changed();
    };
    same();
    const data = Buffer.alloc(stat.size);
    for (let pos = 0; pos < data.length;) {
      const n = fs.readSync(fd, data, pos, data.length - pos, pos);
      if (!n) changed();
      pos += n;
    }
    same();
    const value = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
    if (value.includes("\0")) invalid("UTF-8 テキストではありません: " + rel);
    return value;
  } finally {
    fs.closeSync(fd);
  }
}
function fingerprint(name, tree) {
  const files = [...tree.files.keys()].sort().map((k) => [k, sha(tree.files.get(k))]);
  const digest = sha(JSON.stringify([name, files]));
  const revision = sha(JSON.stringify([digest, [...tree.dirs].sort()]));
  return { digest, revision };
}
function readProject(project, locked = false) {
  checkRoot(project);
  const tree = { dirs: new Set(), files: new Map() };
  const checkLock = () => {
    if (!locked && fs.existsSync(path.join(project.root, LOCK)))
      invalid("書き込み中です。完了後に再取得してください。");
  };
  checkLock();
  let bytes = 0,
    count = 0;
  function visit(folder, prefix, depth) {
    if (depth > 80) invalid("フォルダーの階層が深すぎます。");
    if (!fs.lstatSync(folder).isDirectory() || fs.realpathSync.native(folder) !== folder) changed();
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      if (++count > 50000) invalid("対象範囲が広すぎます。専用のフォルダーを指定してください。");
      if (EXCLUDED.has(item.name.toLowerCase())) continue;
      const rel = prefix + item.name;
      const full = path.join(folder, item.name);
      if (item.isDirectory()) {
        if (!segment(item.name)) invalid("未対応のフォルダー名: " + rel);
        if (fs.existsSync(path.join(full, ".git"))) continue;
        tree.dirs.add(rel);
        visit(full, rel + "/", depth + 1);
      } else if (rel.endsWith(".sysml") || rel === project.name + "_Conventions.md") {
        const source = readFile(project, rel);
        bytes += Buffer.byteLength(source);
        if (tree.files.size >= 10000 || bytes > MAX_TOTAL)
          invalid("対象が 10,000 ファイルまたは 64 MiB を超えています。");
        tree.files.set(rel, source);
      }
    }
  }
  visit(project.root, "", 0);
  checkLock();
  if (![...tree.files.keys()].some((f) => f.endsWith(".sysml")))
    invalid("プロジェクトに .sysml ファイルがありません。");
  return { tree, ...fingerprint(project.name, tree) };
}
function tempSource(project, rel, source) {
  const { file, stat } = checkedPath(project, rel);
  if (!(stat.mode & 0o222)) invalid("読み取り専用ファイルです: " + rel);
  const tmp = path.join(path.dirname(file), ".studio-" + randomBytes(16).toString("hex") + ".tmp");
  const fd = fs.openSync(tmp, "wx", 0o600);
  try {
    fs.writeFileSync(fd, source, "utf8");
    fs.fchmodSync(fd, stat.mode & 0o777);
    fs.fsyncSync(fd);
  } catch (error) {
    fs.closeSync(fd);
    fs.unlinkSync(tmp);
    throw error;
  }
  fs.closeSync(fd);
  return tmp;
}
// Serialize cooperating servers. Validate every destination before the first
// replace, then check each again just in time. Each replace is a same-directory
// rename; on failure restore earlier files only if still ours. This is not a
// filesystem-wide transaction: a crash between renames can leave partial work.
function saveChanges(project, baseline, next) {
  checkRoot(project);
  if (baseline.tree.files.size !== next.files.size) invalid("ファイル数は変更できません。");
  const changes = new Map();
  let total = 0;
  for (const [rel, text] of next.files) {
    const size = Buffer.byteLength(text);
    total += size;
    if (size > MAX_FILE || total > MAX_TOTAL) invalid("変更後のサイズが上限を超えます。");
    if (!baseline.tree.files.has(rel)) invalid("ファイルは新規作成できません。");
    if (baseline.tree.files.get(rel) !== text) {
      if (!rel.endsWith(".sysml")) invalid("編集は既存の .sysml だけに限定されています。");
      changes.set(rel, text);
    }
  }
  const lockPath = path.join(project.root, LOCK);
  const lock = fs.openSync(lockPath, "wx", 0o600);
  const pending = new Map(),
    installed = [];
  try {
    if (readProject(project, true).revision !== baseline.revision) changed();
    for (const [rel, text] of changes) pending.set(rel, tempSource(project, rel, text));
    for (const [rel, tmp] of pending) {
      if (readFile(project, rel) !== baseline.tree.files.get(rel)) changed();
      fs.renameSync(tmp, checkedPath(project, rel).file);
      pending.delete(rel);
      installed.push(rel);
    }
    const verified = readProject(project, true);
    if (verified.revision !== fingerprint(project.name, next).revision) changed();
    return verified.revision;
  } catch (error) {
    const failed = [];
    for (const rel of installed.reverse()) {
      try {
        if (readFile(project, rel) !== changes.get(rel)) changed();
        const tmp = tempSource(project, rel, baseline.tree.files.get(rel));
        pending.set(rel, tmp);
        fs.renameSync(tmp, checkedPath(project, rel).file);
        pending.delete(rel);
      } catch {
        failed.push(rel);
      }
    }
    if (failed.length) invalid("外部変更等により復旧できないファイルがあります: " + failed.join(", "));
    throw error;
  } finally {
    for (const [rel, tmp] of pending) {
      try {
        checkedPath(project, rel);
        fs.unlinkSync(tmp);
      } catch {}
    }
    const ours = fs.fstatSync(lock);
    fs.closeSync(lock);
    checkRoot(project);
    if (unchanged(ours, fs.lstatSync(lockPath))) fs.unlinkSync(lockPath);
  }
}
module.exports = { parseArgs, projectAt, checkRoot, readProject, fingerprint, saveChanges };
