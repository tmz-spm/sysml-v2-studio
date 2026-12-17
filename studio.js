"use strict";
const $ = (s) =>
  /^#[\w-]+$/.test(s)
    ? document.getElementById(s.slice(1))
    : document.querySelector(s);
const paths = {
  requirement: "M5 3h14v18H5ZM8 8h8M8 12h8M8 16h4",
  verification: "M5 3h14v18H5ZM8 12l3 3 5-6",
  attribute: "M3 7h18M3 17h18M9 3 6 21M18 3l-3 18",
  eye: "M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12ZM15.25 12a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 1 1 6.5 0Z",
  dots: "M4 12h1m6 0h1m6 0h1",
  grid: "M3 4h18v16H3ZM3 9h18M3 14h18M10 9v11",
  tag: "M3 3h9l9 9-9 9-9-9ZM7 7h1v1H7Z",
  maximize: "M4 4h16v16H4Z",
  restore: "M4 8h12v12H4ZM8 8V4h12v12h-4",
  file: "M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h8",
  logo: "M12 2 22 7 12 12 2 7Z M2 7v10l10 5 10-5V7 M12 12v10 M7 5l10 5v5",
  box: "M12 2 22 7.5v10L12 23 2 17.5v-10Z M2 7.5 12 13l10-5.5M12 13v10",
  person:
    "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  action: "M5 3h14q3 0 3 4v10q0 4-3 4H5q-3 0-3-4V7q0-4 3-4 M10 8l6 4-6 4Z",
  item: "M12 2 22 12 12 22 2 12Z",
  port: "M3 5h18v14H3ZM7 12h10m-4-4 4 4-4 4",
  state: "M12 2a10 10 0 1 0 .1 0 M12 8a4 4 0 1 0 .1 0",
  folder: "M2 5h8l2 3h10v12H2Z",
  save: "M3 3h14l4 4v14H3ZM7 3v7h9V3M7 21v-7h10v7",
  check: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0m5 0 3 3 7-7",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0m12 5 6 6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  down: "M5 9l7 7 7-7",
  next: "M9 5l7 7-7 7",
  undo: "M9 5l-6 6 6 6M3 11h11q7 0 7 8",
  redo: "M15 5l6 6-6 6M21 11H10q-7 0-7 8",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  code: "M7 6l-6 6 6 6m10 0 6-6-6-6M14 3l-4 18",
  tree: "M3 3h7v6H3ZM14 14h7v6h-7ZM6 9v8h8",
  graph: "M8 2h8v6H8ZM2 16h7v6H2Zm13 0h7v6h-7ZM12 8v4m-7 4v-4h14v4",
  link: "M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2",
  props: "M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8ZM13 14h4v6h-4Z",
  arrow: "M2 12h19m-6-6 6 6-6 6",
  back: "M22 12H3m6-6-6 6 6 6",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15",
  edit: "M4 16 17 3l4 4L8 20l-5 1Z",
};
function icon(k, color = "currentColor") {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
}
document
  .querySelectorAll("i[data-icon]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
const types = {
  actor: ["person", "#8755c5", "part"],
  part: ["box", "#196bc7", "part"],
  action: ["action", "#078574", "action"],
  item: ["item", "#bf7116", "item"],
  port: ["port", "#147d96", "port"],
  state: ["state", "#cb5580", "state"],
  "use case": ["person", "#7156cc", "use case"],
  requirement: ["requirement", "#ac5b22", "requirement"],
  verification: ["verification", "#13815f", "verification"],
  attribute: ["attribute", "#225bb3", "attribute"],
};
const relations = {
  dependency: "依存",
  connect: "接続",
  allocate: "割り当て",
  satisfy: "要求を満たす",
  verify: "要求を検証",
  succession: "実行順序",
};
const directions = ["リレーション元", "リレーション先"];
const key = "sysml-studio-v2.1";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const uid = () => crypto.randomUUID();
// Only replace the exact untouched starter document saved by the previous release.
function isLegacyStarter(raw) {
  if (raw.length !== 1747) return false;
  let hash = 2166136261;
  for (const ch of raw)
    hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return hash === 759084712;
}
const typeNames = {
  actor: "アクター",
  part: "パート",
  action: "アクション",
  item: "アイテム",
  port: "ポート",
  state: "状態",
  "use case": "ユースケース",
  requirement: "要求",
  verification: "検証ケース",
  attribute: "属性",
};
const kinds = {
  conventions: ["file", "#6260ac", "記述規約（Markdown）"],
  directory: ["folder", "#ba8523", "ディレクトリ"],
  file: ["file", "#417ec5", "ファイル"],
  package: ["box", "#b97918", "パッケージ"],
  view: ["eye", "#1a9187", "ビュー"],
};
const label = (dict, k) => dict[k] + "（" + k + "）";
const typeLabel = (n) =>
  guidedRequirement(n)
    ? usdmLevel(n) + "（requirement）"
    : label(typeNames, n.type);
const roleLabel = (n) => (n.role === "def" ? "定義（def）" : "使用（usage）");
function upgrade(m) {
  if (m.entries) return m;
  const oldIds = new Set([...m.nodes, ...m.edges].map((n) => n.id));
  let viewName = "ビュー";
  for (let i = 2; m.nodes.some((n) => !n.parent && n.name === viewName); i++)
    viewName = "ビュー " + i;
  function id(name) {
    return oldIds.has(name) ? uid() : name;
  }
  const dir = id("project"),
    file = id("file"),
    pkg = id("pkg");
  m.entries = [
    { kind: "directory", id: dir, name: m.name, parent: "" },
    { kind: "file", id: file, name: "model.sysml", parent: dir },
    { kind: "package", id: pkg, name: m.name, parent: file },
    { kind: "view", id: id("overview"), name: viewName, parent: pkg },
  ];
  for (const n of m.nodes) {
    if (!n.parent) n.parent = pkg;
    Object.assign(n, {
      role: "usage",
      definition: "",
      shortName: "",
      comment: "",
      multiplicity: "",
    });
  }
  return m;
}
// Index only synchronous read passes. Mutations, undo and temporary project
// switches never share an index with another model or a later operation.
let activeIndex;
function bucket(map, key) {
  if (!map.has(key)) map.set(key, []);
  return map.get(key);
}
function indexed(read) {
  if (activeIndex?.project === model) return read();
  const before = activeIndex;
  const ix = {
    project: model,
    nodes: new Map(),
    entries: new Map(),
    children: new Map(),
    items: new Map(),
    incoming: new Map(),
    outgoing: new Map(),
    uses: new Map(),
    subjects: new Set(),
    aliases: new Map(),
    requirements: new Map(),
    successions: new Map(),
  };
  for (const n of model.entries) {
    ix.entries.set(n.id, n);
    bucket(ix.items, n.parent).push(n);
  }
  for (const n of model.nodes) {
    ix.nodes.set(n.id, n);
    bucket(ix.items, n.parent).push(n);
    bucket(ix.children, n.parent).push(n);
    if (n.definition) bucket(ix.uses, n.definition).push(n);
    if (n.subject) ix.subjects.add(n.subject);
    if (n.type === "requirement") bucket(ix.requirements, n.shortName).push(n);
  }
  for (const [parent, list] of ix.items) {
    const names = new Map();
    for (const n of list) {
      for (const name of [n.name, n.shortName])
        if (name) bucket(names, name).push(n);
    }
    ix.aliases.set(parent, names);
  }
  for (const e of model.edges) {
    bucket(ix.incoming, e.to).push(e);
    bucket(ix.outgoing, e.from).push(e);
    if (e.type === "succession")
      bucket(ix.successions, ix.nodes.get(e.from)?.parent).push(e);
  }
  activeIndex = ix;
  try {
    return read();
  } finally {
    activeIndex = before;
  }
}
const indexForModel = () =>
  activeIndex?.project === model ? activeIndex : null;
const node = (id) =>
  indexForModel()
    ? activeIndex.nodes.get(id)
    : model.nodes.find((n) => n.id === id);
const entry = (id) =>
  indexForModel()
    ? activeIndex.entries.get(id)
    : model.entries.find((n) => n.id === id);
const get = (id) => node(id) || entry(id);
const byKind = (kind) => model.entries.filter((n) => n.kind === kind);
const children = (id) =>
  indexForModel()
    ? (activeIndex.children.get(id) ?? [])
    : model.nodes.filter((n) => n.parent === id);
const items = (id) =>
  indexForModel()
    ? (activeIndex.items.get(id) ?? [])
    : [...model.entries.filter((n) => n.parent === id), ...children(id)];
const current = () => node(selected);
const related = (id, d) =>
  indexForModel()
    ? ((d ? activeIndex.outgoing : activeIndex.incoming).get(id) ?? [])
    : model.edges.filter((e) => (d ? e.from : e.to) === id);
const other = (e, d) => node(d ? e.to : e.from);
const glyph = (n) => icon(...(n.type ? types[n.type] : kinds[n.kind]));
const users = (n) =>
  indexForModel()
    ? (activeIndex.uses.get(n.id) ?? [])
    : model.nodes.filter((u) => u.definition === n.id);
function ancestry(n) {
  const list = [];
  for (let p = n; p; p = get(p.parent)) list.unshift(p);
  return list;
}
const pathName = (n) =>
  ancestry(n)
    .map((p) => p.name)
    .join(" / ");
const ownerOf = (n, kind) => ancestry(n).find((p) => p.kind === kind);
const within = (n, id) => ancestry(n).some((p) => p.id === id);
const pkgOf = (n) => ancestry(n).findLast((p) => p.kind === "package");
const isView = (id) => ["package", "view", "file"].includes(entry(id)?.kind);
const scope = (id) => (entry(id)?.kind === "view" ? entry(id).parent : id);
// A file can own views directly until its first package is created.
function pendingFile(item) {
  return (
    item?.kind === "file" &&
    !model.entries.some((p) => p.parent === item.id && p.kind === "package")
  );
}
function viewOwner(item) {
  return item.kind === "package" || pendingFile(item);
}
function workingOwner() {
  const n = get(selected);
  const file = ownerOf(n, "file");
  return (
    pkgOf(n) ??
    (pendingFile(file)
      ? file
      : model.entries.find((item) => within(item, selected) && viewOwner(item)))
  );
}
function defaultScope() {
  return byKind("package")[0] ?? byKind("view")[0] ?? byKind("file")[0];
}
function insertPackage(pkg) {
  model.entries.push(pkg);
  adoptViews(pkg);
}
function adoptViews(pkg) {
  if (entry(pkg.parent)?.kind !== "file") return;
  for (const v of byKind("view")) {
    if (v.parent === pkg.parent) v.parent = pkg.id;
  }
}
function ensurePackage(owner) {
  if (owner.kind !== "file") return pkgOf(owner);
  const base = automaticPackageName(owner);
  const taken = new Set(byKind("package").map((p) => p.name));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = base + "_" + i;
  const pkg = { kind: "package", id: uid(), parent: owner.id, name };
  insertPackage(pkg);
  return pkg;
}
function roots() {
  return viewRoots(entry(activeView));
}
let model = presetProject("新規プロジェクト", projectPresets.simple);
model.assist = true;
let selected, activeView, tab, tabs;
let undo = [],
  redo = [],
  query = "",
  scale = 1,
  ox = 0,
  oy = 0,
  drag = null;
const collapsed = new Set(),
  closedPanels = new Set(),
  expanded = new Set(),
  more = new Set();
function snapshot() {
  return JSON.stringify({ model, selected, tab, tabs, activeView });
}
function commit(change, update = refresh) {
  undo.push(snapshot());
  if (undo.length > 100) undo.shift();
  redo = [];
  change();
  update();
}
function historyStep(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  ({ model, selected, tab, tabs, activeView } = JSON.parse(from.pop()));
  refresh();
  fit();
}
function refresh() {
  if (!get(selected)) selected = defaultScope().id;
  tabs = tabs.filter(
    (t) =>
      t === traceTab ||
      t === tableTab ||
      codeFile(t) ||
      node(t) ||
      isView(t) ||
      isConventions(t),
  );
  if (!isView(activeView)) activeView = defaultScope().id;
  if (tab && !tabs.includes(tab)) openView(activeView);
  for (const n of ancestry(get(selected)).slice(0, -1)) collapsed.delete(n.id);
  render();
}
let storageBlocked = false;
function persist() {
  const serialized = JSON.stringify(model);
  scheduleFolder(serialized);
  if (folderSession) folderStatus();
  if (storageBlocked) {
    if (!folderSession)
      $("#saved").textContent = "自動保存停止中・保存してください";
    return;
  }
  try {
    localStorage.setItem(key, serialized);
    if (folderSession) localStorage.setItem(key + ".folder", folderSession.id);
    else if (!resumeId) localStorage.removeItem(key + ".folder");
    if (!folderSession) {
      $("#saved").classList.remove("danger");
      $("#saved").textContent = "ブラウザー内のみ";
      $("#saved").title = "ファイル → フォルダーに保存 で保存先を選択";
    }
  } catch {
    if (!folderSession)
      $("#saved").textContent = "自動保存不可・保存してください";
  }
}

function sysml(file) {
  return indexed(() => sysmlIndexed(file));
}
function sysmlIndexed(file) {
  // A folder save emits many files from one snapshot. Partition members
  // once, rather than scanning the entire project for every package.
  if (!activeIndex.exports) {
    const members = new Map(),
      links = new Map();
    for (const n of model.nodes) bucket(members, pkgOf(n)?.id).push(n);
    for (const e of model.edges)
      if (e.type !== "verify" && e.type !== "succession")
        bucket(links, pkgOf(node(e.from))?.id).push(e);
    activeIndex.exports = { members, links, names: exportPackageNames() };
  }
  const { members, links, names } = activeIndex.exports;
  const inFile = (n) => !file || within(n, file.id);
  const quote = (s) =>
    "'" + s.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
  // Files are not SysML namespaces. Distinguish equal top-level package
  // names in a combined export while keeping per-file declarations intact.
  const ref = (id, pkg) => {
    const n = node(id);
    return ancestry(n)
      .filter((p) => p.type || (p.kind === "package" && pkgOf(n) !== pkg))
      .map((p) => quote((p.parent !== file?.id && names.get(p.id)) || p.name))
      .join("::");
  };
  const lines = [];
  function emitView(v, pkg, pad) {
    const header = pad + "view " + quote(v.name);
    const visible = viewRoots(v);
    if (!pkg && !visible.length && !v.doc) return lines.push(header + ";");
    lines.push(header + " {");
    if (v.doc) lines.push(pad + "  doc /* " + v.doc + " */");
    for (const n of visible)
      lines.push(pad + "  expose " + ref(n.id, pkg) + ";");
    lines.push(pad + "}");
  }
  for (const v of byKind("view"))
    if (inFile(v) && entry(v.parent).kind === "file") emitView(v, null, "");
  function emitPackage(pkg) {
    lines.push(
      "package " + quote((!file && names.get(pkg.id)) || pkg.name) + " {",
    );
    if (pkg.doc) lines.push("  doc /* " + pkg.doc + " */");
    for (const imp of pkg.imports || []) lines.push("  " + imp + ";");
    for (const child of items(pkg.id).filter((p) => p.kind === "package")) {
      const start = lines.length;
      emitPackage(child);
      for (let i = start; i < lines.length; i++)
        if (lines[i]) lines[i] = "  " + lines[i];
    }
    const annotations = new Map();
    const reserved = new Set(
      items(pkg.id).flatMap((n) => [n.name, n.shortName]),
    );
    const local = members.get(pkg.id) ?? [];
    for (const n of local) {
      if (!n.metadata?.length) continue;
      let name = "StudioMetadata" + (annotations.size + 1);
      while (reserved.has(name)) name += "_";
      reserved.add(name);
      annotations.set(n.id, quote(name));
      lines.push("  metadata def " + quote(name) + " {");
      for (const field of n.metadata)
        lines.push(
          "    attribute " + quote(field.key) + " : ScalarValues::String;",
        );
      lines.push("  }");
    }
    const fallback = (n) =>
      n.type === "actor" && n.role === "usage" && !n.definition;
    if (local.some(fallback)) lines.push("  part def Actor;");
    function emit(id, pad) {
      for (const n of children(id)) {
        let line =
          pad +
          (n.direction ? n.direction + " " : "") +
          types[n.type][2] +
          (n.role === "def" ? " def " : " ");
        if (n.shortName) line += "<" + quote(n.shortName) + "> ";
        line += quote(n.name);
        if (n.definition) line += " : " + ref(n.definition, pkg);
        else if (n.scalar) line += " : ScalarValues::" + n.scalar;
        else if (fallback(n)) line += " : Actor";
        if (n.multiplicity) line += " [" + n.multiplicity + "]";
        if (n.initial) line += " = " + n.initial;
        const body = semanticBody(n, pkg, ref, quote);
        if (
          n.doc ||
          n.comment ||
          Object.keys(usdmComments).some((key) => n[key]) ||
          n.metadata?.length ||
          children(n.id).length ||
          body.length
        ) {
          lines.push(line + " {");
          if (n.metadata?.length) {
            lines.push(pad + "  @" + annotations.get(n.id) + " {");
            for (const field of n.metadata)
              lines.push(
                pad +
                  "    " +
                  quote(field.key) +
                  " = " +
                  JSON.stringify(field.value) +
                  ";",
              );
            lines.push(pad + "  }");
          }
          if (n.doc) lines.push(pad + "  doc /* " + n.doc + " */");
          for (const [key, title] of Object.entries(usdmComments))
            if (n[key])
              lines.push(
                pad + "  comment " + quote(title) + " /* " + n[key] + " */",
              );
          if (n.comment) lines.push(pad + "  comment /* " + n.comment + " */");
          for (const s of body) lines.push(pad + "  " + s);
          emit(n.id, pad + "  ");
          lines.push(pad + "}");
        } else lines.push(line + ";");
      }
      for (const e of activeIndex.successions.get(id) ?? [])
        lines.push(
          pad +
            "first " +
            quote(node(e.from).name) +
            " then " +
            quote(node(e.to).name) +
            ";",
        );
    }
    emit(pkg.id, "  ");
    for (const view of byKind("view").filter((v) => v.parent === pkg.id))
      emitView(view, pkg, "  ");
    for (const e of links.get(pkg.id) ?? [])
      lines.push(
        e.type === "satisfy"
          ? "  satisfy " + ref(e.to, pkg) + " by " + ref(e.from, pkg) + ";"
          : "  " +
              (e.type === "dependency" ? "dependency from " : e.type + " ") +
              ref(e.from, pkg) +
              " to " +
              ref(e.to, pkg) +
              ";",
      );
    lines.push("}", "");
  }
  for (const p of byKind("package").filter(
    (p) => inFile(p) && entry(p.parent).kind === "file",
  ))
    emitPackage(p);
  return lines.join("\n");
}
const commands = {
  mcpSetup: ["MCP サーバーの設定…", "props"],
  mcpTools: ["コマンド一覧と使用例…", "code"],
  mcpCheck: ["接続テスト…", "check"],
  connectBridge: ["ローカル連携…", "link"],
  gitStatus: ["変更と差分…", "file"],
  gitCommit: ["変更を選んでコミット…", "check"],
  gitLog: ["コミット履歴…", "tree"],
  saveStatus: ["保存エラーの詳細…", "file"],
  conventions: ["記述規約を開く", "file"],
  assist: ["補助モードを有効にする", "check"],
  review: ["工程ガイド・要求の抜けを確認", "check"],
  editPhase: ["工程とパッケージ名を変更", "edit"],
  guide: ["記法と操作ガイド", "file"],
  importCode: ["SysML ファイルを取り込む…", "code"],
  nextAction: ["次のアクションを追加", "arrow"],
  trace: ["要求トレース", "grid"],
  requirement: ["要求を追加", "requirement"],
  verification: ["検証ケースを追加", "verification"],
  attribute: ["属性を追加", "attribute"],
  satisfy: ["要求の充足関係を追加", "link"],
  verify: ["要求の検証関係を追加", "verification"],
  directory: ["ディレクトリを追加", "folder"],
  file: ["ファイルを追加", "file"],
  package: ["パッケージを追加", "box"],
  view: ["ビューを追加", "eye"],
  open: ["プロジェクトフォルダーを開く…", "folder"],
  reloadFolder: ["フォルダーから再読み込み", "folder"],
  openLegacy: ["旧プロジェクト（JSON）を読み込む…", "file"],
  save: ["フォルダーに保存", "save"],
  saveAs: ["別の場所にプロジェクトを保存…", "folder"],
  export: ["SysML v2 を出力", "code"],
  fresh: ["新規プロジェクト", "plus"],
  table: ["モデル表", "grid"],
  resetLayout: ["レイアウトを初期化", "restore"],
  relocate: ["所有元の移動", "folder"],
  undo: ["元に戻す", "undo"],
  redo: ["やり直す", "redo"],
  chooseUse: ["使用元を選択", "back"],
  chooseDef: ["使用先を選択", "arrow"],
  addUse: ["使用元を追加", "back"],
  addDef: ["使用先を追加", "arrow"],
  add: ["要素を追加", "plus"],
  child: ["所有要素を追加", "tree"],
  incoming: ["リレーション元を追加", "back"],
  outgoing: ["リレーション先を追加", "arrow"],
  show: ["詳細を表示", "props"],
  edit: ["名前を変更", "edit"],
  remove: ["削除", "trash"],
  wire: ["リレーションを追加", "link"],
  fit: ["全体を表示", "fit"],
  layout: ["自動整列", "graph"],
  graph: ["ビュー", "eye"],
  code: ["SysML コード", "code"],
  zoomIn: ["拡大", "plus"],
  zoomOut: ["縮小", "minus"],
};
const menus = {
  ファイル: [
    "fresh",
    "open",
    "reloadFolder",
    "-",
    "save",
    "saveAs",
    "saveStatus",
    "-",
    "importCode",
    "export",
    "openLegacy",
  ],
  編集: ["undo", "redo", "edit", "remove"],
  表示: [
    ...Object.keys(paneDefs).map((id) => "@" + id),
    "-",
    "resetLayout",
    "-",
    "table",
    "trace",
    "graph",
    "code",
    "fit",
    "layout",
    "-",
    "guide",
  ],
  MCP: ["mcpSetup", "mcpTools", "mcpCheck", "-", "reloadFolder"],
  Git: ["connectBridge", "-", "gitStatus", "gitCommit", "gitLog"],
  要素: ["show", "relocate", "wire", "edit", "remove"],
  プロジェクト: ["assist", "review", "conventions"],
  要求: ["trace", "-", "requirement", "verification", "-", "satisfy", "verify"],
  追加: [
    "add",
    "child",
    "attribute",
    "requirement",
    "verification",
    "nextAction",
    "addDef",
    "addUse",
    "chooseDef",
    "chooseUse",
    "-",
    "incoming",
    "outgoing",
    "wire",
    "view",
    "package",
    "file",
    "directory",
  ],
};
$("#menus").innerHTML = Object.keys(menus)
  .map((name) => `<button data-menu="${name}">${name}</button>`)
  .join("");
function button(a, label = "", cls = "") {
  let [title, k] = commands[a];
  if (a === "conventions" && !conventionFile(model))
    title = label = "記述規約を作成";
  const owner = workingOwner(),
    guided = phaseAt(owner),
    typesHere = guidedKinds(owner),
    explicit = ["requirement", "attribute", "verification"].includes(a);
  if (guided && a === "child" && isRequirement(current())) {
    const child = children(selected)[0];
    label = current().specGroup
      ? "仕様は最下層です"
      : node(current().parent) || child?.specGroup
        ? "仕様を追加"
        : child
          ? "下位要求を追加"
          : "下位要求・仕様を追加";
  }
  const disabled =
    (a === "reloadFolder" && !folderSession) ||
    (a === "saveStatus" && !folderSession?.error) ||
    (isConventions(selected) && ["code", "edit"].includes(a)) ||
    (guided &&
      ((a === "add" && !typesHere.length) ||
        (a === "child" && !guidedKinds(get(selected)).length) ||
        (explicit &&
          !typesHere.includes(a) &&
          !(
            a === "verification" &&
            isRequirement(current()) &&
            guidedKinds(verificationOwner(owner)).includes(a)
          )) ||
        (a === "addDef" && isRequirement(current())) ||
        (a === "attribute" &&
          current() &&
          !guidedKinds(current()).includes("attribute")))) ||
    (a === "nextAction" &&
      !(current()?.type === "action" && current().role === "usage")) ||
    (["attribute", "requirement", "verification"].includes(a) &&
      !workingOwner()) ||
    (["satisfy", "verify"].includes(a) &&
      !(isRequirement(current()) || canTrace(current(), a))) ||
    (["addUse", "chooseUse"].includes(a) && current()?.role !== "def") ||
    (["addDef", "chooseDef"].includes(a) && current()?.role !== "usage") ||
    (a === "relocate" &&
      !current() &&
      !["package", "view"].includes(entry(selected)?.kind)) ||
    (["view", "add"].includes(a) && !workingOwner()) ||
    (a === "package" &&
      entry(selected)?.kind === "directory" &&
      !byKind("file").some((f) => within(f, selected))) ||
    (!current() && a === "child" && !viewOwner(get(selected))) ||
    (!current() && ["show", "remove", "incoming", "outgoing"].includes(a)) ||
    (a === "undo" && !undo.length) ||
    (a === "redo" && !redo.length) ||
    (a === "wire" && model.nodes.length < 2);
  const aria = a === "child" && label ? label : title;
  return `<button data-act="${a}" title="${aria}" aria-label="${aria}" class="${cls}" ${disabled ? "disabled" : ""}>${icon(k)}${label}</button>`;
}
function hierarchy(parent = "", depth = 0) {
  if (!indexForModel()) return indexed(() => hierarchy(parent, depth));
  return items(parent).flatMap((n) => [
    [n, depth],
    ...hierarchy(n.id, depth + 1),
  ]);
}
function tree(syncTable = true) {
  return indexed(() => treeIndexed(syncTable));
}
function treeIndexed(syncTable) {
  explorerFilter.query = query;
  const host = $("#tree"),
    left = $("#left");
  const rows = !explorerFilter.group && model.nodes.length > 400 ? [] : null;
  const html = resultTree(
    explorerFilter,
    selected,
    null,
    collapsed,
    false,
    rows,
  );
  left.onscroll = null;
  host.style.height = "";
  if (!rows?.length) host.innerHTML = html;
  else {
    // Explorer rows have a fixed 30px height. Keep a buffer on either side
    // and update by blocks so a click survives small scroll movements.
    const height = 30;
    host.style.height = rows.length * height + "px";
    let first = -1;
    function paint() {
      const top = Math.max(
        0,
        left.scrollTop - (host.offsetTop - left.offsetTop),
      );
      const start = Math.max(0, Math.floor(top / height / 24) * 24 - 24);
      if (start === first) return;
      first = start;
      const end = start + Math.ceil(left.clientHeight / height) + 80;
      host.innerHTML =
        '<div style="height:' +
        start * height +
        'px"></div>' +
        rows
          .slice(start, end)
          .map(([id, row]) =>
            row.replace(
              /class="row (active)?"/,
              'class="row ' + (id === selected ? "active" : "") + '"',
            ),
          )
          .join("");
    }
    left.onscroll = paint;
    paint();
  }
  if (syncTable && tab === tableTab) renderOutline();
}
function openView(id) {
  activeView = tab = id;
  if (!tabs.includes(id)) tabs.push(id);
}
function openTab(id) {
  showPane("workspace");
  if (isView(id)) openView(id);
  else {
    tab = id;
    if (!tabs.includes(id)) tabs.push(id);
  }
  if (id !== tableTab && id !== traceTab) selected = codeFile(id)?.id ?? id;
  refresh();
  if (isView(id)) fit();
}
function tabTitle(t) {
  if (isConventions(t)) return glyph(entry(t)) + esc(entry(t).name);
  if (t === traceTab) return icon("verification") + "要求トレース";
  if (t === tableTab) return icon("grid") + "モデル表";
  if (codeFile(t)) return icon("code") + "コード " + esc(codeFile(t).name);
  if (node(t)) return glyph(node(t)) + esc(node(t).name) + " の詳細";
  const item = entry(t);
  return (
    icon("eye", kinds.view[1]) +
    esc(item.kind === "view" ? item.name : "ビュー · " + item.name)
  );
}
function viewSettingsButton(view) {
  const auto = view.kind !== "view" || view.automatic;
  const label = auto ? "自動生成ビュー設定" : "ビュー設定";
  const prefix = auto ? '<span class="auto-prefix">自動生成</span>' : "";
  return (
    '<button data-view-settings aria-label="' + label + '" title="' +
    label + '">' + icon("props") + "<span>" + prefix + "ビュー設定</span></button>"
  );
}
function render(keepTree = false) {
  return indexed(() => renderIndexed(keepTree));
}
function renderIndexed(keepTree) {
  const left = $("#left"),
    work = $("#work");
  if (tab !== tableTab && work.contains($("#outline")))
    $("#pool").append($("#outline"));
  const treeScroll = left.scrollTop;
  const workScroll = work.dataset.tab === tab ? work.scrollTop : 0;
  const sameGraph =
    isView(tab) &&
    work.dataset.tab === tab &&
    $("#stage") &&
    !work.querySelector(".blank");
  const reuseGraph = keepTree && sameGraph;
  if (keepTree) {
    for (const row of left.querySelectorAll(".row.active"))
      row.classList.remove("active");
    for (const row of left.querySelectorAll('[data-node="' + selected + '"]'))
      row.classList.add("active");
  } else {
    left.innerHTML = `<div class="search">${icon("search")}<input placeholder="モデルを検索" value="${esc(query)}"></div><div id="filter-settings"></div><div id="tree"></div>`;
    searchOptions($("#filter-settings"), explorerFilter, tree);
    $("#left .search input").oninput = (e) => {
      query = e.target.value;
      tree();
    };
    tree(false);
  }
  $("#tabs").innerHTML = tabs
    .map(
      (t) =>
        `<button data-tab="${t}" title="${esc(pathName(codeFile(t) ?? get(t)))}" class="${t === tab ? "active" : ""}">${tabTitle(t)}${tabs.length > 1 ? "<b data-close>" + icon("close") + "</b>" : ""}</button>`,
    )
    .join("");
  $("#tabs .active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("#tools").innerHTML = isConventions(tab)
    ? conventionTools(entry(tab))
    : button("undo") +
      button("redo") +
      "<em></em>" +
      (isView(tab)
        ? button("wire", "接続") +
          "<em></em>" +
          button("layout", "自動整列") +
          `<button data-display-options aria-pressed="${displayOverrides.has(tab)}">表示内容切り替え${displayOverrides.has(tab) ? " ●" : ""}</button>` +
          ownershipToggle(graphSettings(entry(tab)))
        : "") +
      '<span class="space"></span>' +
      (guidedRequirement(current()) && !current().specGroup && !codeFile(tab)
        ? button("child", "所有要素を追加", "text")
        : "") +
      (codeFile(tab)
        ? button("export", "SysML 出力", "primary")
        : phaseAt(workingOwner()) === "Views"
          ? button("view", "ビューを追加", "primary")
          : button("add", "要素を追加", "primary")) +
      (isView(tab) ? viewSettingsButton(entry(tab)) : "");
  work.className = isView(tab) ? "graph" : "";
  work.dataset.tab = tab;
  if (!tab)
    work.innerHTML =
      '<div class="blank"><button data-act="graph">ビューを開く</button></div>';
  else if (tab === traceTab) renderTrace();
  else if (tab === tableTab) {
    work.className = "outline-work";
    if (!work.contains($("#outline"))) work.replaceChildren($("#outline"));
    renderOutline();
  } else if (reuseGraph) {
    highlightSelection();
  } else if (isView(tab)) {
    const hasPackage =
      pendingFile(entry(scope(tab))) ||
      byKind("package").some((p) => within(p, scope(tab)));
    const onlyViews = phaseAt(workingOwner()) === "Views";
    const empty =
      onlyViews && !roots().length
        ? `<div class="blank">表示したい範囲を選んでください${button("view", "ビューを追加", "text")}</div>`
        : roots().length
          ? ""
          : `<div class="blank">${hasPackage ? "要素がありません" : "パッケージがありません"}${button(hasPackage ? "add" : "package", hasPackage ? "要素を追加" : "パッケージを追加", "text")}</div>`;
    if (!sameGraph || empty)
      work.innerHTML =
        empty +
        '<div id="stage"></div><div class="zoom line">' +
        button("zoomOut") +
        '<span id="percent"></span>' +
        button("zoomIn") +
        button("fit") +
        "</div>";
    draw();
  } else if (codeFile(tab)) renderCode(codeFile(tab));
  else if (isConventions(tab)) renderConventions(entry(tab));
  else
    work.innerHTML =
      `<form class="identity line editor detail-title" data-id="${tab}">${glyph(node(tab))}<input name="name" aria-label="名前" maxlength="100" required value="${esc(node(tab).name)}">の詳細<span class="space"></span><button type="button" class="text" data-switch>表示する要素を変更</button></form>` +
      panels(node(tab), true);
  const n = get(selected);
  renderInspectors(n);
  for (const f of document.querySelectorAll(
    "main form.editor:has(.assist-header)",
  ))
    configureAssist(f, node(f.dataset.id));
  $("footer").innerHTML =
    icon("folder") +
    '<span class="cut">' +
    esc(pathName(n)) +
    '</span><span class="space"></span><span>' +
    model.nodes.length +
    " 要素</span><span>" +
    model.edges.length +
    " リレーション</span>" +
    (model.assist ? "<span>補助 ON</span>" : "") +
    "<span>SysML v2</span>";
  for (const panel of document.querySelectorAll("details[data-panel]")) {
    panel.ontoggle = () => {
      if (panel.isConnected)
        closedPanels[panel.open ? "delete" : "add"](panel.dataset.panel);
    };
  }
  left.scrollTop = treeScroll;
  left.onscroll?.();
  work.scrollTop = workScroll;
  document
    .querySelectorAll("main .reference-field select")
    .forEach(syncReference);
  if (!keepTree) persist();
}
function options(items, value) {
  return items
    .map(
      ([k, label]) =>
        `<option value="${esc(k)}" ${value === k ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
}

const choices = (nodes) => indexed(() => nodes.map((n) => [n.id, pathName(n)]));
const names = (dict) => Object.keys(dict).map((k) => [k, label(dict, k)]);
function nameField(n) {
  return `<label>名前<input required name="name" maxlength="100" value="${esc(n.name)}"></label>`;
}
const reference = $("#reference");
function referenceField(title, name, list, visible = true) {
  return `<div class="reference-field ${name === "definition" ? "definition" : ""}">
    <span>${esc(title)}</span>
    <select hidden name="${name}">${list}</select>
    <button data-reference ${visible ? "" : "disabled"} type="button" aria-label="${esc(title)}を選択">
      <span class="cut"></span><span class="text">他要素を参照...</span>
    </button></div>`;
}
function syncReference(select) {
  const item = get(select.value);
  const button = select.nextElementSibling;
  button.title = item ? pathName(item) : "指定なし";
  button.firstElementChild.textContent = item?.name ?? "指定なし";
}
function browseReference(button) {
  if (!indexForModel()) return indexed(() => browseReference(button));
  const select = button.previousElementSibling;
  const list = Array.from(select.options)
    .filter((o) => !o.disabled && o.value)
    .map((o) => get(o.value));
  chooseReference(
    button.parentElement.firstElementChild.textContent,
    list,
    select.value,
    (id) => {
      select.value = id;
      syncReference(select);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
    ["definition", "subject"].includes(select.name),
  );
}

function picker(name, value, allowed, title) {
  const list = hierarchy().map(
    ([item, depth]) =>
      `<option value="${item.id}" ${allowed(item) ? "" : "disabled"} ${item.id === value ? "selected" : ""}>${"　".repeat(depth)}${item.kind ? kinds[item.kind][2] : typeNames[item.type]} · ${esc(item.name)}</option>`,
  );
  return referenceField(title, name, list.join(""));
}
function compatible(a, b) {
  return types[a][2] === types[b][2];
}
function defs(type, id) {
  return model.nodes.filter(
    (d) => d.id !== id && d.role === "def" && compatible(type, d.type),
  );
}
function defOptions(type, id, value, auto, owner) {
  const list = defs(type, id).sort(
    (a, b) =>
      Number(b.type === type) - Number(a.type === type) ||
      Number(pkgOf(b) === workingOwner()) - Number(pkgOf(a) === workingOwner()),
  );
  const chosen = list.some((d) => d.id === value)
    ? value
    : auto
      ? list.find((d) => !within(get(owner), d.id))?.id
      : "";
  return options([["", "指定なし"], ...choices(list)], chosen);
}
function fields(n, full) {
  const creating = !n.id;
  const parent = creating
    ? picker(
        "parent",
        n.parent,
        (o) => o.kind === "package" || o.type || pendingFile(o),
        "所有元",
      )
    : `<div class="owner-field"><span>所有元</span><button type="button" data-act="relocate" title="${esc(pathName(get(n.parent)))}"><span class="cut">${esc(get(n.parent).name)}</span><span class="text">所有元の移動</span></button></div>`;
  return `<div class="assist-header wide"></div>${parent}${creating ? nameField(n) : ""}
 <div class="declaration">宣言<div class="roles">${["def", "usage"].map((role) => `<label><input type="radio" name="role" value="${role}" ${role === n.role ? "checked" : ""}><span>${roleLabel({ role })}</span></label>`).join("")}</div></div>
 ${referenceField("参照先（定義）", "definition", defOptions(n.type, n.id, n.definition, creating, n.parent), n.role === "usage")}
 <label>種類<select name="type">${options(names(typeNames), n.type)}</select></label>
 ${full || ["requirement", "verification"].includes(n.type) ? `<label>短縮名・ID（short name）<input name="shortName" value="${esc(n.shortName)}"></label>` : ""}
 <div class="specific wide">${specificFields(n)}</div>
 ${full ? `<label class="usage" ${n.role === "usage" ? "" : "hidden"}>多重度（multiplicity）<input name="multiplicity" placeholder="例　0..*" value="${esc(n.multiplicity)}"></label><label>所有層の色<input type="color" name="color" value="${ownerColor(n)}"></label>` : ""}
 <label class="wide">説明（doc）<textarea name="doc" rows="${full ? 3 : 2}">${esc(n.doc)}</textarea></label>
 ${guideControls(n)}
 ${full ? `<label class="wide">コメント（comment）<textarea name="comment">${esc(n.comment)}</textarea></label>` : ""}`;
}
function panel(key, title, k, body, full) {
  const id = (full ? "detail" : "side") + key;
  return `<details data-panel="${id}" ${closedPanels.has(id) ? "" : "open"}><summary>${icon(k)} ${title}</summary><div class="content">${body}</div></details>`;
}
function table(title, list) {
  return (
    `<h4>${title}（${list.length}）</h4>` +
    (list.length
      ? `<table><tbody>${list.map(([n, info, controls = ""]) => `<tr><td><button class="text" data-jump="${n.id}" title="${esc(pathName(n))}">${glyph(n)}${esc(n.name)}</button></td><td>${info}</td>${controls ? "<td>" + controls + "</td>" : ""}</tr>`).join("")}</tbody></table>`
      : '<span class="empty">なし</span>')
  );
}
function metadataTable(n) {
  const list = n.metadata ?? [];
  const body = list.length
    ? `<table><tbody>${list.map((m) => `<tr><td>${esc(m.key)}</td><td>${esc(m.value)}</td></tr>`).join("")}</tbody></table>`
    : "";
  return (
    body +
    `<button class="text" data-metadata="${n.id}">${icon(list.length ? "edit" : "plus")}メタデータを${list.length ? "編集" : "追加"}</button>`
  );
}
function metadataRow(field = { key: "", value: "" }) {
  return `<div class="metadata-row"><input aria-label="項目名" placeholder="項目名" value="${esc(field.key)}"><button type="button" title="標準メタデータを利用" data-standard>${icon("box")}</button><input aria-label="値" placeholder="値" value="${esc(field.value)}"><button type="button" data-delete-field title="行を削除">${icon("trash")}</button></div>`;
}
function metadataEditor(list) {
  return `<div class="records metadata"><div class="line"><b>メタデータ</b><span class="space"></span><button type="button" class="text" data-add-field>${icon("plus")}行を追加</button></div><div class="metadata-rows">${(list.length ? list : [undefined]).map(metadataRow).join("")}</div></div>`;
}
function readMetadata() {
  return Array.from(dialog.querySelectorAll(".metadata-row"), (row) => ({
    key: row.children[0].value.trim(),
    value: row.children[2].value,
  })).filter((m) => m.key || m.value);
}
function checkMetadata(list) {
  if (
    !Array.isArray(list) ||
    list.some(
      (m) =>
        !m ||
        typeof m.key !== "string" ||
        !m.key.trim() ||
        typeof m.value !== "string" ||
        /[\r\n]/.test(m.key + m.value),
    )
  )
    return "メタデータの項目名と値を確認してください";
  if (new Set(list.map((m) => m.key)).size !== list.length)
    return "メタデータの項目名が重複しています";
}
function editMetadata(n) {
  modal(
    n.name + " のメタデータ",
    metadataEditor(n.metadata ?? []),
    () => {
      const list = readMetadata();
      const error = checkMetadata(list);
      if (error) return error;
      commit(() => (n.metadata = list));
    },
    "適用",
  );
}
function panelBodies(n, full) {
  const parent = get(n.parent);
  const own =
    table("親", [[parent, parent.type ? typeLabel(parent) : "パッケージ"]]) +
    table(
      "子",
      children(n.id).map((c) => [c, typeLabel(c)]),
    ) +
    button("child", "所有要素を追加", "text");
  const links =
    directions
      .map((title, d) => {
        const edges = related(n.id, d);
        const jump =
          full && edges.length
            ? `<select class="jump" aria-label="${title}の詳細を開く">${options([["", title + "の詳細を開く"], ...edges.map((e) => [other(e, d).id, pathName(other(e, d)) + " · " + label(relations, e.type)])], "")}</select>`
            : "";
        return (
          table(
            title,
            (full ? edges : edges.slice(0, 5)).map((e) => [
              other(e, d),
              label(relations, e.type),
              `<button data-edge="${e.id}" title="編集・解除">${icon("edit")}</button>`,
            ]),
          ) +
          (!full && edges.length > 5
            ? button("show", `残り ${edges.length - 5} 件を詳細で表示`, "text")
            : jump)
        );
      })
      .join("") + button("wire", "リレーションを追加", "text");
  const unlink = (u) =>
    `<button data-unlink="${u.id}" title="使用を解除">${icon("close")}</button>`;
  const traces =
    (isRequirement(n) || canTrace(n, "satisfy")
      ? button("satisfy", "充足関係を追加", "text")
      : "") +
    (isRequirement(n) || canTrace(n, "verify")
      ? button("verify", "検証関係を追加", "text")
      : "") +
    (isRequirement(n)
      ? button("verification", "検証ケースを新規作成", "text")
      : "");
  const uses =
    n.role === "def"
      ? table(
          "使用元",
          users(n).map((u) => [u, typeLabel(u), unlink(u)]),
        ) +
        button("chooseUse", "既存の使用元を指定", "text") +
        button("addUse", "使用元を追加", "text")
      : table(
          "使用先",
          n.definition
            ? [[node(n.definition), typeLabel(node(n.definition)), unlink(n)]]
            : [],
        ) +
        button("chooseDef", "既存の使用先を指定", "text") +
        button("addDef", "使用先を追加", "text");
  return {
    general: `<form class="editor" data-id="${n.id}">${fields(n, full)}</form>`,
    metadata: metadataTable(n),
    ownership: own,
    relation: links + traces,
    usage: uses,
  };
}
function panels(n, full) {
  return Object.entries(panelBodies(n, full))
    .map(([key, body]) => panel(key, ...paneDefs[key], body, full))
    .join("");
}
function actorError(n) {
  const assistance = guideError(n) || branchError(n);
  if (assistance) return assistance;
  const detailError = validateSpecific(n);
  if (detailError) return detailError;
  const metadataError = checkMetadata(n.metadata ?? []);
  if (metadataError) return metadataError;
  if (!n.name || /[\r\n]/.test(n.name)) return "名前を入力してください";
  if ([n.doc, n.comment].some((t) => t.includes("*/")))
    return "説明とコメントに */ は使えません";
  const aliases = [n.name, n.shortName].filter(Boolean);
  if (
    aliases.includes("Actor") ||
    n.name === n.shortName ||
    (indexForModel()
      ? aliases.some((a) =>
          activeIndex.aliases
            .get(n.parent)
            ?.get(a)
            ?.some((c) => c.id !== n.id),
        )
      : items(n.parent).some(
          (c) =>
            c.id !== n.id &&
            aliases.some((a) => a === c.name || a === c.shortName),
        ))
  )
    return "同じ所有元で名前・短縮名が重複しています。Actor は予約名です。";
  if (n.multiplicity) {
    const [lo, hi] = n.multiplicity.split("..");
    if (
      !/^(\*|\d+(\.\.(\d+|\*))?)$/.test(n.multiplicity) ||
      Number(hi) < Number(lo)
    )
      return "多重度は 1、0..1、1..* のように入力してください";
  }
  if (
    n.definition &&
    !(
      node(n.definition)?.role === "def" &&
      n.id !== n.definition &&
      compatible(node(n.definition).type, n.type)
    )
  )
    return "同種の定義を選択してください";
  if (
    n.id &&
    users(n).some((u) => n.role !== "def" || !compatible(n.type, u.type))
  )
    return "使用元を解除してから変更してください";
}
function readFields(form, n, changed) {
  const values = Object.fromEntries(new FormData(form));
  const result = { ...n };
  for (const k of [
    "name",
    "type",
    "parent",
    "doc",
    "role",
    "definition",
    "comment",
    "shortName",
    "color",
    "multiplicity",
  ])
    if (
      k in values &&
      (!changed ||
        k === changed ||
        (k === "definition" && ["type", "role"].includes(changed)))
    )
      result[k] = values[k].trim();
  if (result.role === "def") {
    result.definition = "";
    result.multiplicity = "";
  }
  if (n.type) readSpecific(form, result, changed);
  if (n.type) readGuide(form, result, changed);
  return result;
}
function nameError(n) {
  if (["file", "directory"].includes(n.kind)) {
    const invalid = diskNameError(n.name);
    if (invalid) return invalid;
    if (
      model.entries.some(
        (e) =>
          e.parent === n.parent &&
          e.id !== n.id &&
          e.name.toLowerCase() === n.name.toLowerCase(),
      )
    )
      return "同じ名前のファイルまたはフォルダーがあります。";
    if (
      folderSession &&
      ["file", "directory"].includes(entry(n.id)?.kind) &&
      entry(n.id).name !== n.name &&
      entry(n.id).name.toLowerCase() === n.name.toLowerCase()
    )
      return "大文字と小文字だけを変更する場合は、一度別の名前で保存してください。";
  }
  if (n.kind === "package" && model.assist) {
    if (!phaseOf(n.name) && n.customName !== true)
      return "パッケージ名は 数字_工程_文字列 にしてください。自由名は「自身で入力」で設定できます。";
    const err = branchError(n);
    if (err) return err;
  }
  if (
    n.imports !== undefined &&
    (!Array.isArray(n.imports) ||
      n.imports.some(
        (s) =>
          typeof s !== "string" ||
          !/^(?:(?:private|public) )?import [^;{}\r\n]+$/.test(s),
      ))
  )
    return "import 宣言を確認してください";
  if (n.doc != null && (typeof n.doc !== "string" || n.doc.includes("*/")))
    return "説明に */ は使えません";
  if (
    n.kind === "view" &&
    (n.name === "Actor" ||
      children(n.parent).some((c) => [c.name, c.shortName].includes(n.name)))
  )
    return "ビュー名が同じパッケージの要素と重複しています";
  if (
    !n.name ||
    /[\r\n]/.test(n.name) ||
    (n.kind === "file" && !/^.+\.sysml$/.test(n.name))
  )
    return "名前を確認してください。ファイルの拡張子は .sysml です。";
  if (
    byKind(n.kind).some(
      (o) => o.id !== n.id && o.name === n.name && o.parent === n.parent,
    )
  )
    return "同じ名前が既にあります";
}
let pointerHeld = false;
document.addEventListener("pointerdown", () => (pointerHeld = true), true);
for (const event of ["pointerup", "pointercancel"])
  document.addEventListener(event, () => (pointerHeld = false), true);
function afterEdit(form, field) {
  persist();
  // A blur can precede a click on another field or command. Preserve that target.
  const update = () => {
    if (!form.isConnected) return;
    if (reference.open) {
      reference.addEventListener("close", update, { once: true });
      return;
    }
    const focused = document.activeElement;
    if (!field.hidden && focused.closest(".editor") && focused !== field) {
      focused.addEventListener("blur", () => setTimeout(update, 0), {
        once: true,
      });
      return;
    }
    refresh();
  };
  if (!pointerHeld) {
    if (field.matches("textarea,input[type=text],input:not([type])"))
      return setTimeout(update, 0);
    return update();
  }
  function finish() {
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
    setTimeout(update, 0);
  }
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
}
document.addEventListener("submit", (e) => {
  if (e.target.matches(".editor")) {
    e.preventDefault();
    document.activeElement.blur();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.matches(".jump") && e.target.value)
    return openTab(e.target.value);
  const form = e.target.closest(".editor,.create");
  if (!form) return;
  const f = form.elements,
    n = get(form.dataset.id);
  if (form.classList.contains("create") && e.target.name === "parent") {
    const kinds = guidedKinds(get(f.parent.value));
    if (!kinds.includes(f.type.value) && kinds.length) f.type.value = kinds[0];
    f.type.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (["role", "type"].includes(e.target.name)) {
    form
      .querySelectorAll(".usage")
      .forEach((el) => (el.hidden = f.role.value === "def"));
    f.definition.nextElementSibling.disabled = f.role.value === "def";
    f.definition.innerHTML = defOptions(
      f.type.value,
      n?.id,
      f.definition.value,
      true,
      f.parent?.value ?? n?.parent,
    );
    syncReference(f.definition);
    const specific = form.querySelector(".specific");
    const pending = {
      ...n,
      parent: f.parent?.value ?? n?.parent,
      type: f.type.value,
      role: f.role.value,
    };
    readSpecific(form, pending);
    specific.innerHTML = specificFields(pending);
    specific.querySelectorAll("select[hidden]").forEach(syncReference);
    configureAssist(form, n || pending);
  }
  if (e.target.name === "scalar" && e.target.value) {
    f.definition.value = "";
    syncReference(f.definition);
  }
  if (e.target.name === "definition" && e.target.value && f.scalar)
    f.scalar.value = "";
  if (!n) return;
  if (
    e.target.name === "specGroup" &&
    guidedRequirement(n) &&
    !e.target.value.trim()
  ) {
    alert("仕様グループを入力してください。");
    e.target.value = n.specGroup;
    return;
  }
  const data = readFields(form, n, e.target.name);
  const error = n.type ? actorError(data) : nameError(data);
  if (error) {
    alert(error);
    refresh();
    return;
  }
  commit(
    () => {
      changeOwnershipOrName(n, () => {
        for (const key of Object.keys(n))
          if (!Object.hasOwn(data, key)) delete n[key];
        Object.assign(n, data);
      });
      if (n.id === model.entries[0].id) {
        model.name = n.name;
        const file = conventionFile(model);
        if (file) file.name = conventionName(n.name);
      }
    },
    () => afterEdit(form, e.target),
  );
});

function endpoint(name, d, value) {
  return referenceField(
    directions[d],
    name,
    options(choices(model.nodes), value),
  );
}
function relationType(name, value) {
  return `<label>リレーション種類<select name="${name}">${options(names(relations), value)}</select></label>`;
}
const dialog = $("dialog");
function modal(title, html, submit, accept = "追加", remove) {
  dialog.innerHTML = `<form><h2>${esc(title)}</h2>${html}<p id="error"></p><div class="actions">${remove ? '<button type="button" class="danger">解除</button><span class="space"></span>' : ""}<button type="button" id="cancel">キャンセル</button><button class="primary">${accept}</button></div></form>`;
  $("#cancel").onclick = () => dialog.close();
  if (remove)
    $("dialog .actions .danger").onclick = () => {
      remove();
      dialog.close();
    };
  $("dialog form").onsubmit = (e) => {
    e.preventDefault();
    const result = submit(Object.fromEntries(new FormData(e.target)));
    function finish(error) {
      if (error) {
        $("#error").textContent = error;
        $("#error").scrollIntoView({ block: "center" });
      } else dialog.close();
    }
    if (result instanceof Promise) {
      const form = e.target;
      form.inert = true;
      result
        .then(finish)
        .catch((err) =>
          finish(
            err.name === "AbortError"
              ? "保存先の選択をキャンセルしました。"
              : err.message,
          ),
        )
        .finally(() => (form.inert = false));
    } else finish(result);
  };
  dialog.querySelectorAll(".reference-field select").forEach(syncReference);
  dialog.showModal();
}
function record(d, id, kind = "dependency") {
  return `<div class="record">${endpoint("target", d, id)}${relationType("relation", kind)}<button type="button" data-drop title="行を削除">${icon("trash")}</button></div>`;
}
function newActor(action, linkedRequirement) {
  const n = current(),
    base = workingOwner();
  const parent =
    action === "child" || (action === "attribute" && n)
      ? selected
      : ["incoming", "outgoing", "nextAction"].includes(action)
        ? n.parent
        : linkedRequirement
          ? verificationOwner(base).id
          : base.id;
  const bind = action === "addUse" || action === "addDef";
  const allowed = guidedKinds(get(parent));
  const type = bind
    ? n.type
    : action === "nextAction"
      ? "action"
      : ["attribute", "requirement", "verification"].includes(action)
        ? action
        : allowed[0];
  if (!allowed.includes(type))
    return alert(
      "この所有元には追加できません。工程や要求の階層を確認してください。",
    );
  const draft = {
    name: "",
    color: ownerColor({ id: uid() }),
    parent,
    role: action === "addDef" ? "def" : "usage",
    type,
    definition: action === "addUse" ? n.id : "",
    subject: linkedRequirement?.subject || "",
    subjectName: linkedRequirement?.subjectName || "",
    doc: "",
    shortName: "",
    comment: "",
    multiplicity: "",
  };
  const records = directions
    .map((title, d) => {
      const preset = action === (d ? "incoming" : "outgoing");
      const first =
        !d && action === "nextAction"
          ? record(d, selected, "succession")
          : d && linkedRequirement
            ? record(d, linkedRequirement.id, "verify")
            : preset
              ? record(d, selected)
              : "";
      return `<div class="records" data-dir="${d}"><div class="line"><b>${title}</b><span class="space"></span><button type="button" class="text" data-record="${d}" ${model.nodes.length ? "" : "disabled"}>${icon("plus")}行を追加</button></div><div class="rows">${first}</div></div>`;
    })
    .join("");
  modal(
    bind || action === "nextAction"
      ? commands[action][0] + " · " + n.name
      : ["attribute", "requirement", "verification"].includes(action)
        ? commands[action][0] +
          (linkedRequirement ? " · " + linkedRequirement.name : "")
        : "新規要素を追加",
    '<div class="grid">' +
      fields(draft, true) +
      "</div>" +
      metadataEditor([]) +
      records,
    () => {
      const data = readFields($("dialog form"), draft);
      if (
        guidedRequirement(data) &&
        $("dialog [name=level]").value === "仕様" &&
        !data.specGroup
      )
        return "仕様グループを入力してください。";
      data.metadata = readMetadata();
      if (
        bind &&
        (!compatible(data.type, n.type) ||
          data.role === n.role ||
          (action === "addUse" && data.definition !== n.id))
      )
        return "選択した要素と対応する種類・宣言・参照先を指定してください";
      const error = actorError(data);
      if (error) return error;
      if (
        action === "addDef" &&
        n.definition &&
        !confirm(
          "現在の使用先「" +
            node(n.definition).name +
            "」を新しい定義に変更しますか？",
        )
      )
        return "使用先の変更を取り消しました";
      const id = uid(),
        edges = [];
      for (const row of dialog.querySelectorAll(".record")) {
        const target = row.querySelector("[name=target]").value;
        const type = row.querySelector("[name=relation]").value;
        const [from, to] =
          row.closest(".records").dataset.dir === "0"
            ? [target, id]
            : [id, target];
        if (
          edges.some((e) => e.from === from && e.to === to && e.type === type)
        )
          return "リレーションが重複しています";
        const invalid = relationError(
          type,
          from === id ? data : node(from),
          to === id ? data : node(to),
        );
        if (invalid) return invalid;
        edges.push({ id: uid(), type, from, to });
      }
      commit(() => {
        const owner = get(data.parent);
        const pkg = ensurePackage(owner);
        if (owner.kind === "file") data.parent = pkg.id;
        const pos = vacant(pkg);
        model.nodes.push({ ...data, id, ...pos });
        if (action === "addDef") {
          n.definition = id;
          delete n.scalar;
        }
        model.edges.push(...edges);
        for (const p of ancestry(node(id)).filter(
          (p) => p.type && p.id !== id,
        )) {
          expanded.add(p.id);
          more.add(p.id);
        }
        selected = id;
        if (tab !== tableTab) query = "";
        if (tab === tableTab) {
          // Keep the table open and preserve filters that still match the new row.
          prepareOutlineRow(node(id));
          if (!roots().some((root) => within(node(id), root.id)))
            activeView = pkg.id;
        } else if (tab !== traceTab) {
          showPane("workspace");
          openView(
            roots().some((root) => within(node(id), root.id))
              ? activeView
              : pkg.id,
          );
        }
      });
      if (tab === tableTab) showOutlineRow(id);
      else fit();
    },
  );
  const form = $("dialog form");
  form.className = "create";
  configureAssist(form, draft);
}
dialog.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-standard"))
    return standardMetadata(b.closest(".metadata-row"));
  if (b.hasAttribute("data-delete-field")) b.closest(".metadata-row").remove();
  if (b.hasAttribute("data-add-field")) {
    const list = dialog.querySelector(".metadata-rows");
    list.insertAdjacentHTML("beforeend", metadataRow());
    list.lastElementChild.firstElementChild.focus();
  }
  if (b.hasAttribute("data-drop")) b.closest(".record").remove();
  if (b.hasAttribute("data-record")) {
    const rows = b.closest(".records").querySelector(".rows");
    const chosen = Array.from(
      rows.querySelectorAll("[name=target]"),
      (s) => s.value,
    );
    const candidate = model.nodes.find((n) => !chosen.includes(n.id));
    rows.insertAdjacentHTML(
      "beforeend",
      record(Number(b.dataset.record), candidate?.id),
    );
    rows.lastElementChild.scrollIntoView({ block: "nearest" });
    syncReference(rows.lastElementChild.querySelector("select"));
  }
});
function usageForm() {
  const n = current();
  const isDef = n.role === "def";
  const list = isDef
    ? model.nodes.filter(
        (u) =>
          u.role === "usage" &&
          compatible(u.type, n.type) &&
          u.definition !== n.id,
      )
    : defs(n.type, n.id);
  if (!list.length)
    return alert(
      isDef
        ? "対応する使用がありません。「使用を新規作成」から追加できます。"
        : "同種の定義（def）を先に作成してください。",
    );
  chooseReference(
    isDef ? "使用元" : "使用先",
    list,
    n.definition,
    (target) => {
      const u = isDef ? node(target) : n;
      commit(() => {
        u.definition = isDef ? n.id : target;
        if (u.definition) delete u.scalar;
      });
    },
    !isDef,
  );
}
function edgeForm(from, to, e) {
  modal(
    e ? "リレーションを編集" : "リレーションを追加",
    endpoint("from", 0, from) +
      relationType("type", e?.type) +
      endpoint("to", 1, to),
    (data) => {
      if (data.from === data.to) return "異なる要素を選択してください";
      const error = relationError(data.type, node(data.from), node(data.to));
      if (error) return error;
      if (
        model.edges.some(
          (r) =>
            r !== e &&
            r.from === data.from &&
            r.to === data.to &&
            r.type === data.type,
        )
      )
        return "同じリレーションが存在します";
      commit(() => {
        if (e) Object.assign(e, data);
        else model.edges.push({ id: uid(), ...data });
      });
    },
    e ? "適用" : "追加",
    e
      ? () => commit(() => (model.edges = model.edges.filter((r) => r !== e)))
      : null,
  );
}
function download(ext, content, filename = model.name + ext) {
  const a = document.createElement("a");
  a.download = filename;
  a.href = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function position(n) {
  return entry(activeView).positions?.[n.id] ?? n;
}
function move(n, x, y) {
  const view = entry(activeView);
  const settings = graphSettings(view);
  if (settings.ownershipLines && settings.horizontal) {
    settings.positions[n.id] = { x, y };
    return;
  }
  const key = settings.ownershipLines ? "ownershipPositions" : "positions";
  view[key] ??= {};
  view[key][n.id] = { x, y };
}
function vacant(pkg) {
  const others = children(pkg.id).map(position);
  let x = 0,
    y = 0;
  while (
    others.some((p) => Math.abs(p.x - x) < 225 && Math.abs(p.y - y) < 150)
  ) {
    x += 350;
    if (x > 700) {
      x = 0;
      y += 200;
    }
  }
  return { x, y };
}
function layout() {
  return indexed(layoutIndexed);
}
function layoutIndexed() {
  const view = entry(activeView);
  const settings = graphSettings(view);
  if (settings.ownershipLines) {
    if (settings.horizontal) settings.positions = {};
    else delete view.ownershipPositions;
    return;
  }
  const list = roots();
  if (!list.length) return;
  const degree = (n) => related(n.id, 0).length + related(n.id, 1).length;
  const hub = list.sort((a, b) => degree(b) - degree(a))[0];
  move(hub, 350, 240);
  const sides = [[], []];
  for (const n of list.slice(1)) {
    const side = related(n.id, 1).some((e) => e.to === hub.id)
      ? 0
      : related(n.id, 0).some((e) => e.from === hub.id)
        ? 1
        : Number(sides[0].length > sides[1].length);
    sides[side].push(n);
  }
  sides.forEach((list, d) =>
    list.forEach((n, i) =>
      move(n, d * 700, 240 + (i - (list.length - 1) / 2) * 185),
    ),
  );
}
// Each hidden descendant inherits the closest visible row's connection point.
function cards() {
  return indexed(() => cardsIndexed());
}
function cardsIndexed() {
  const view = entry(activeView);
  if (graphSettings(view).ownershipLines) return ownershipCards(view, roots());
  const bottoms = new Map();
  const anchors = new Map(),
    boxes = [];
  for (const n of roots().sort((a, b) => position(a).y - position(b).y)) {
    const pos = position(n);
    const box = { x: pos.x, y: pos.y, height: 86, rows: "", n };
    const column = Math.floor(pos.x / 200);
    for (let i = column - 1; i <= column + 1; i++) {
      for (const [x, y] of bottoms.get(i) ?? [])
        if (Math.abs(x - box.x) < 200) box.y = Math.max(box.y, y);
    }
    boxes.push(box);
    anchors.set(n.id, { box, y: 43 });
    function row(html) {
      box.rows += html;
      box.height += 32;
    }
    function descend(parent, level, hiddenY) {
      const kids = children(parent.id);
      const limit = more.has(parent.id) ? kids.length : 3;
      for (const [i, c] of kids.entries()) {
        const visible = expanded.has(parent.id) && i < limit;
        const y = visible ? box.height + 16 : hiddenY;
        anchors.set(c.id, { box, y });
        if (!visible) {
          const stack = [...children(c.id)];
          while (stack.length) {
            const sub = stack.pop();
            anchors.set(sub.id, { box, y });
            for (const child of children(sub.id)) stack.push(child);
          }
          continue;
        }
        const toggle = children(c.id).length
          ? `<button data-expand="${c.id}">${expanded.has(c.id) ? "△" : "▽"}</button>`
          : "";
        row(
          `<div class="childrow" style="padding-left:${Math.min(level, 4) * 12}px">${toggle}<button data-node="${c.id}" title="${esc(pathName(c) + " · " + nodeCaption(c))}">${glyph(c)}<span class="cut">${esc(nodeCaption(c))}</span></button></div>`,
        );
        descend(c, level + 1, y);
      }
      if (kids.length > 3 && expanded.has(parent.id))
        row(
          `<button class="fold" data-more="${parent.id}">${more.has(parent.id) ? "表示を減らす" : "さらに表示（" + (kids.length - 3) + "）"}</button>`,
        );
    }
    if (children(n.id).length) {
      row(
        `<button class="fold" data-expand="${n.id}" aria-expanded="${expanded.has(n.id)}">${expanded.has(n.id) ? "△" : "▽"}　子要素 ${children(n.id).length}</button>`,
      );
      descend(n, 0, 102);
    }
    if (!bottoms.has(column)) bottoms.set(column, new Map());
    bottoms.get(column).set(box.x, box.y + box.height + 55);
  }
  return { anchors, boxes };
}
function transform() {
  if (!$("#stage")) return;
  $("#stage").style.transform =
    "translate(" + ox + "px," + oy + "px) scale(" + scale + ")";
  $("#percent").textContent = Math.round(scale * 100) + "%";
}
function fit() {
  const w = $("#work");
  if (!$("#stage")) return;
  const boxes = Array.from(
    $("#stage").querySelectorAll(".node,.owner-layer"),
    (el) => ({
      x: el.offsetLeft,
      y: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
    }),
  );
  if ($(".wires .edge,.wires .ownership-wire"))
    boxes.push($(".wires").getBBox());
  if (!boxes.length) boxes.push({ x: 0, y: 0, width: 884, height: 486 });
  const left = Math.min(...boxes.map((b) => b.x)),
    top = Math.min(...boxes.map((b) => b.y));
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - left;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - top;
  scale = Math.min(
    1.3,
    (w.clientWidth - 56) / width,
    (w.clientHeight - 95) / height,
  );
  scale = Math.max(0.05, scale);
  ox = (w.clientWidth - width * scale) / 2 - left * scale;
  oy = (w.clientHeight - height * scale) / 2 - top * scale - 10;
  transform();
}
function zoom(
  factor,
  x = $("#work").clientWidth / 2,
  y = $("#work").clientHeight / 2,
) {
  const next = Math.min(3, Math.max(0.05, scale * factor));
  ox = x + ((ox - x) * next) / scale;
  oy = y + ((oy - y) * next) / scale;
  scale = next;
  transform();
}

// Group endpoints and shared vertical lanes once per frame.
function routeGroups(edges, anchors) {
  const ports = new Map(),
    lanes = new Map(),
    shifts = new Map();
  const key = (p, q) =>
    [p.box.n.id, p.y, Math.sign(q.box.x - p.box.x)].join(":");
  for (const e of edges) {
    const a = anchors.get(e.from),
      b = anchors.get(e.to);
    const left = key(a, b),
      right = key(b, a);
    bucket(ports, left).push({ e, y: b.box.y + b.y });
    if (left !== right) bucket(ports, right).push({ e, y: a.box.y + a.y });
    if (Math.abs(a.box.y + a.y - b.box.y - b.y) > 30)
      bucket(lanes, (a.box.x + b.box.x) / 2 + 92).push(e);
  }
  for (const [k, list] of ports) {
    list.sort((a, b) => a.y - b.y);
    ports.set(
      k,
      new Map(list.map(({ e }, i) => [e, (i + 1) / (list.length + 1) - 0.5])),
    );
  }
  for (const list of lanes.values())
    list.forEach((e, i) =>
      shifts.set(
        e,
        (i - (list.length - 1) / 2) * Math.min(14, 65 / list.length),
      ),
    );
  return {
    shifts,
    offset: (e, p, q) => (p.y === 43 ? 68 : 25) * ports.get(key(p, q)).get(e),
  };
}
function route(e, anchors, groups, labels) {
  const start = anchors.get(e.from),
    end = anchors.get(e.to);
  const a = start.box,
    b = end.box;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const tree = graphSettings(entry(activeView)).ownershipLines;
  const vertical =
    (!tree || Math.abs(dy) < 280) &&
    Math.abs(dx) < 200 &&
    start.y === 43 &&
    end.y === 43 &&
    a.height === 86 &&
    b.height === 86;
  const sign = Math.sign(vertical ? dy : dx) || 1;
  const offset = (p, d) => groups.offset(e, p, d ? end : start);
  const shift = tree ? 36 : 0;
  const x = a.x + 92 + (vertical ? shift : 92 * sign),
    y = a.y + start.y + (vertical ? 43 * sign : offset(start, true));
  const X = b.x + 92 - (vertical ? -shift : 92 * sign),
    Y = b.y + end.y + (vertical ? -43 * sign : offset(end, false));
  const center = (x + X) / 2;
  const mid = center + (groups.shifts.get(e) ?? 0),
    h = (y + Y) / 2;
  let line = vertical
    ? "M" + x + " " + y + " V" + h + " H" + X + " V" + Y
    : "M" + x + " " + y + " H" + mid + " V" + Y + " H" + X;
  let lx = mid,
    ly = h;
  if (!vertical && Math.abs(dx) < 200) {
    lx = Math.max(a.x, b.x) + 238;
    ly = y === Y ? y + 24 : h;
    line = `M${a.x + 184} ${y} H${lx} V${ly} h12 V${Y} H${b.x + 184}`;
  } else if (tree && Math.abs(dx) > 400 && Math.abs(dy) < 100) {
    ly = Math.min(a.y, b.y) - 35;
    line = `M${a.x + 128} ${a.y} V${ly} H${b.x + 128} V${b.y}`;
  }
  const width = e.type.length * 8 + 14;
  // Keep labels on their own vertical segment when parallel paths cross.
  const clear = (y) => {
    const col = Math.floor(lx / 128),
      row = Math.floor(y / 28);
    for (let i = col - 1; i <= col + 1; i++)
      for (let j = row - 1; j <= row + 1; j++) {
        const near = labels.get(i + ":" + j);
        if (
          near?.some(
            (p) =>
              Math.abs(p.x - lx) <= (width + p.width) / 2 + 3 &&
              Math.abs(p.y - y) <= 27,
          )
        )
          return false;
      }
    return true;
  };
  for (
    let distance = 0;
    distance < Math.min(Math.abs(y - Y) / 2, 28 * labels.size + 1, 560);
    distance += 14
  ) {
    if (clear(ly + distance)) {
      ly += distance;
      break;
    }
    if (clear(ly - distance)) {
      ly -= distance;
      break;
    }
  }
  bucket(labels, Math.floor(lx / 128) + ":" + Math.floor(ly / 28)).push({
    x: lx,
    y: ly,
    width,
  });
  return `<g data-edge="${e.id}" class="edge"><title>${esc(node(e.from).name)} → ${esc(node(e.to).name)} · ${label(relations, e.type)}</title><path d="${line}" fill="none" stroke="transparent" stroke-width="16"/><path d="${line}" fill="none" stroke="#758aa4" stroke-width="1.65" ${e.type === "dependency" ? 'stroke-dasharray="6 4"' : ""} marker-end="url(#tip)"/><rect x="${lx - width / 2}" y="${ly - 12}" width="${width}" height="24" rx="5" fill="#fafcfe" stroke="#dce4ee"/><text x="${lx}" y="${ly + 5}" text-anchor="middle" font-size="14" fill="#465e79">${e.type}</text></g>`;
}
function highlightSelection() {
  for (const el of work.querySelectorAll(".node.selected,.childrow.active"))
    el.classList.remove("selected", "active");
  const button = work.querySelector('[data-node="' + selected + '"]');
  if (button) {
    const row = button.closest(".childrow");
    if (row) row.classList.add("active");
    else button.closest(".node").classList.add("selected");
  }
}
function draw() {
  return indexed(() => drawIndexed());
}
function drawIndexed() {
  const { anchors, boxes } = cards();
  const view = entry(activeView);
  const settings = graphSettings(view);
  const ownership = settings.ownershipLines
    ? ownershipWires(anchors, boxes)
    : "";
  const labels = new Map();
  const edges = model.edges.filter(
    (e) =>
      (settings.visible?.has(e.type) ?? view.lines !== false) &&
      anchors.has(e.from) &&
      anchors.has(e.to),
  );
  const span = (e) =>
    Math.abs(
      anchors.get(e.from).box.y +
        anchors.get(e.from).y -
        anchors.get(e.to).box.y -
        anchors.get(e.to).y,
    );
  edges.sort((a, b) => span(a) - span(b));
  const routing = routeGroups(edges, anchors);
  const stage = $("#stage");
  const wires = `<svg class="wires"><defs><marker id="tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M1 1L7 4 1 7" fill="none" stroke="#758aa4" stroke-width="1.2"/></marker></defs>${ownership}${edges.map((e) => route(e, anchors, routing, labels)).join("")}</svg>`;
  const nodes = boxes.map(
    ({ n, x, y, height, rows }) =>
      `${view.layers === false ? "" : ownerLayer(n, x, y, anchors)}<div class="node" style="left:${x}px;top:${y}px;height:${height}px;--c:${types[n.type][1]}"><button class="mainNode" data-node="${n.id}" title="${esc(pathName(n))} · ${typeLabel(n)} · ${roleLabel(n)} · ${esc(nodeCaption(n))}"><div>${glyph(n)}${n.type.slice(0, 3)}${n.role === "def" ? " def" : ""}</div><span class="node-title">${esc(nodeCaption(n))}</span></button>${rows}</div>`,
  );
  // Reuse unchanged cards and wires on property edits and layout updates.
  const previous = stage.cardsHTML;
  if (!previous || previous.length !== nodes.length) {
    stage.innerHTML =
      wires +
      nodes
        .map(
          (html) =>
            '<div class="card-slot" style="display:contents">' +
            html +
            "</div>",
        )
        .join("");
  } else {
    if (wires !== stage.wiresHTML) stage.firstElementChild.outerHTML = wires;
    nodes.forEach((html, i) => {
      if (html !== previous[i]) stage.children[i + 1].innerHTML = html;
    });
  }
  stage.cardsHTML = nodes;
  stage.wiresHTML = wires;
  highlightSelection();
  transform();
}
function validate(input) {
  const m = upgrade(input);
  if (m.assist !== undefined && typeof m.assist !== "boolean") throw Error();
  if (
    typeof m.name !== "string" ||
    !Array.isArray(m.entries) ||
    !Array.isArray(m.nodes) ||
    !Array.isArray(m.edges)
  )
    throw Error();
  const ids = new Set(["code"]);
  for (const v of [...m.nodes, ...m.entries, ...m.edges]) {
    if (typeof v.id !== "string" || !/^[-\w]+$/.test(v.id) || ids.has(v.id))
      throw Error();
    ids.add(v.id);
  }
  const previous = model;
  try {
    model = m;
    return indexed(() => {
      if (!byKind("file").length) throw Error();
      if (byKind("conventions").length > 1)
        throw Error("記述規約は1件までです。");
      for (const item of [...m.nodes, ...m.entries]) {
        if (
          typeof item.name !== "string" ||
          !item.name.trim() ||
          typeof item.parent !== "string"
        )
          throw Error();
        let depth = 0;
        for (let p = item; p.parent; p = get(p.parent))
          if (!get(p.parent) || ++depth > 300) throw Error();
      }
      for (const item of m.entries) {
        const parents = {
          conventions: ["directory"],
          directory: ["", "directory"],
          file: ["directory"],
          package: ["file", "package"],
          view: ["package", "file"],
        };
        if (
          item.type ||
          (item.kind === "view" && !viewOwner(entry(item.parent))) ||
          !Object.hasOwn(kinds, item.kind) ||
          !parents[item.kind].includes(item.parent ? get(item.parent).kind : "")
        )
          throw Error();
        const err = nameError(item);
        if (err) throw Error(item.name + "　" + err);
        if (
          item.kind === "conventions" &&
          (item.parent !== m.entries[0].id ||
            item.name !== conventionName(m.name) ||
            (item.previousContent !== undefined &&
              typeof item.previousContent !== "string") ||
            (item.content !== undefined && typeof item.content !== "string"))
        )
          throw Error("記述規約の保存先・名前・本文を確認してください。");
        if (
          item.targets !== undefined &&
          (!Array.isArray(item.targets) ||
            item.targets.some((id) => typeof id !== "string"))
        )
          throw Error();
        if (item.draft != null && typeof item.draft !== "string") throw Error();
        if (
          item.ownershipLines !== undefined &&
          typeof item.ownershipLines !== "boolean"
        )
          throw Error();
        for (const positions of [item.positions, item.ownershipPositions]) {
          if (positions === undefined) continue;
          if (
            !positions ||
            typeof positions !== "object" ||
            Array.isArray(positions)
          )
            throw Error();
          for (const p of Object.values(positions))
            if (![p.x, p.y].every(Number.isFinite)) throw Error();
        }
      }
      for (const n of m.nodes) {
        if (
          n.kind ||
          !Object.hasOwn(types, n.type) ||
          !["usage", "def"].includes(n.role) ||
          !(node(n.parent) || entry(n.parent)?.kind === "package") ||
          ![n.x, n.y].every(Number.isFinite)
        )
          throw Error();
        if (
          ![n.doc, n.comment, n.definition, n.shortName, n.multiplicity].every(
            (s) => typeof s === "string",
          ) ||
          (n.role === "def" && (n.multiplicity || n.definition))
        )
          throw Error();
        const err = actorError(n);
        if (err) throw Error(n.name + "　" + err);
      }
      for (const e of m.edges)
        if (
          !node(e.from) ||
          !node(e.to) ||
          e.from === e.to ||
          !Object.hasOwn(relations, e.type) ||
          relationError(e.type, node(e.from), node(e.to))
        )
          throw Error();
      const file = conventionFile(m);
      if (file && file.content === undefined)
        file.content = generateConventions(m);
      return m;
    });
  } finally {
    model = previous;
  }
}
function install(m) {
  displayOverrides.clear();
  upgradeConventions(m);
  resetTrace();
  foldedRows.clear();
  extraRows.clear();
  model = m;
  selected = m.nodes[0]?.id ?? defaultScope().id;
  const owner = pkgOf(get(selected));
  activeView = owner
    ? (byKind("view").find((v) => v.parent === owner.id)?.id ?? owner.id)
    : selected;
  tab = tableTab;
  tabs = [tableTab, activeView, codeId(ownerOf(get(selected), "file"))];
  query = "";
  explorerFilter = searchModel();
  collapsed.clear();
  expanded.clear();
  more.clear();
}
$("#file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  try {
    const m = validate(JSON.parse(await f.text()));
    if (confirm("「" + m.name + "」を開いて現在の作業を置き換えますか？")) {
      await finishPrevious();
      replaceProject(m);
    }
  } catch (e) {
    alert("旧プロジェクトを読み込めませんでした。" + e.message);
  }
};
function createEntry(kind, viewDraft) {
  const parentKind = {
    directory: "directory",
    file: "directory",
    package: "file",
    view: "package",
  }[kind];
  const base = get(selected);
  const owner =
    kind === "package" && pkgOf(base)
      ? pkgOf(base)
      : kind === "view"
        ? (get(viewDraft?.ownerId) ?? workingOwner())
        : (ownerOf(base, parentKind) ??
          byKind(parentKind).find((o) => within(o, selected)) ??
          byKind(parentKind)[0]);
  modal(
    commands[kind][0],
    picker(
      "parent",
      owner.id,
      (p) =>
        kind === "view"
          ? viewOwner(p)
          : p.kind === parentKind ||
            (kind === "package" && p.kind === "package"),
      "所有元",
    ) +
      (kind === "package" && model.assist
        ? packageFields(null, owner)
        : nameField({ name: "" })) +
      (kind === "view"
        ? viewFields(viewDraft ?? { targets: [] })
        : ""),
    (data) => {
      const item = {
        parent: data.parent,
        name: data.name.trim(),
        id: uid(),
        kind,
      };
      if (kind === "package" && model.assist) {
        const error = applyPackageFields(item, data);
        if (error) return error;
      }
      if (kind === "view") {
        const draft = readView(dialog.querySelector(".view-options"));
        const error = validateViewDraft(draft);
        if (error) return error;
        Object.assign(item, draft);
      }
      if (kind === "file" && item.name && !item.name.endsWith(".sysml"))
        item.name += ".sysml";
      const err = nameError(item);
      if (err) return err;
      commit(() => {
        if (kind === "package") insertPackage(item);
        else model.entries.push(item);
        selected = item.id;
        if (tab === tableTab && kind !== "view") {
          prepareOutlineRow(item);
          if (isView(item.id)) activeView = item.id;
        } else {
          query = "";
          if (isView(item.id)) openView(item.id);
        }
      });
      if (tab === tableTab) showOutlineRow(item.id);
      else fit();
    },
  );
  if (kind === "view") initViewFields(dialog.querySelector(".view-options"));
  if (kind === "package" && model.assist) bindPackageFields();
}
function removeActor() {
  const gone = new Set(
    model.nodes.filter((n) => within(n, selected)).map((n) => n.id),
  );
  const uses = model.nodes.filter(
    (n) => (gone.has(n.definition) || gone.has(n.subject)) && !gone.has(n.id),
  );
  if (
    confirm(
      "「" +
        current().name +
        "」と配下の計 " +
        gone.size +
        " 件、関連する結線を削除しますか？" +
        (uses.length
          ? " 定義・対象の参照を持つ " +
            uses.length +
            " 件から該当の参照も解除します。"
          : ""),
    )
  )
    commit(() => {
      selected = current().parent;
      for (const v of byKind("view"))
        if (v.targets) v.targets = v.targets.filter((id) => !gone.has(id));
      for (const u of uses) {
        if (gone.has(u.definition)) u.definition = "";
        if (gone.has(u.subject)) u.subject = "";
      }
      for (const v of model.entries)
        for (const positions of [v.positions, v.ownershipPositions])
          if (positions) for (const id of gone) delete positions[id];
      model.nodes = model.nodes.filter((n) => !gone.has(n.id));
      model.edges = model.edges.filter(
        (e) => !gone.has(e.from) && !gone.has(e.to),
      );
      if (gone.has(tab)) openView(activeView);
    });
}
function newProject() {
  const choices = Object.entries(projectPresets)
    .map(
      ([id, preset]) =>
        `<label class="preset-option">
      <input type="radio" name="preset" value="${id}" ${id === "simple" ? "checked" : ""}>
      <span><b>${esc(preset.title)}</b>${esc(preset.description)}</span>
    </label>`,
    )
    .join("");
  const html = `<label>プロジェクト名<input required name="name" maxlength="100" autofocus></label>
    <div class="project-options">
    <label class="check"><input type="checkbox" name="disk" ${canUseFolders() ? "checked" : "disabled"}>フォルダーに自動保存</label>
    <label class="check"><input type="checkbox" name="assist" checked>補助モードを有効にする</label>
    <label class="check"><input type="checkbox" name="conventions">記述規約（.md）を作成する</label>
    </div>
    <div class="sub" id="disk-hint"></div>
    <div class="sub" id="convention-hint"></div>
    <div class="preset-layout">
      <fieldset><legend>ツリーのプリセット</legend>${choices}</fieldset>
      <div class="preview">
        <div class="line"><b>プレビュー</b><span class="space"></span><span id="counts"></span></div>
        <p id="preset-guide"></p>
        <div class="line preview-tools">
          <button type="button" class="text" data-preview="expand">すべて展開</button>
          <button type="button" class="text" data-preview="collapse">折り畳む</button>
          <span class="space"></span>
          <label class="check"><input type="checkbox" name="showViews" checked>ビュー名を表示</label>
        </div>
        <div id="preview-tree" tabindex="0" aria-label="作成するツリー"></div>
      </div>
    </div>
    <p class="sub">空のファイルはダブルクリックで開けます。最初の要素を追加するとファイル名に合わせてパッケージを作成します。</p>`;
  let draft;
  modal(
    "新規プロジェクト",
    html,
    ({ name }) => {
      name = name.trim();
      if (!name) return "プロジェクト名を入力してください";
      if (diskNameError(name)) return diskNameError(name);
      draft.name = name;
      draft.entries[0].name = name;
      const file = conventionFile(draft);
      if (file) {
        file.name = conventionName(name);
        file.content = generateConventions(draft);
      }
      if (form.elements.disk.checked) return createProjectFolder(draft);
      if (folderSession)
        return finishPrevious().then(() => replaceProject(draft));
      replaceProject(draft);
    },
    "作成",
  );
  const form = $("dialog form");
  const name = form.elements.namedItem("name");
  const preview = $("#preview-tree");
  const folded = new Set();
  function drawPreview() {
    const children = new Map();
    for (const item of draft.entries) {
      if (!form.elements.showViews.checked && item.kind === "view") continue;
      if (!children.has(item.parent)) children.set(item.parent, []);
      children.get(item.parent).push(item);
    }
    function row(item, level) {
      const list = children.get(item.id) || [];
      const open = !folded.has(item.id);
      const toggle = list.length
        ? `<button type="button" data-preview-item="${item.id}" aria-expanded="${open}" aria-label="${open ? "折り畳む" : "展開"}">${icon(open ? "down" : "next")}</button>`
        : "<i></i>";
      const cross = item.targets
        ? `<small title="${esc(item.targets.map((id) => draft.entries.find((e) => e.id === id).name).join("、"))}">横断</small>`
        : "";
      return (
        `<div style="padding-left:${level * 16}px">${toggle}${glyph(item)}<span>${esc(item.name)}</span>${cross}</div>` +
        (open ? list.map((child) => row(child, level + 1)).join("") : "")
      );
    }
    preview.innerHTML = row(draft.entries[0], 0);
  }
  function updatePreview() {
    const preset = projectPresets[form.elements.preset.value];
    draft = presetProject(name.value.trim() || "プロジェクト名", preset);
    prepareAssistance(draft, form.elements.assist.checked);
    if (form.elements.conventions.checked) addConventions(draft);
    updateHint();
    $("#preset-guide").textContent = preset.guide;
    const count = (kind) => draft.entries.filter((e) => e.kind === kind).length;
    form.elements.showViews.closest("label").hidden = !count("view");
    $("#counts").textContent =
      count("directory") -
      1 +
      " フォルダー · " +
      count("file") +
      " ファイル · " +
      count("package") +
      " パッケージ · " +
      count("view") +
      " ビュー" +
      (conventionFile(draft) ? " · 1 規約" : "");
    folded.clear();
    drawPreview();
    preview.scrollTop = preview.scrollLeft = 0;
  }
  form.addEventListener("click", (e) => {
    const data = e.target.closest("button")?.dataset;
    if (!data) return;
    const id = data.previewItem;
    if (id) folded[folded.has(id) ? "delete" : "add"](id);
    else if (data.preview) {
      folded.clear();
      if (data.preview === "collapse")
        for (const item of draft.entries.slice(1)) folded.add(item.id);
    } else return;
    drawPreview();
  });
  form.onchange = (e) => {
    if (e.target.name === "disk") updateHint();
    if (["preset", "assist", "conventions"].includes(e.target.name))
      updatePreview();
    if (e.target.name === "showViews") drawPreview();
  };
  name.oninput = () => {
    draft.entries[0].name = name.value.trim() || "プロジェクト名";
    const file = conventionFile(draft);
    if (file) file.name = conventionName(draft.entries[0].name);
    updateHint();
    drawPreview();
  };
  function updateHint() {
    $("dialog .primary").textContent = form.elements.disk.checked
      ? "保存先を選んで作成"
      : "作成";
    $("#disk-hint").textContent = form.elements.disk.checked
      ? "選択した保存先に「" +
        draft.entries[0].name +
        "」フォルダーを作り、編集を随時ファイルに保存します。"
      : canUseFolders()
        ? "ブラウザー内で作業します。あとから「ファイル → フォルダーに保存」でフォルダーを選べます。"
        : "フォルダーへの自動保存には PC 版の Edge または Chrome を使用してください。";
    const file = conventionFile(draft);
    $("#convention-hint").textContent = file
      ? file.name +
        " を直下に作成します。" +
        (draft.assist
          ? "工程別の用途・USDM・関係の選び方・AI向けSysML記述例を含みます。"
          : "補助モードがオフのため、見出しだけを作成します。")
      : "補助モードと記述規約は作成後も「プロジェクト」から設定できます。";
  }
  updatePreview();
}
function run(a) {
  switch (a) {
    case "mcpSetup":
    case "mcpTools":
    case "mcpCheck":
    case "gitStatus":
    case "gitCommit":
    case "gitLog":
    case "connectBridge":
      return openIntegration(a);
    case "saveStatus":
      if (folderSession?.error) alert(folderSession.error.message);
      return;
    case "conventions":
      return openConventions();
    case "assist":
      return toggleAssistance();
    case "review":
      return reviewAssistance();
    case "editPhase":
      return editPackage(entry(selected));
    case "guide":
      return showGuide();
    case "importCode":
      return importCode();
    case "nextAction":
      return newActor(a);
    case "trace":
      return openTab(traceTab);
    case "satisfy":
    case "verify":
      return addTrace(a, current());
    case "attribute":
    case "requirement":
    case "verification":
      return newActor(
        a,
        a === "verification" && isRequirement(current()) ? current() : null,
      );
    case "table":
      return focusOutline(selected);
    case "resetLayout":
      return resetLayout();
    case "relocate":
      return relocate(get(selected));
    case "fresh":
      return newProject();
    case "open":
      return withFolderAction(() => openProjectFolder());
    case "reloadFolder":
      return withFolderAction(() => openProjectFolder(true));
    case "openLegacy":
      return $("#file").click();
    case "save":
      return withFolderAction(saveProjectFolder);
    case "saveAs":
      return withFolderAction(() => createProjectFolder(model));
    case "export": {
      const f = codeFile(tab);
      if (f) {
        if (f.draft != null)
          return alert("コードをモデルに反映してから出力してください。");
        return download(
          ".sysml",
          f.sourceBase === sysml(f) ? f.source : sysml(f),
          f.name,
        );
      }
      return download(".sysml", sysml());
    }
    case "undo":
      return historyStep(undo, redo);
    case "redo":
      return historyStep(redo, undo);
    case "directory":
    case "file":
    case "package":
    case "view":
      return createEntry(a);
    case "chooseUse":
    case "chooseDef":
      return usageForm();
    case "addUse":
    case "addDef":
    case "add":
    case "child":
    case "incoming":
    case "outgoing":
      return newActor(a);
    case "show":
      return openTab(selected);
    case "code":
      return openTab(
        codeId(
          ownerOf(get(selected), "file") ??
            byKind("file").find((f) => within(f, selected)) ??
            byKind("file")[0],
        ),
      );
    case "graph":
      return openTab(isView(selected) ? selected : activeView);
    case "edit": {
      if (isConventions(selected)) return openConventions();
      showPane("general");
      return $("#general input[name=name]").select();
    }
    case "remove":
      if (current()) removeActor();
      break;
    case "wire": {
      const from = current()?.id ?? model.nodes[0].id;
      return edgeForm(from, model.nodes.find((n) => n.id !== from).id);
    }
    case "zoomIn":
      return zoom(1.15);
    case "zoomOut":
      return zoom(1 / 1.15);
    case "fit":
    case "layout":
      showPane("workspace");
      if (!isView(tab)) openView(activeView);
      if (a === "layout" && graphSettings(entry(activeView)).horizontal) {
        layout();
        draw();
      } else if (a === "layout") commit(layout);
      else refresh();
      fit();
      break;
  }
}
function editEdge(id) {
  const e = model.edges.find((r) => r.id === id);
  edgeForm(e.from, e.to, e);
}
function select(id) {
  if (node(tab) && node(id)) return switchDetail(id);
  selected = id;
  if (
    isView(tab) &&
    !ancestry(get(id))
      .slice(0, -1)
      .some((p) => collapsed.has(p.id))
  )
    return render(true);
  if (node(tab) && tab !== id) openView(activeView);
  refresh();
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("button,[data-edge]");
  if (t?.dataset.submenu) return showSubmenu(t);
  if (t?.dataset.togglePane) {
    togglePane(t.dataset.togglePane);
    $("#menu").innerHTML = menuItems(menus.表示);
    return;
  }
  dismissMenus();
  if (!t && e.target.closest("#work.graph") && !drag && !skipClick)
    return select(activeView);
  if (!t || reference.open || t.closest("#reference")) return;
  if (t.hasAttribute("data-reference")) return browseReference(t);
  if (t.hasAttribute("data-display-options")) return displayOptions(entry(tab));
  if (dialog.open) return;
  const d = t.dataset;
  if (d.showPane) return showPane(d.showPane);
  if (t.hasAttribute("data-switch"))
    return chooseReference("表示する要素", model.nodes, tab, switchDetail);
  if (d.metadata) return editMetadata(node(d.metadata));
  if (d.menu) {
    const r = t.getBoundingClientRect();
    return popup(menus[d.menu], r.left, r.bottom);
  }
  if (d.act) return run(d.act);
  if (d.tab) {
    if (e.target.closest("[data-close]")) return closeTab(d.tab);
    return openTab(d.tab);
  }
  if (d.edge) return editEdge(d.edge);
  if (d.jump)
    return entry(d.jump)?.kind === "directory"
      ? select(d.jump)
      : openTab(d.jump);
  if (d.unlink) return commit(() => (node(d.unlink).definition = ""));
  if (d.expand || d.more) {
    const id = d.expand || d.more,
      set = d.expand ? expanded : more;
    if (set.has(id)) set.delete(id);
    else set.add(id);
    draw();
    fit();
    return;
  }
  if (d.node) {
    if (e.target.closest("[data-toggle]") && items(d.node).length) {
      if (collapsed.has(d.node)) collapsed.delete(d.node);
      else collapsed.add(d.node);
      return tree();
    }
    if (isConventions(d.node)) return openTab(d.node);
    if (t.closest("#tree") && isView(d.node)) {
      // Keep the tree row mounted so the second click can open the scope.
      if (e.detail === 2 || entry(d.node).kind === "view")
        return openTab(d.node);
      selected = d.node;
      if (node(tab)) openView(activeView);
      render(true);
      return;
    }
    select(d.node);
  }
});
document.oncontextmenu = (e) => {
  if (document.querySelector("dialog[open]")) return;
  if (
    dialog.open ||
    reference.open ||
    !e.target.closest("#tree,#work,.inspector,#outline") ||
    e.target.closest("input,textarea,select,pre")
  )
    return;
  e.preventDefault();
  const t = e.target.closest(
    "[data-node],[data-jump],[data-edge],[data-item],[data-reveal],[data-owner]",
  );
  if (t?.dataset.edge) return editEdge(t.dataset.edge);
  const id =
    t &&
    (t.dataset.node ||
      t.dataset.jump ||
      t.dataset.item ||
      t.dataset.reveal ||
      t.dataset.owner);
  if (id && id !== selected) {
    if (node(tab) && !node(id)) {
      selected = id;
      refresh();
    } else select(id);
  } else if (!t && e.target.closest(".graph")) select(activeView);
  popup(contextActions(), e.clientX, e.clientY);
};
let skipClick = false;
const work = $("#work");
work.onpointerdown = (e) => {
  if (
    !isView(tab) ||
    e.button !== 0 ||
    e.target.closest(".zoom,[data-edge],.fold,.childrow,.owner-layer,.blank")
  )
    return;
  const n = node(e.target.closest("[data-node]")?.dataset.node);
  const card = e.target.closest(".node");
  const layer = card?.previousElementSibling;
  drag = {
    n,
    x: e.clientX,
    y: e.clientY,
    card,
    layer: layer?.classList.contains("owner-layer") ? layer : null,
    left: card ? parseFloat(card.style.left) : ox,
    top: card ? parseFloat(card.style.top) : oy,
  };
};
document.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  if (drag.n) {
    if (!graphSettings(entry(activeView)).horizontal)
      drag.before ??= snapshot();
    selected = drag.n.id;
    move(drag.n, drag.left + dx / scale, drag.top + dy / scale);
    const delta = "translate(" + dx / scale + "px," + dy / scale + "px)";
    drag.card.style.transform = delta;
    if (drag.layer) drag.layer.style.transform = delta;
  } else {
    ox = drag.left + dx;
    oy = drag.top + dy;
    transform();
  }
};
document.onpointerup = document.onpointercancel = () => {
  if (!drag) return;
  if (drag.moved) {
    skipClick = true;
    setTimeout(() => (skipClick = false), 0);
  }
  if (drag.moved && drag.n) {
    drag.card.style.transform = "";
    if (drag.layer) drag.layer.style.transform = "";
    if (drag.before) {
      undo.push(drag.before);
      redo = [];
      refresh();
    } else {
      render(true);
      draw();
    }
  }
  drag = null;
};
work.onwheel = (e) => {
  if (!isView(tab)) return;
  e.preventDefault();
  const rect = work.getBoundingClientRect();
  zoom(
    e.deltaY < 0 ? 1.1 : 1 / 1.1,
    e.clientX - rect.left,
    e.clientY - rect.top,
  );
};
document.onkeydown = (e) => {
  if (document.querySelector("dialog[open]")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (e.target.closest("form.editor")) e.target.blur();
    return run("save");
  }
  if (e.key === "Escape") {
    dismissMenus();

    return;
  }
  if (e.target.matches("input,textarea,select")) return;
  if (e.ctrlKey || e.metaKey) {
    const a = { z: "undo", y: "redo", o: "open" }[e.key.toLowerCase()];
    if (a) {
      e.preventDefault();
      run(a);
    }
  } else if (e.key === "Delete" && current()) run("remove");
};

try {
  const saved = localStorage.getItem(key);
  if (saved && !isLegacyStarter(saved)) {
    model = validate(JSON.parse(saved));
    resumeId = localStorage.getItem(key + ".folder");
  }
} catch {
  storageBlocked = true;
  alert(
    "前回の自動保存を読み込めませんでした。ファイル → フォルダーに保存 を使用してください。",
  );
}
initViews();
initWorkspace();
install(model);
render();
resumeFolder().catch((e) => {
  if (folderSession) {
    folderSession.error = e;
    folderStatus();
  }
});
new ResizeObserver(fit).observe(work);
