"use strict";
function importFields(pkg) {
  const rows = (pkg.imports || [])
    .map(
      (s, i) =>
        `<div class="line import-line"><span>${esc(s)};</span><button title="インポートを解除" data-remove-import="${i}">${icon("close")}</button></div>`,
    )
    .join("");
  return `<div class="content" data-import-owner="${pkg.id}"><h4>インポート（import）</h4>${rows}
    <button class="text" data-import="private">${icon("plus")}パッケージを参照（private）</button>
    <button class="text" data-import="public">${icon("plus")}再公開して参照（public）</button></div>`;
}
function importName(n) {
  return ancestry(n)
    .filter((p) => p.kind === "package")
    .map(
      (p) => "'" + p.name.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'",
    )
    .join("::");
}
// GUI-generated imports use fully quoted package paths. Retain the association
// across a move or rename of any ancestor, including nested packages.
function changeOwnershipOrName(n, change) {
  if (n.kind !== "package") return change();
  const packages = byKind("package");
  const oldNames = new Map(
    packages
      .filter((p) => within(p, n.id))
      .map((p) => [importName(p) + "::*", p]),
  );
  change();
  for (const p of packages) {
    if (!p.imports?.length) continue;
    p.imports = p.imports.map((s) => {
      const parts = s.match(/^((?:private |public )?import )(.+)$/);
      const target = parts && oldNames.get(parts[2]);
      return target ? parts[1] + importName(target) + "::*" : s;
    });
  }
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-import],[data-remove-import]");
  if (!btn) return;
  const pkg = entry(btn.closest("[data-import-owner]").dataset.importOwner);
  if (!btn.dataset.import) {
    commit(() => pkg.imports.splice(Number(btn.dataset.removeImport), 1));
    return;
  }
  const all = byKind("package");
  const candidates = all.filter(
    (p) =>
      p !== pkg &&
      !within(pkg, p.id) &&
      !all.some((q) => p !== q && importName(p) === importName(q)) &&
      !pkg.imports?.some((s) => s.endsWith(" " + importName(p) + "::*")),
  );
  if (!candidates.length)
    return alert(
      "参照可能なパッケージがありません。別のパッケージを作成し、同じ修飾名の重複がないか確認してください。",
    );
  chooseReference("インポートするパッケージ", candidates, "", (id) => {
    commit(() => {
      pkg.imports ??= [];
      pkg.imports.push(
        btn.dataset.import + " import " + importName(entry(id)) + "::*",
      );
    });
  });
});
function showGuide() {
  modal(
    "記法と操作ガイド",
    `<div class="guide">
    <h4>モデル表とビュー</h4>
    <p>最初はモデル表で開きます。「表示 → ビュー」で図に切り替えます。図の「要素を追加」の右隣にある設定ボタンから、対象や線の表示を変更できます。</p>
    <p>「追加 → ビューを追加」で、パッケージ・要素などを一覧から個別に選べます。「メタデータ」で項目と値を絞り込むと、その時点で一致する要素をまとめて追加できます。</p>
    <h4>フォルダーと自動保存</h4>
    <p>新規作成ではプロジェクトを置く親フォルダーを選びます。既存プロジェクトを開くときは、プロジェクトのルートフォルダーを選びます。保存先を選択すると、.sysml と記述規約の .md が編集に応じて更新されます。図の配置などの画面設定はこのブラウザーで保持します。</p>
    <p>コードタブでは入力途中の内容もファイルに保存します。図とモデル表を更新するには「モデルに反映」を押します。AI や別のエディターで変更した後は「ファイル → フォルダーから再読み込み」を使ってください。同じファイルを両方で編集した場合は保存を停止します。手元の変更は「別の場所にプロジェクトを保存」で退避できます。</p>
    <p>保存先の指定は「ファイル → フォルダーに保存」、エラーの確認は「ファイル → 保存エラーの詳細」から行います。</p>
    <h4>MCP と Git</h4>
    <p>「MCP → MCP サーバーの設定」で、保存済みプロジェクトを読む AI クライアントの設定例を作成できます。「Git → ローカル連携」で同じフォルダーに接続し、変更・差分を確認して、必要なファイルだけをローカルにコミットできます。</p>
    <h4>要求から検証まで</h4>
    <p>「要求を追加」で使用（usage）を選び、短縮名に管理 ID を入力します。対象の型にはパート定義などを指定できます。前提条件と要求条件は 1 行に 1 式です。</p>
    <pre>requirement &lt;'R-01'&gt; response {
  subject system : Controller;
  require constraint { system.delay &lt;= 10 }
}</pre>
    <p>「要求」→「要求トレース」で、充足元の使用と検証ケースを関連付けます。未設定の列から新しい検証ケースも作成できます。</p>
    <pre>satisfy response by controller;
verification checkDelay {
  objective { verify response; }
}</pre>
    <h4>属性とアクション</h4>
    <p>親を選択して「追加」→「属性を追加」で標準型と初期値を指定します。文字列は二重引用符で囲みます。アクションの使用から「次のアクションを追加」を選ぶと同じ所有元に実行順序を設定します。</p>
    <pre>attribute delay : ScalarValues::Real = 8.5;
first readInput then updateScreen;</pre>
    <h4>ファイルと対応範囲</h4>
    <p>「ファイル」から .sysml を新しい下書きに取り込めます。Ctrl＋Enter でモデルに反映します。簡易チェックはこのアプリの対応記法を対象とし、式の評価・型推論・検証の実行は行いません。モデルを編集するとコードを再生成するため、自由記述のコメントや書式は保持されない場合があります。</p>
    <p>同名の最上位パッケージは、別ファイルからの参照と一括出力でファイル名を付けて区別します（例　Design_Behavior）。各ファイル内の宣言は元の名前のままです。式や手入力した import 内の名前は、移動や改名の後に確認してください。</p>
    <p><a href="https://www.omg.org/spec/SysML/2.0/Language/PDF" target="_blank" rel="noopener noreferrer">OMG 言語仕様</a>　<a href="https://github.com/Systems-Modeling/SysML-v2-Release/tree/master/sysml/src/training" target="_blank" rel="noopener noreferrer">公式の記法例</a>　<a href="https://github.com/elan8/sysml-robot-vacuum-cleaner" target="_blank" rel="noopener noreferrer">掃除ロボットのモデル</a></p>
  </div>`,
    () => {},
    "閉じる",
  );
  $("#cancel").hidden = true;
}
function nodeCaption(n) {
  const title = [
    guidedRequirement(n) ? usdmLevel(n) : "",
    n.direction,
    n.shortName ? "<" + n.shortName + ">" : "",
    n.name,
  ]
    .filter(Boolean)
    .join(" ");
  const type = node(n.definition)?.name || n.scalar;
  return (
    title + (type ? " : " + type : "") + (n.initial ? " = " + n.initial : "")
  );
}
function exportPackageNames() {
  const top = byKind("package").filter((p) => entry(p.parent)?.kind === "file");
  const used = new Set(top.map((p) => p.name)),
    names = new Map();
  for (const p of top) {
    if (!top.some((q) => q !== p && q.name === p.name)) continue;
    const base = entry(p.parent).name.slice(0, -6) + "_" + p.name;
    let name = base;
    for (let i = 2; used.has(name); i++) name = base + "_" + i;
    used.add(name);
    names.set(p.id, name);
  }
  return names;
}
const scalarTypes = {
  Real: "実数",
  Integer: "整数",
  Natural: "自然数",
  Boolean: "真偽値",
  String: "文字列",
};
const flowDirections = { in: "入力", out: "出力", inout: "入出力" };
const hasSubject = (n) =>
  ["requirement", "verification", "use case"].includes(n.type);
