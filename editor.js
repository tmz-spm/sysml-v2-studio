"use strict";
const codeId = (file) => "code:" + file.id;
function codeFile(id) {
  return id?.startsWith("code:") ? entry(id.slice(5)) : null;
}
const keywords = new Set(
  "package def part actor action item port use case state view expose metadata attribute doc comment dependency from to connect allocate requirement verification subject objective require assume constraint verify satisfy by in out inout private public import true false first then succession".split(
    " ",
  ),
);
function lex(text, highlight = true) {
  const re =
    /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?|::|\.\.|[\p{L}_][\p{L}\p{N}_]*|\d+|\s+|./gu;
  const tokens = [];
  let line = 1,
    space = false,
    html = "";
  for (const [s] of text.matchAll(re)) {
    const comment = s.startsWith("/*") || s.startsWith("//");
    const kind = comment
      ? "comment"
      : keywords.has(s)
        ? "keyword"
        : /^['"]/.test(s)
          ? "literal"
          : /^\d/.test(s)
            ? "number"
            : "";
    if (highlight)
      html += kind
        ? '<span class="syntax-' + kind + '">' + esc(s) + "</span>"
        : esc(s);
    if (s.trim() && !s.startsWith("//")) {
      tokens.push({ s, line, space });
      space = false;
    } else space = true;
    line += s.split("\n").length - 1;
  }
  return { tokens, html };
}
function parseFile(file, tokens) {
  return parseSources([{ file, tokens }]);
}
// Collect declarations in all files before resolving any reference. Packages
// may refer to each other in both directions, regardless of directory order.
function parseSources(sources) {
  return indexed(() => parseIndexedSources(sources));
}
function parseIndexedSources(sources) {
  const next = structuredClone(model);
  const replaced = new Set(sources.map((s) => s.file.id));
  const obsolete = new Set(
    [...model.entries, ...model.nodes]
      .filter(
        (n) => !replaced.has(n.id) && replaced.has(ownerOf(n, "file")?.id),
      )
      .map((n) => n.id),
  );
  next.entries = next.entries.filter((n) => !obsolete.has(n.id));
  next.nodes = next.nodes.filter((n) => !obsolete.has(n.id));
  next.edges = next.edges.filter((e) => !obsolete.has(e.from));
  const resolveAll = [];
  function inFile(file, fn) {
    try {
      return fn();
    } catch (error) {
      if (sources.length > 1)
        throw Error(pathName(file) + "　" + error.message);
      throw error;
    }
  }
  for (const { file, tokens } of sources)
    resolveAll.push([
      file,
      inFile(file, () => parseDeclarations(file, tokens, next)),
    ]);
  const aliases = withProject(next, exportPackageNames);
  const edgeKey = (e) => [e.from, e.type, e.to].join(":");
  const previousEdges = new Map(model.edges.map((e) => [edgeKey(e), e.id]));
  const usedEdges = new Set(next.edges.map(edgeKey));
  const lookup = new Map(),
    names = new Map();
  for (const n of [...next.entries, ...next.nodes]) {
    lookup.set(n.id, n);
    for (const name of new Set([n.name, n.shortName, aliases.get(n.id)]))
      if (name) bucket(names, n.parent + ":" + name).push(n);
  }
  for (const [file, resolve] of resolveAll)
    inFile(file, () =>
      resolve({ lookup, names, edgeKey, previousEdges, usedEdges }),
    );
  for (const v of next.entries)
    if (v.targets) v.targets = v.targets.filter((id) => lookup.has(id));
  try {
    return validate(next);
  } catch (error) {
    throw Error(
      error.message ||
        "名前の重複、所有関係、定義の種類、または他ファイルからの参照を確認してください",
    );
  }
}
function parseDeclarations(file, tokens, next) {
  let i = 0;
  const peek = () => tokens[i]?.s;
  function fail(message) {
    throw Error(
      (tokens[i]?.line ?? tokens.at(-1)?.line ?? 1) + " 行目　" + message,
    );
  }
  function take(word) {
    if (peek() !== word) return false;
    i++;
    return true;
  }
  function expect(word) {
    if (!take(word))
      fail(
        word === ":" ? "コロン（:）がありません" : "「" + word + "」が必要です",
      );
  }
  function name() {
    const s = peek() ?? "";
    if (/^'(?:\\.|[^'\\])+'$/u.test(s)) {
      i++;
      return s.slice(1, -1).replace(/\\(.)/g, "$1");
    }
    if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(s) || keywords.has(s))
      fail("名前が必要です");
    i++;
    return s;
  }
  function path() {
    const parts = [name()];
    while (take("::") || take(".")) parts.push(name());
    return parts;
  }
  function comment() {
    const s = peek();
    if (!s?.startsWith("/*") || !s.endsWith("*/"))
      fail("コメントの /* と */ を確認してください");
    i++;
    return s.slice(2, -2).replace(/^ | $/g, "");
  }
  const inside = (n) => within(n, file.id) && n !== file;
  const old = [...model.entries, ...model.nodes].filter(inside);
  const byName = new Map(
    old.map((o) => [[o.parent, o.kind, o.name].join(":"), o]),
  );
  const oldIds = new Set(old.map((o) => o.id));
  const counts = new Map();
  const connections = [],
    refs = [],
    views = [],
    seen = new Set();
  const autoActors = new Set(),
    annotations = new Map();
  const created = [];
  function build(kind, parent, title) {
    const match = byName.get([parent.id, kind, title].join(":"));
    const same = match && !seen.has(match.id) ? match : null;
    const candidate = {
      ...same,
      id: same?.id ?? uid(),
      name: title,
      parent: parent.id,
    };
    if (kind) {
      candidate.kind = kind;
      next.entries.push(candidate);
    } else next.nodes.push(candidate);
    seen.add(candidate.id);
    created.push(candidate);
    return candidate;
  }
  function block(fn) {
    if (take(";")) return;
    expect("{");
    while (!take("}")) {
      if (!peek()) fail("閉じ括弧 } がありません");
      if (peek().startsWith("/*")) {
        comment();
        continue;
      }
      fn();
    }
  }
  let implicit;
  function expression(end) {
    let value = "";
    while (peek() && !end.includes(peek())) {
      const token = tokens[i++];
      value += (token.space ? " " : "") + token.s;
    }
    if (!value.trim() || expressionError(value)) fail("式を確認してください");
    return value.trim();
  }
  function decl(parent, pkg) {
    if (take("package")) {
      if (parent.type) fail("パッケージの所有元を確認してください");
      const p = build("package", parent, name());
      p.doc = "";
      p.imports = [];
      block(() => decl(p, p));
      return;
    }
    if (["private", "public", "import"].includes(peek())) {
      if (parent.kind !== "package")
        fail("import はパッケージ内に記述してください");
      const visibility = take("private")
        ? "private "
        : take("public")
          ? "public "
          : "";
      expect("import");
      const start = i;
      name();
      while (take("::")) {
        if (take("*")) {
          take("*");
          break;
        }
        name();
      }
      parent.imports.push(
        visibility +
          "import " +
          tokens
            .slice(start, i)
            .map((t) => t.s)
            .join(""),
      );
      expect(";");
      return;
    }
    if (take("subject")) {
      if (!hasSubject(parent) || parent.subjectName)
        fail("対象は要求・検証ケース・ユースケースに 1 つ指定してください");
      parent.subjectName = name();
      if (take(":"))
        refs.push({ n: parent, pkg, target: path(), field: "subject" });
      expect(";");
      return;
    }
    if (take("assume") || take("require")) {
      if (parent.type !== "requirement") fail("条件は要求内に記述してください");
      const key = tokens[i - 1].s === "assume" ? "assumptions" : "constraints";
      expect("constraint");
      expect("{");
      const value = expression(["}"]);
      parent[key] += (parent[key] ? "\n" : "") + value;
      expect("}");
      return;
    }
    if (take("objective")) {
      if (
        parent.type !== "verification" ||
        parent.objectiveName ||
        connections.some((r) => r.source === parent && r.type === "verify")
      )
        fail("検証ケースに objective を 1 つ指定してください");
      if (peek() !== "{") parent.objectiveName = name();
      block(() => {
        expect("verify");
        connections.push({ pkg, source: parent, to: path(), type: "verify" });
        expect(";");
      });
      return;
    }
    if (take("view")) {
      if (parent.type) fail("ビューの所有元を確認してください");
      const v = build("view", parent, name()),
        paths = [];
      v.doc = "";
      block(() => {
        if (take("doc")) {
          v.doc = comment();
          return;
        }
        expect("expose");
        paths.push(path());
        expect(";");
      });
      views.push({ v, pkg, paths });
      return;
    }
    if (take("metadata")) {
      expect("def");
      const key = name(),
        keys = [];
      block(() => {
        expect("attribute");
        keys.push(name());
        expect(":");
        path();
        expect(";");
      });
      annotations.set(key, keys);
      return;
    }
    if (take("doc") || take("comment")) {
      if (
        !parent.type &&
        !(parent.kind === "package" && tokens[i - 1].s === "doc")
      )
        fail("要素内に記述してください");
      const kind = tokens[i - 1].s;
      if (
        kind === "comment" &&
        parent.type === "requirement" &&
        !peek()?.startsWith("/*")
      ) {
        const title = name();
        const key = Object.keys(usdmComments).find(
          (k) => usdmComments[k] === title,
        );
        if (!key || parent[key]) fail("未対応または重複した要求コメントです");
        parent[key] = comment();
      } else parent[kind] = comment();
      return;
    }
    if (take("@")) {
      if (!parent.type) fail("要素内に記述してください");
      const key = name();
      if (!annotations.has(key)) fail("メタデータ定義がありません");
      block(() => {
        const k = name();
        expect("=");
        if (!peek()?.startsWith('"')) fail("文字列が必要です");
        const value = JSON.parse(peek());
        i++;
        expect(";");
        parent.metadata.push({ key: k, value });
      });
      return;
    }
    if (
      !pkg &&
      (peek() === "use" ||
        peek() === "first" ||
        Object.hasOwn(types, peek()) ||
        Object.hasOwn(relations, peek()))
    ) {
      implicit ??= build("package", file, file.name.slice(0, -6));
      parent = pkg = implicit;
    }
    if (peek() === "first" || peek() === "succession") {
      take("succession");
      expect("first");
      let from = path();
      do {
        expect("then");
        const to = path();
        connections.push({ pkg: parent, from, to, type: "succession" });
        from = to;
      } while (peek() === "then");
      expect(";");
      return;
    }
    if (take("satisfy")) {
      const to = path();
      if (take("by"))
        connections.push({ pkg, from: path(), to, type: "satisfy" });
      else if (parent.type)
        connections.push({ pkg, source: parent, to, type: "satisfy" });
      else fail("充足元を by で指定してください");
      expect(";");
      return;
    }
    if (peek() === "verify")
      fail("verify は検証ケース内の objective に記述してください");
    if (Object.hasOwn(relations, peek())) {
      const type = peek();
      i++;
      if (type === "dependency") expect("from");
      const from = path();
      expect("to");
      const to = path();
      expect(";");
      connections.push({ pkg: parent, from, to, type });
      return;
    }
    const direction = Object.hasOwn(flowDirections, peek())
      ? tokens[i++].s
      : "";
    let type = peek();
    if (take("use")) {
      expect("case");
      type = "use case";
    } else if (Object.hasOwn(types, type)) i++;
    else fail("無効または未対応のキーワード「" + peek() + "」");
    if (!pkg) fail("要素を package 内に記述してください");
    const role = take("def") ? "def" : "usage";
    let shortName = "";
    if (take("<")) {
      shortName = name();
      expect(">");
    }
    if (
      peek() === "Actor" &&
      type === "part" &&
      role === "def" &&
      tokens[i + 1]?.s === ";"
    ) {
      i += 2;
      autoActors.add(pkg.id);
      return;
    }
    const title = name();
    const n = build(undefined, parent, title);
    const count = counts.get(parent.id) ?? 0;
    counts.set(parent.id, count + 1);
    if (n.x === undefined) {
      n.x = (count % 3) * 350;
      n.y = Math.floor(count / 3) * 190;
    }
    if (n.type === "actor" && type === "part") type = "actor";
    Object.assign(n, {
      type,
      role,
      shortName,
      metadata: [],
      definition: "",
      multiplicity: "",
      doc: "",
      comment: "",
      direction,
      subjectName: "",
      subject: "",
      assumptions: "",
      constraints: "",
      objectiveName: "",
      scalar: "",
      initial: "",
      reason: "",
      explanation: "",
      specGroup: "",
    });
    if (take(":")) {
      const target = path();
      if (
        target.length === 1 &&
        target[0] === "Actor" &&
        autoActors.has(pkg.id)
      )
        n.type = "actor";
      else if (
        type === "attribute" &&
        Object.hasOwn(scalarTypes, target.at(-1)) &&
        ((target.length === 2 && target[0] === "ScalarValues") ||
          (target.length === 1 && !tokens[i - 1].s.startsWith("'")))
      )
        n.scalar = target.at(-1);
      else refs.push({ n, pkg, target });
    } else if (![";", "{", "[", "="].includes(peek()) && peek())
      fail("コロン（:）がありません");
    if (take("[")) {
      while (peek() && peek() !== "]") {
        n.multiplicity += peek();
        i++;
      }
      expect("]");
    }
    if (take("=")) n.initial = expression([";", "{", "}"]);
    block(() => decl(n, pkg));
  }
  while (peek()) {
    if (peek().startsWith("/*")) comment();
    else decl(file, null);
  }
  // Preserve IDs on unambiguous single renames, including the descendants of renamed packages.
  for (const n of created) {
    if (!old.length || oldIds.has(n.id)) continue;
    const peers = old.filter(
      (o) => !seen.has(o.id) && o.parent === n.parent && o.kind === n.kind,
    );
    const prior =
      peers.find((o) => o.name === n.name) ??
      (peers.length === 1 &&
      created.filter(
        (c) => c.parent === n.parent && c.kind === n.kind && !oldIds.has(c.id),
      ).length === 1
        ? peers[0]
        : null);
    if (!prior) continue;
    const temp = n.id;
    Object.assign(n, { ...prior, ...n, id: prior.id });
    if (n.type) {
      n.x = prior.x;
      n.y = prior.y;
    }
    seen.add(n.id);
    for (const child of created) if (child.parent === temp) child.parent = n.id;
  }
  return ({ lookup, names: byPath, edgeKey, previousEdges, usedEdges }) => {
    // External references to equal package names use the combined export name.
    function resolve(pkg, parts) {
      const child = (roots, name) =>
        [...roots].flatMap((id) =>
          (byPath.get(id + ":" + name) ?? []).filter(
            (n) => id !== file.id || n.name === name || n.shortName === name,
          ),
        );
      const packageRoots = new Set(
        next.entries.filter((n) => n.kind === "file").map((f) => f.id),
      );
      function follow(roots, names) {
        let matches = [];
        for (const name of names) {
          matches = child(roots, name);
          roots = new Set(matches.map((n) => n.id));
        }
        return matches;
      }
      function unique(matches) {
        const candidates = matches.filter((n) => n.type);
        if (candidates.length > 1)
          fail(
            "参照先が複数あります。パッケージ名を確認してください　" +
              parts.join("::"),
          );
        return candidates[0]?.id;
      }
      for (
        let p = pkg;
        p?.kind === "package" || p?.type;
        p = lookup.get(p.parent)
      ) {
        const direct = unique(follow(new Set([p.id]), parts));
        if (direct) return direct;
        const imported = new Set();
        for (const imp of p.imports || []) {
          const tokens = lex(imp).tokens.filter(
            (t) => !["private", "public", "import", "::"].includes(t.s),
          );
          const names = tokens.map((t) => t.s.replace(/^'|'$/g, ""));
          const wildcard = names.at(-1) === "*";
          if (!wildcard && names.at(-1) !== parts[0]) continue;
          if (!wildcard) names.pop();
          while (names.at(-1) === "*") names.pop();
          for (const n of follow(packageRoots, [...names, ...parts]))
            imported.add(n);
        }
        const found = unique([...imported]);
        if (found) return found;
      }
      const local = unique(follow(new Set([file.id]), parts));
      if (local) return local;
      const found = unique(follow(packageRoots, parts));
      if (found) return found;
      fail("参照先がありません　" + parts.join("::"));
    }
    for (const r of refs)
      r.n[r.field || "definition"] = resolve(r.pkg, r.target);
    for (const r of connections) {
      const e = {
        from: r.source?.id ?? resolve(r.pkg, r.from),
        to: resolve(r.pkg, r.to),
        type: r.type,
      };
      const invalid = relationError(
        e.type,
        lookup.get(e.from),
        lookup.get(e.to),
      );
      if (invalid) fail(invalid);
      const key = edgeKey(e);
      if (e.from === e.to || usedEdges.has(key))
        fail("関係の重複または自己参照");
      usedEdges.add(key);
      next.edges.push({ ...e, id: previousEdges.get(key) ?? uid() });
    }
    const firstPackage = next.entries.find(
      (n) => n.kind === "package" && n.parent === file.id,
    );
    for (const { v, pkg, paths } of views) {
      if (v.parent === file.id && firstPackage) v.parent = firstPackage.id;
      const ids = paths.map((p) => resolve(pkg ?? firstPackage, p));
      const prev = entry(v.id);
      if (
        prev &&
        JSON.stringify(viewRoots(prev).map((n) => n.id)) === JSON.stringify(ids)
      )
        continue;
      if (ids.length || prev) v.targets = ids;
    }
  };
}
function importCode() {
  const parent = ancestry(get(selected)).findLast(
    (n) => n.kind === "directory",
  );
  if (!parent) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".sysml";
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    let draft;
    try {
      draft = await f.text();
    } catch {
      return alert("ファイルを読み込めませんでした。");
    }
    if (entry(parent.id) !== parent) return;
    const base = f.name.replace(/\.sysml$/i, "").trim() || "model";
    let name = base + ".sysml";
    for (let i = 2; items(parent.id).some((v) => v.name === name); i++)
      name = base + "_" + i + ".sysml";
    modal(
      "SysML ファイルを取り込む",
      picker("parent", parent.id, (n) => n.kind === "directory", "保存先") +
        nameField({ name }) +
        '<p class="sub">新しいファイルの下書きとして開きます。簡易チェック後に「モデルに反映」を押すと、図とモデル表に追加されます。未対応の記法はコードで修正できます。</p>',
      (data) => {
        const file = {
          kind: "file",
          name: data.name.trim(),
          id: uid(),
          parent: data.parent,
          draft,
          draftBase: "",
        };
        const err = nameError(file);
        if (err) return err;
        commit(() => {
          model.entries.push(file);
          showPane("workspace");
          tab = codeId(file);
          tabs.push(tab);
          selected = file.id;
        });
      },
      "下書きで開く",
    );
  };
  input.click();
}
function renderCode(file) {
  const work = $("#work"),
    base = sysml(file);
  work.className = "source-work";
  work.innerHTML =
    '<div class="source"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocomplete="off" wrap="off" aria-label="SysML コード"></textarea></div><div class="line source-bar"><span role="status"></span><button>モデルから再読込</button><button class="primary">モデルに反映</button></div>';
  const input = work.querySelector("textarea"),
    paint = work.querySelector("pre"),
    status = work.querySelector("[role=status]"),
    apply = work.querySelector(".primary");
  input.value = file.draft ?? (file.sourceBase === base ? file.source : base);
  function sync() {
    paint.scrollTop = input.scrollTop;
    paint.scrollLeft = input.scrollLeft;
  }
  let checkTimer, checkedText, checkedModel;
  function check() {
    clearTimeout(checkTimer);
    input.style.color = "";
    paint.hidden = false;
    if (checkedText === input.value && checkedModel) return checkedModel;
    const { tokens, html } = lex(input.value);
    paint.innerHTML = html + "\n";
    sync();
    try {
      if (file.draft != null && file.draftBase !== base)
        throw Error(
          "モデルが更新されています。下書きを確認し、再読込してください。",
        );
      const next = parseFile(file, tokens);
      checkedText = input.value;
      checkedModel = next;
      status.textContent =
        file.draft != null ? "図に未反映 · 簡易チェック OK" : "簡易チェック OK";
      status.className = "";
      apply.disabled = file.draft == null;
      return next;
    } catch (err) {
      status.textContent = err.message;
      status.className = "danger";
      apply.disabled = true;
    }
  }
  input.oninput = () => {
    file.draftBase ??= base;
    file.draft = input.value;
    persist();
    checkedModel = null;
    if (input.value.length < 12000 && model.nodes.length < 500) check();
    else {
      clearTimeout(checkTimer);
      input.style.color = "#152737";
      paint.hidden = true;
      status.textContent = "確認中…";
      apply.disabled = false;
      checkTimer = setTimeout(() => {
        if (input.isConnected) check();
      }, 200);
    }
  };
  input.onscroll = sync;
  input.onkeydown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      input.setRangeText("  ", input.selectionStart, input.selectionEnd, "end");
      input.oninput();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      apply.click();
    }
  };
  work.querySelector("button").onclick = () => {
    if (
      file.draft != null &&
      !confirm("未反映の編集を破棄して再読み込みしますか？")
    )
      return;
    delete file.draft;
    delete file.draftBase;
    delete file.source;
    delete file.sourceBase;
    persist();
    renderCode(file);
  };
  apply.onclick = () => {
    const next = check();
    if (!next) return;
    const ids = new Set([...next.nodes, ...next.entries].map((n) => n.id));
    if (
      [...model.nodes, ...model.entries].some((n) => !ids.has(n.id)) &&
      !confirm("削除される要素があります。反映しますか？")
    )
      return;
    commit(() => {
      model = next;
      const f = entry(file.id);
      f.source = input.value;
      f.sourceBase = sysml(f);
      delete f.draft;
      delete f.draftBase;
      selected = f.id;
      if (!isView(activeView) || !within(entry(activeView), f.id))
        activeView = f.id;
    });
  };
  check();
}
