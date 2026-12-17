"use strict";

// The only project files on disk are the user's SysML and Markdown sources.
// Browser storage keeps a recovery copy and editor-only state (IDs, coordinates,
// filters, drafts and the directory handle), never a model to publish on disk.
let folderSession = null,
  resumeId = null;
const canUseFolders = () => typeof window.showDirectoryPicker === "function";
function withProject(project, fn) {
  const before = model;
  try {
    model = project;
    return fn();
  } finally {
    model = before;
  }
}
function diskNameError(name) {
  if (
    !name ||
    /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)
  )
    return "ファイルやフォルダーに使えない名前です　" + name;
}
function diskTree(project) {
  return withProject(project, () =>
    indexed(() => {
      const files = new Map(),
        dirs = new Set(),
        paths = new Set();
      for (const item of project.entries) {
        if (!["directory", "file", "conventions"].includes(item.kind)) continue;
        const error = diskNameError(item.name);
        if (error) throw Error(error);
        if (!item.parent) continue;
        const path = ancestry(item)
          .slice(1)
          .map((p) => p.name)
          .join("/");
        if (paths.has(path.toLowerCase()))
          throw Error("保存先が重複しています　" + path);
        paths.add(path.toLowerCase());
        if (item.kind === "directory") dirs.add(path);
        else if (item.kind === "conventions") files.set(path, item.content);
        else {
          const base = sysml(item);
          if (item.draft != null && item.draftBase !== base)
            throw Error(
              path +
                " の下書きとモデルの変更が競合しています。コードタブで下書きを確認してください。",
            );
          files.set(
            path,
            item.draft ??
              (item.sourceBase === base && typeof item.source === "string"
                ? item.source
                : base),
          );
        }
      }
      return { files, dirs };
    }),
  );
}
function sameTree(a, b) {
  return (
    a.files.size === b.files.size &&
    a.dirs.size === b.dirs.size &&
    [...a.files].every(([p, s]) => b.files.get(p) === s) &&
    [...a.dirs].every((p) => b.dirs.has(p))
  );
}
async function lookupHandle(dir, name, directory = false) {
  try {
    return await (directory
      ? dir.getDirectoryHandle(name)
      : dir.getFileHandle(name));
  } catch (e) {
    if (e.name !== "NotFoundError") throw e;
    return null;
  }
}
async function readSource(handle) {
  const file = await handle.getFile();
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    await file.arrayBuffer(),
  );
}
async function readTree(root) {
  const files = new Map(),
    dirs = new Set();
  async function scan(dir, prefix) {
    for await (const item of dir.values()) {
      const path = prefix + item.name;
      if (item.kind === "directory") {
        if ([".git", ".svn", ".hg", "node_modules"].includes(item.name))
          continue;
        dirs.add(path);
        await scan(item, path + "/");
      } else if (
        item.name.endsWith(".sysml") ||
        path === conventionName(root.name)
      )
        files.set(path, await readSource(item));
    }
  }
  await scan(root, "");
  return { files, dirs };
}
function projectFromTree(name, tree, cached) {
  if (cached && cached.name === name) {
    const previous = diskTree(cached);
    // An edit to the conventions must not discard the diagram layout or a
    // pending code draft. Reparse only when the actual SysML tree changed.
    const doc = conventionFile(cached);
    if (doc && tree.files.has(doc.name)) {
      previous.files.set(doc.name, tree.files.get(doc.name));
      cached = {
        ...cached,
        entries: cached.entries.map((e) =>
          e === doc ? { ...doc, content: tree.files.get(doc.name) } : e,
        ),
      };
    }
    if (sameTree(tree, previous)) return validate(cached);
  }
  const root = { id: uid(), name, parent: "", kind: "directory" };
  const base = { name, assist: false, entries: [root], nodes: [], edges: [] };
  const byPath = new Map([["", root]]);
  function add(path, kind) {
    const pos = path.lastIndexOf("/");
    const item = {
      id: uid(),
      kind,
      name: path.slice(pos + 1),
      parent: byPath.get(pos < 0 ? "" : path.slice(0, pos)).id,
    };
    byPath.set(path, item);
    base.entries.push(item);
    return item;
  }
  for (const dir of [...tree.dirs].sort()) add(dir, "directory");
  const sources = [];
  for (const [path, text] of [...tree.files].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (path === conventionName(name)) {
      add(path, "conventions").content = text;
      continue;
    }
    const file = add(path, "file");
    sources.push({ file, tokens: lex(text, false).tokens, text });
  }
  if (!sources.length)
    throw Error("このフォルダーには .sysml ファイルがありません。");
  const result = withProject(base, () => parseSources(sources));
  return withProject(result, () =>
    indexed(() => {
      const packages = byKind("package");
      result.assist = cached?.assist ?? packages.some((p) => phaseOf(p.name));
      if (result.assist) {
        for (const p of packages) if (!phaseOf(p.name)) p.customName = true;
        try {
          validate(result);
        } catch (e) {
          if (
            !confirm(
              "補助モードの規則に合わない箇所があります。補助をオフにして開きますか？\n" +
                e.message,
            )
          )
            throw e;
          result.assist = false;
        }
      }
      for (const { file, text } of sources) {
        const f = entry(file.id);
        f.source = text;
        f.sourceBase = sysml(f);
      }
      // A cross-package view can contain many roots with the same local x,y.
      for (const view of byKind("view").filter((v) => v.targets?.length)) {
        view.ownershipLines = true;
        view.positions = Object.fromEntries(
          viewRoots(view).map((n, i) => [
            n.id,
            { x: (i % 3) * 350, y: Math.floor(i / 3) * 190 },
          ]),
        );
      }
      return validate(result);
    }),
  );
}
function newSession(root, tree = { files: new Map(), dirs: new Set() }) {
  return {
    id: uid(),
    root,
    tree,
    timer: null,
    pending: null,
    running: null,
    flushed: null,
    error: null,
  };
}
async function writeTree(session, target) {
  const { root, tree } = session,
    parents = new Map([["", root]]);
  if (sameTree(tree, target)) return;
  const split = (path) => {
    const pos = path.lastIndexOf("/");
    return [pos < 0 ? "" : path.slice(0, pos), path.slice(pos + 1)];
  };
  const conflict = (path) => {
    throw Error(
      path +
        " が外部で変更されたか、同名の項目があります。上書きを停止しました。",
    );
  };
  for (const path of [...new Set([...target.dirs, ...tree.dirs])].sort()) {
    const [prefix, name] = split(path),
      parent = parents.get(prefix);
    let dir = await lookupHandle(parent, name, true);
    if (!dir && tree.dirs.has(path)) conflict(path);
    if (dir && !tree.dirs.has(path)) conflict(path);
    if (!dir) dir = await parent.getDirectoryHandle(name, { create: true });
    parents.set(path, dir);
    tree.dirs.add(path);
  }
  // Check each destination just before writing. Track partial successes to
  // allow a retry if a later write fails (permissions, disk space, conflicts).
  async function destination(path) {
    const [prefix, name] = split(path),
      parent = parents.get(prefix);
    const file = await lookupHandle(parent, name);
    if ((file ? await readSource(file) : undefined) !== tree.files.get(path))
      conflict(path);
    return { file, parent, name };
  }
  for (const path of tree.files.keys()) {
    if (!target.files.has(path)) await destination(path);
  }
  for (const [path, text] of target.files) {
    if (tree.files.get(path) === text) continue;
    const { file, parent, name } = await destination(path);
    const handle = file || (await parent.getFileHandle(name, { create: true }));
    if (!file) tree.files.set(path, "");
    const writer = await handle.createWritable();
    try {
      await writer.write(text);
      await writer.close();
    } catch (e) {
      try {
        await writer.abort();
      } catch {}
      throw e;
    }
    tree.files.set(path, text);
  }
  // Rename or undo: remove only a tracked, still-identical file, after the
  // replacement is on disk. Never recursively remove a user's directory.
  for (const path of tree.files.keys()) {
    if (target.files.has(path)) continue;
    const { parent, name } = await destination(path);
    await parent.removeEntry(name);
    tree.files.delete(path);
  }
  for (const path of [...tree.dirs].sort().reverse()) {
    if (target.dirs.has(path)) continue;
    const [prefix, name] = split(path);
    const dir = parents.get(path);
    if ((await dir.values().next()).done)
      await parents.get(prefix).removeEntry(name);
    tree.dirs.delete(path);
  }
}