const isRequirement = (n) => n?.type === "requirement" && n.role === "usage";
const canTrace = (n, type) =>
  type === "verify"
    ? n?.type === "verification"
    : n?.role === "usage" &&
      ["part", "actor", "action", "item", "port", "state", "use case"].includes(
        n.type,
      );
const canBeSubject = (n) =>
  n.role === "def" && ["part", "actor", "item", "action"].includes(n.type);
function relationError(type, from, to) {
  if (type === "succession") {
    if (
      ![from, to].every((n) => n?.type === "action" && n.role === "usage") ||
      from.parent !== to.parent
    )
      return "実行順序は同じ所有元にあるアクションの使用同士で指定してください。";
    return;
  }
  if (!["satisfy", "verify"].includes(type)) return;
  if (!isRequirement(to))
    return "リレーション先には要求の使用（requirement usage）を選択してください。";
  if (!canTrace(from, type))
    return type === "verify"
      ? "検証元には検証ケースを選択してください。"
      : "充足元にはパートやアクションなどの使用（usage）を選択してください。";
}
function specificFields(n) {
  const input = (title, k, hint = "") =>
    `<label>${title}<input name="${k}" value="${esc(n[k] || "")}" placeholder="${esc(hint)}"></label>`;
  const select = (title, k, labels, empty) =>
    `<label>${title}<select name="${k}">${options([["", empty], ...names(labels)], n[k])}</select></label>`;
  let html = "";
  if (n.role === "usage" && ["attribute", "item"].includes(n.type))
    html += select("方向", "direction", flowDirections, "指定なし");
  if (n.type === "attribute" && n.role === "usage") {
    html += select(
      "標準型（ScalarValues）",
      "scalar",
      scalarTypes,
      "定義を参照、または型指定なし",
    );
    html += input("初期値（SysML 式）", "initial", '例　42、true、"文字列"');
  }
  if (hasSubject(n)) {
    html += input("対象名（subject）", "subjectName", "例　system");
    html += referenceField(
      "対象の型（任意）",
      "subject",
      options(
        [
          ["", "指定なし"],
          ...choices(
            model.nodes.filter((p) => p.id !== n.id && canBeSubject(p)),
          ),
        ],
        n.subject,
      ),
    );
  }
  if (n.type === "requirement") {
    for (const [k, title] of [
      ["assumptions", "前提条件（assume）"],
      ["constraints", "要求条件（require）"],
    ])
      html += `<label>${title} · 1 行に 1 式<textarea name="${k}" rows="2" placeholder="${k === "assumptions" ? "例　system.load >= 0" : "例　system.delay <= 100"}">${esc(n[k] || "")}</textarea></label>`;
  }
  if (n.type === "verification")
    html += input("検証目的の名前（objective）", "objectiveName", "省略可");
  return html;
}
function readSpecific(form, n, changed) {
  const f = form.elements;
  for (const key of [
    "subjectName",
    "subject",
    "assumptions",
    "constraints",
    "objectiveName",
    "scalar",
    "initial",
    "direction",
  ]) {
    if (
      f[key] &&
      (!changed || changed === key || ["role", "type"].includes(changed))
    )
      n[key] = f[key].value.trim();
  }
  if (!hasSubject(n)) {
    delete n.subject;
    delete n.subjectName;
  } else if (n.subject && !n.subjectName) n.subjectName = "target";
  if (n.type !== "verification") delete n.objectiveName;
  if (n.type !== "requirement") {
    delete n.constraints;
    delete n.assumptions;
  }
  if (n.role !== "usage" || !["attribute", "item"].includes(n.type))
    delete n.direction;
  if (n.role !== "usage" || n.type !== "attribute") {
    delete n.initial;
    delete n.scalar;
  }
  if (changed === "definition" && n.definition) n.scalar = "";
  if (n.scalar) n.definition = "";
}
// Expressions are kept as text. Accept only a single balanced expression per line.
function expressionError(expr) {
  const stack = [];
  for (const { s } of lex(expr).tokens) {
    if ([";", "{", "}"].includes(s) || s.startsWith("/*")) return true;
    if (s === "(" || s === "[") stack.push(s);
    if (
      (s === ")" && stack.pop() !== "(") ||
      (s === "]" && stack.pop() !== "[")
    )
      return true;
    if (/^['"]/.test(s) && (s.length < 2 || !s.endsWith(s[0]))) return true;
  }
  return (
    !!stack.length ||
    expr.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "").includes("//")
  );
}
function validateSpecific(n) {
  for (const field of [
    "subject",
    "subjectName",
    "objectiveName",
    "initial",
    "constraints",
    "assumptions",
    "scalar",
    "direction",
  ])
    if (n[field] !== undefined && typeof n[field] !== "string")
      return "項目の型が不正です。";
  if (
    n.subject &&
    (!node(n.subject) || !canBeSubject(node(n.subject)) || !n.subjectName)
  )
    return "対象の型と対象名を確認してください。";
  if (
    n.id &&
    !canBeSubject(n) &&
    (indexForModel()
      ? activeIndex.subjects.has(n.id)
      : model.nodes.some((u) => u.subject === n.id))
  )
    return "この定義は対象の型として参照されています。";
  if (
    n.scalar &&
    (!Object.hasOwn(scalarTypes, n.scalar) ||
      n.definition ||
      n.type !== "attribute" ||
      n.role !== "usage")
  )
    return "属性の型は標準型または定義のいずれかを指定してください。";
  if (
    n.direction &&
    (!Object.hasOwn(flowDirections, n.direction) ||
      n.role !== "usage" ||
      !["item", "attribute"].includes(n.type))
  )
    return "方向を指定できるのはアイテムと属性の使用です。";
  if (
    n.initial &&
    (n.type !== "attribute" || n.role !== "usage" || n.initial.includes("\n"))
  )
    return "属性の初期値を 1 行で入力してください。";
  if (
    ((n.assumptions || n.constraints) && n.type !== "requirement") ||
    (n.objectiveName && n.type !== "verification") ||
    ((n.subject || n.subjectName) && !hasSubject(n))
  )
    return "種類と追加項目が一致しません。";
  if ([n.subjectName, n.objectiveName].some((v) => v && /[\r\n]/.test(v)))
    return "対象名と検証目的名は 1 行で入力してください。";
  for (const value of [n.initial, n.assumptions, n.constraints])
    if (value && value.split(/\r?\n/).some(expressionError))
      return "式の括弧・引用符を確認し、セミコロンやコメントを除いてください。";
  if (n.id)
    for (const edge of [...related(n.id, 0), ...related(n.id, 1)]) {
      if (edge.from !== n.id && edge.to !== n.id) continue;
      const error = relationError(
        edge.type,
        edge.from === n.id ? n : node(edge.from),
        edge.to === n.id ? n : node(edge.to),
      );
      if (error) return error;
    }
}
function semanticBody(n, pkg, ref, quote) {
  const body = [];
  if (n.subjectName)
    body.push(
      "subject " +
        quote(n.subjectName) +
        (n.subject ? " : " + ref(n.subject, pkg) : "") +
        ";",
    );
  for (const [field, word] of [
    ["assumptions", "assume"],
    ["constraints", "require"],
  ]) {
    for (const expr of (n[field] || "").split(/\r?\n/).filter((s) => s.trim()))
      body.push(word + " constraint { " + expr.trim() + " }");
  }
  const checks = related(n.id, 1).filter((e) => e.type === "verify");
  if (checks.length || n.objectiveName) {
    body.push(
      "objective" +
        (n.objectiveName ? " " + quote(n.objectiveName) : "") +
        " {",
    );
    for (const e of checks) body.push("  verify " + ref(e.to, pkg) + ";");
    body.push("}");
  }
  return body;
}

const traceTab = "trace:";
function verificationOwner(fallback) {
  if (model.assist) {
    const guided = byKind("package").filter(
      (p) => phaseAt(p) === "Verification",
    );
    if (guided.length === 1) return guided[0];
    const local = guided.filter(
      (p) => ownerOf(p, "file") === ownerOf(fallback, "file"),
    );
    if (local.length === 1) return local[0];
  }
  const candidates = model.entries.filter(
    (n) =>
      viewOwner(n) &&
      /^(VerificationCases|Verification|.+_Verification)(\.sysml)?$/.test(
        n.name,
      ),
  );
  if (candidates.length === 1) return candidates[0];
  const dir = ancestry(fallback).findLast((p) => p.kind === "directory");
  const local = candidates.filter((n) => within(n, dir.id));
  return local.length === 1 ? local[0] : fallback;
}
let traceQuery = "",
  traceMode = "";
function resetTrace() {
  traceQuery = "";
  traceMode = "";
}
function addTrace(type, base) {
  const toRequirement = isRequirement(base);
  const candidates = model.nodes.filter((n) => {
    if (toRequirement ? !canTrace(n, type) : !isRequirement(n)) return false;
    return !model.edges.some(
      (e) =>
        e.type === type &&
        e.from === (toRequirement ? n.id : base.id) &&
        e.to === (toRequirement ? base.id : n.id),
    );
  });
  if (!candidates.length)
    return alert(
      toRequirement
        ? type === "verify"
          ? "追加できる検証ケースがありません。「検証ケースを追加」で作成できます。"
          : "候補がありません。パートやアクションの使用を先に追加してください。"
        : "候補がありません。要求の使用（usage）を先に追加してください。",
    );
  chooseReference(
    base.name +
      " · " +
      (toRequirement
        ? type === "verify"
          ? "検証ケース"
          : "充足元"
        : "対象の要求"),
    candidates,
    "",
    (id) => {
      const from = toRequirement ? id : base.id,
        to = toRequirement ? base.id : id;
      commit(() => model.edges.push({ id: uid(), type, from, to }));
    },
  );
}
function renderTrace() {
  const work = $("#work");
  const reqs = model.nodes.filter(isRequirement);
  const links = new Map(reqs.map((r) => [r.id, { satisfy: [], verify: [] }]));
  for (const e of model.edges) links.get(e.to)?.[e.type]?.push(e);
  const missing = (kind) =>
    reqs.filter((n) => !links.get(n.id)[kind].length).length;
  work.className = "trace-work";
  work.innerHTML = `<div class="trace-head"><div class="line"><h2>要求トレース</h2><span class="space"></span>${button("requirement", "要求を追加", "text")}</div>
    <div class="sub">要求の使用（usage）を対象に、直接の関連付けを確認します。検証の合否は判定しません。</div>
    <div class="line trace-filter"><input type="search" placeholder="要求・ID・パス・説明を検索" value="${esc(traceQuery)}"><select aria-label="対応状況">${options(
      [
        ["", "要求 " + reqs.length + " 件"],
        ["satisfy", "充足元なし " + missing("satisfy") + " 件"],
        ["verify", "検証なし " + missing("verify") + " 件"],
        ["either", "未対応あり"],
        ["both", "両方あり"],
      ],
      traceMode,
    )}</select></div></div>
    <div class="trace-scroll"><table><thead><tr><th>要求・ID</th><th>充足元（satisfy）</th><th>検証ケース（verify）</th></tr></thead><tbody></tbody></table></div>`;
  const search = work.querySelector("input"),
    filter = work.querySelector("select");
  function list() {
    traceQuery = search.value;
    traceMode = filter.value;
    const display = reqs.filter((r) => {
      const { satisfy, verify } = links.get(r.id);
      const complete = satisfy.length && verify.length;
      return (
        (!traceMode ||
          {
            satisfy: !satisfy.length,
            verify: !verify.length,
            both: !!complete,
            either: !complete,
          }[traceMode]) &&
        [pathName(r), r.shortName, r.doc]
          .join(" ")
          .toLowerCase()
          .includes(traceQuery.trim().toLowerCase())
      );
    });
    function cell(r, k) {
      const rows = links.get(r.id)[k].map((e) => {
        const n = node(e.from);
        return `<div class="line"><button class="text" data-locate="${n.id}" title="${esc(pathName(n))}">${glyph(n)}${esc(n.name)}</button><button data-edge="${e.id}" title="編集・解除">${icon("edit")}</button></div>`;
      });
      return `<td>${rows.join("") || '<span class="gap">未設定</span>'}<div class="line"><button class="text" data-add-trace="${k}">${icon("plus")}関連付け</button>${k === "verify" ? '<button class="text" data-new-case>新規作成</button>' : ""}</div></td>`;
    }
    work.querySelector("tbody").innerHTML =
      display
        .map(
          (
            r,
          ) => `<tr data-item="${r.id}" class="${selected === r.id ? "chosen" : ""}"><td>
      <button class="text" data-locate="${r.id}">${glyph(r)}${esc([r.shortName, r.name].filter(Boolean).join(" · "))}</button>
      <div class="sub">${esc(pathName(get(r.parent)))}</div>${esc(r.doc)}
      <div><button class="text" data-jump="${r.id}">詳細を開く</button></div></td>${cell(r, "satisfy")}${cell(r, "verify")}</tr>`,
        )
        .join("") ||
      `<tr><td colspan="3">${reqs.length ? "条件に一致する要求がありません。" : "要求の使用（usage）を追加すると、ここに表示されます。"}</td></tr>`;
  }
  search.oninput = filter.onchange = list;
  work.querySelector("tbody").onclick = (e) => {
    const btn = e.target.closest("button"),
      r = node(e.target.closest("[data-item]")?.dataset.item);
    if (!r) return;
    if (!btn) return select(r.id);
    if (btn.dataset.locate) return revealInView(btn.dataset.locate);
    if (btn.dataset.addTrace) return addTrace(btn.dataset.addTrace, r);
    if (btn.hasAttribute("data-new-case")) {
      select(r.id);
      newActor("verification", r);
    }
  };
  list();
}