// Directory handles are structured-cloneable in IndexedDB. Always check handle
// identity before reusing editor state for two folders with the same name.
let cacheDB;
async function folderCache(name, value) {
  if (!window.indexedDB) return;
  try {
    cacheDB ??= new Promise((resolve, reject) => {
      const req = indexedDB.open("sysml-studio-folders", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("folders");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
    const db = await cacheDB;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("folders", value ? "readwrite" : "readonly");
      const store = tx.objectStore("folders");
      const req = value ? store.put(value, name) : store.get(name);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return undefined;
  }
}
function folderStatus() {
  const s = folderSession;
  if (!s) return;
  const label = $("#saved");
  label.classList.toggle("danger", !!s.error);
  label.textContent = s.error
    ? "保存停止 · ファイルで詳細"
    : s.pending || s.running
      ? "保存中…"
      : "フォルダーに保存済み";
  label.title = s.error?.message || s.root.name;
}
function scheduleFolder(serialized) {
  const s = folderSession;
  if (!s || serialized === (s.pending ?? s.writing ?? s.flushed)) return;
  s.pending = serialized;
  clearTimeout(s.timer);
  if (!s.error) s.timer = setTimeout(() => flushFolder(s), 300);
  folderStatus();
}
async function flushFolder(s = folderSession) {
  if (!s) return true;
  clearTimeout(s.timer);
  if (s.running) return s.running;
  if (!s.pending) return !s.error;
  s.error = null;
  s.running = Promise.resolve().then(async () => {
    try {
      while (s.pending) {
        s.writing = s.pending;
        s.pending = null;
        const project = JSON.parse(s.writing);
        await writeTree(s, diskTree(project));
        s.flushed = s.writing;
        await folderCache(s.root.name, {
          id: s.id,
          root: s.root,
          serialized: s.flushed,
        });
        s.writing = null;
      }
      return true;
    } catch (e) {
      s.pending ??= s.writing;
      s.error = e;
      return false;
    } finally {
      s.running = null;
      if (s === folderSession) folderStatus();
    }
  });
  return s.running;
}
function replaceProject(project, session = null) {
  resumeId = null;
  if (folderSession) clearTimeout(folderSession.timer);
  folderSession = session;
  undo = [];
  redo = [];
  install(project);
  refresh();
  fit();
}
function folderPicker() {
  if (!canUseFolders())
    throw Error(
      "フォルダーに保存するには、PC 版の Edge または Chrome で index.html を開いてください。",
    );
  return window.showDirectoryPicker({ mode: "readwrite", id: "sysml-studio" });
}
async function withFolderAction(action) {
  if (document.body.inert) return;
  document.body.inert = true;
  try {
    await action();
  } catch (error) {
    if (error.name !== "AbortError") alert(error.message);
  } finally {
    document.body.inert = false;
  }
}
async function finishPrevious() {
  if (!folderSession?.pending && !folderSession?.running) return;
  if (!(await flushFolder()))
    throw Error(
      folderSession.error.message +
        "\n現在の変更を別のフォルダーに保存するか、再読み込みしてください。",
    );
}
async function createProjectFolder(project) {
  const invalid = diskNameError(project.name);
  if (invalid) throw Error(invalid);
  const parent = await folderPicker();
  const existing = await lookupHandle(parent, project.name, true);
  if (existing && !(await existing.values().next()).done)
    throw Error(
      "「" +
        project.name +
        "」は既に存在し、空ではありません。別の名前か保存先を選択してください。",
    );
  if (project !== model) await finishPrevious();
  else if (folderSession?.running) await folderSession.running;
  diskTree(project);
  const root =
    existing ||
    (await parent.getDirectoryHandle(project.name, { create: true }));
  const s = newSession(root);
  s.pending = JSON.stringify(project);
  if (!(await flushFolder(s))) throw s.error;
  if (project === model) {
    clearTimeout(folderSession?.timer);
    resumeId = null;
    folderSession = s;
    refresh();
  } else replaceProject(project, s);
  folderStatus();
}
async function openProjectFolder(reload = false) {
  const root = reload ? folderSession.root : await folderPicker();
  if (reload) {
    if (
      !confirm(
        "編集中の内容をフォルダーのファイルから読み直しますか？未保存の変更は破棄されます。",
      )
    )
      return;
    clearTimeout(folderSession.timer);
    if (folderSession.running) await folderSession.running;
  } else await finishPrevious();
  try {
    const cache = await folderCache(root.name);
    const cached =
      cache && (await root.isSameEntry(cache.root))
        ? JSON.parse(cache.serialized)
        : null;
    const tree = await readTree(root);
    const project = projectFromTree(root.name, tree, cached);
    const s = newSession(root, tree);
    s.flushed = JSON.stringify(project);
    await folderCache(root.name, { id: s.id, root, serialized: s.flushed });
    replaceProject(project, s);
    folderStatus();
  } catch (e) {
    if (reload && folderSession.pending && !folderSession.error)
      folderSession.timer = setTimeout(() => flushFolder(), 300);
    throw e;
  }
}
async function saveProjectFolder() {
  if (!folderSession) return createProjectFolder(model);
  const s = folderSession;
  if (
    s.root.requestPermission &&
    (await s.root.requestPermission({ mode: "readwrite" })) !== "granted"
  )
    throw Error("書き込みの許可が必要です。");
  if (!s.pending && s.error) {
    await refreshDiskChanges(s);
    s.error = null;
  }
  if (!(await flushFolder(s))) throw s.error;
  folderStatus();
}
async function refreshDiskChanges(session) {
  if (session.pending || session.running) return;
  const tree = await readTree(session.root);
  if (
    folderSession !== session ||
    session.pending ||
    session.running ||
    sameTree(tree, session.tree)
  )
    return;
  const project = projectFromTree(
    session.root.name,
    tree,
    JSON.parse(session.flushed),
  );
  session.tree = tree;
  session.flushed = JSON.stringify(project);
  replaceProject(project, session);
  await folderCache(session.root.name, {
    id: session.id,
    root: session.root,
    serialized: session.flushed,
  });
}
async function resumeFolder() {
  const id = resumeId;
  if (!id) return;
  const cached = await folderCache(model.name);
  if (id !== resumeId || folderSession) return;
  resumeId = null;
  if (!cached || cached.id !== id) return persist();
  const session = newSession(
    cached.root,
    diskTree(JSON.parse(cached.serialized)),
  );
  session.id = id;
  session.flushed = cached.serialized;
  folderSession = session;
  // Do not request a permission prompt on page load. The Save menu item can
  // request it from a user gesture when the browser has revoked access.
  session.error = Error(
    "保存先への書き込み許可を確認してください。「ファイル → フォルダーに保存」で再接続できます。",
  );
  refresh();
  if (
    (await session.root.queryPermission({ mode: "readwrite" })) === "granted"
  ) {
    if (session !== folderSession) return;
    await refreshDiskChanges(session);
    if (session !== folderSession) return;
    session.error = null;
    await flushFolder(session);
  }
  if (session === folderSession) folderStatus();
}
window.addEventListener("beforeunload", (e) => {
  if (folderSession?.pending || folderSession?.running) {
    if (!folderSession.error) flushFolder();
    e.preventDefault();
    e.returnValue = true;
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && folderSession && !folderSession.error) flushFolder();
});
