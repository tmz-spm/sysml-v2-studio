"use strict";
const tableTab = "table:";
const columnNames = [
  "名前",
  "種類",
  "宣言",
  "使用先",
  "所有数",
  "関係数",
  "メタデータ",
  "説明",
];
const defaultWidths = [270, 156, 84, 150, 80, 80, 180, 230];
let columnWidths = [...defaultWidths],
  hiddenColumns = new Set();
function applyColumns(host) {
  const table = host.querySelector("table");
  let total = 0;
  table.querySelectorAll("th").forEach((th, i) => {
    th.style.width = columnWidths[i] + "px";
    if (!hiddenColumns.has(i)) total += columnWidths[i];
  });
  table.style.width = total + "px";
  host.querySelector("style").textContent = Array.from(
    hiddenColumns,
    (i) =>
      `#outline th:nth-child(${i + 1}), #outline td:not([colspan]):nth-child(${i + 1}) {display:none}`,
  ).join("");
  table
    .querySelectorAll("td[colspan]")
    .forEach((td) => (td.colSpan = columnNames.length - hiddenColumns.size));
}
function configureColumns(host) {
  const rows = columnNames
    .map(
      (name, i) =>
        `<div class="line"><label class="check"><input type="checkbox" ${hiddenColumns.has(i) ? "" : "checked"}>${name}</label><span class="space"></span><input type="number" aria-label="${name}の列幅" min="64" max="1600" required value="${columnWidths[i]}">px</div>`,
    )
    .join("");
  settingsDialog(
    "モデル表の列設定",
    rows + '<p role="alert"></p>',
    (box) => {
      const hidden = new Set();
      box.querySelectorAll("[type=checkbox]").forEach((field, i) => {
        if (!field.checked) hidden.add(i);
      });
      if (hidden.size === columnNames.length) {
        box.querySelector("[role=alert]").textContent =
          "少なくとも1列は表示してください。";
        return false;
      }
      const widths = Array.from(box.querySelectorAll("[type=number]"));
      if (widths.some((field) => !field.reportValidity())) return false;
      hiddenColumns = hidden;
      columnWidths = widths.map((field) => field.valueAsNumber);
      applyColumns(host);
    },
    () => {
      hiddenColumns.clear();
      columnWidths = [...defaultWidths];
      applyColumns(host);
    },
  );
}
const foldedRows = new Set(),
  extraRows = new Set();
function prepareOutlineRow(item) {
  if (!matches(item, explorerFilter) || (explorerFilter.group && !item.type)) {
    explorerFilter = searchModel();
    query = "";
  }
  for (const p of ancestry(item)) foldedRows.delete(p.id);
}
function showOutlineRow(id, focus = false) {
  const row = $('#outline tr[data-item="' + id + '"]');
  if (focus) row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: "center", inline: "nearest" });
}
function focusOutline(id) {
  prepareOutlineRow(get(id));
  selected = id;
  openTab(tableTab);
  showOutlineRow(id, true);
}
function revealInView(id) {
  const n = get(id);
  if (!n) return;
  if (n.kind === "directory") return focusOutline(id);
  if (isView(id) || isConventions(id)) return openTab(id);
  const path = ancestry(n);
  for (const parent of path.filter((p) => p.type && p !== n)) {
    expanded.add(parent.id);
    more.add(parent.id);
  }
  const view = roots().some((root) => path.includes(root))
    ? activeView
    : pkgOf(n).id;
  openTab(view);
  select(id);
  const anchor = cards().anchors.get(id);
  if (!anchor) return;
  const w = $("#work");
  scale = Math.max(0.85, scale);
  ox = w.clientWidth / 2 - (anchor.box.x + 92) * scale;
  oy = w.clientHeight / 2 - (anchor.box.y + anchor.y) * scale;
  transform();
}
function outlineLinks(n) {
  if (isConventions(n.id))
    return `<tr class="more-row" data-item="${n.id}"><td colspan="8"><button class="text" data-reveal="${n.id}">記述規約を開く</button></td></tr>`;
  const link = (p, info = "") =>
    `<button class="text" data-reveal="${p.id}" title="${esc(pathName(p))}">${glyph(p)}${esc(p.name)}${info ? " · " + esc(info) : ""}</button>`;
  const line = (title, body) =>
    `<div><b>${title}</b><div>${body || '<span class="empty">なし</span>'}</div></div>`;
  const doc =
    n.type || ["package", "view"].includes(n.kind)
      ? '<button class="text description" data-detail="' +
        n.id +
        '">' +
        esc(n.doc || "説明を追加") +
        "</button>"
      : "";
  const targets = (d) =>
    related(n.id, d)
      .map((e) => link(other(e, d), label(relations, e.type)))
      .join("");
  const definition = node(n.definition);
  const guided =
    n.type === "requirement" &&
    (guidedRequirement(n) || n.specGroup || n.reason || n.explanation);
  const details = guided
    ? line("区分", usdmLevel(n)) +
      line("ID", esc(n.shortName)) +
      (n.specGroup ? line("仕様グループ", esc(n.specGroup)) : "") +
      line("本文", doc) +
      line("理由", esc(n.reason || "")) +
      line("説明", esc(n.explanation || ""))
    : line("説明", doc);
  return `<tr class="more-row" data-item="${n.id}"><td colspan="8"><div class="more-body">${details}${line("ビュー", link(n, "開く"))}
    ${line("リレーション元", targets(0))}${line("リレーション先", targets(1))}
    ${line(
      "使用元",
      users(n)
        .map((p) => link(p))
        .join(""),
    )}${line("使用先", definition ? link(definition) : "")}</div></td></tr>`;
}
function outlineRows() {
  return indexed(outlineRowsIndexed);
}
function outlineRowsIndexed() {
  const state = explorerFilter;
  const hierarchyRows = hierarchy();
  const filtered = !!(
    state.query ||
    state.relation ||
    state.key ||
    state.group ||
    state.kind
  );
  const found = hierarchyRows.map(([n]) => n).filter((n) => matches(n, state));
  const rows = [];
  function branch(n, level) {
    const kids = filtered ? [] : items(n.id),
      folded = foldedRows.has(n.id);
    const def = node(n.definition);
    const links = n.type
      ? related(n.id, 0).length + related(n.id, 1).length
      : "";
    const meta = (n.metadata || [])
      .map((m) => m.key + " = " + m.value)
      .join(" / ");
    const cell = (value) => `<td title="${esc(value)}">${esc(value)}</td>`;
    const more = extraRows.has(n.id);
    rows.push(`<tr data-item="${n.id}" tabindex="0" aria-level="${level + 1}" ${kids.length ? 'aria-expanded="' + !folded + '"' : ""}>
      <td title="${esc(pathName(n))}"><div class="row-title" style="padding-left:${level * 15}px">
      ${kids.length ? `<button data-fold-row title="${folded ? "展開" : "折り畳む"}">${icon(folded ? "next" : "down")}</button>` : "<i></i>"}
      <button data-extra-row title="${more ? "詳細を閉じる" : "さらに表示"}" aria-expanded="${more}">${icon(more ? "minus" : "dots")}</button>
      ${glyph(n)}<span class="cut">${esc(n.name)}</span></div></td>
      ${cell(kindOf(n))}${cell(n.role || "")}<td>${def ? `<button class="text" data-reveal="${def.id}" title="${esc(pathName(def))}">${esc(def.name)}</button>` : ""}</td>
      ${cell(items(n.id).length)}${cell(links)}${cell(meta)}<td>${n.doc ? `<button data-description aria-expanded="${more}" class="text" title="${esc(n.doc)}">${esc(n.doc)}</button>` : ""}</td></tr>`);
    if (more) rows.push(outlineLinks(n));
    if (!folded) for (const k of kids) branch(k, level + 1);
  }
  if (state.group) {
    for (const [key, list] of metadataGroups(found, state)) {
      rows.push(
        '<tr class="group-title"><td colspan="8">' + esc(key) + "</td></tr>",
      );
      list.forEach((n) => branch(n, 0));
    }
  } else for (const n of filtered ? found : items("")) branch(n, 0);
  const host = $("#outline"),
    body = host.querySelector("tbody");
  const markup =
    rows.join("") || '<tr><td colspan="8">該当する要素がありません</td></tr>';
  if (body.lastMarkup !== markup) {
    body.innerHTML = markup;
    body.lastMarkup = markup;
    applyColumns(host);
  }
  for (const row of body.querySelectorAll("[data-item]:not(.more-row)"))
    row.classList.toggle("active", row.dataset.item === selected);
  for (const b of host.querySelectorAll("[data-all]")) b.disabled = filtered;
  host.querySelector(".count").textContent = filtered
    ? "絞り込み中 · " +
      found.filter((n) => !state.group || n.type).length +
      " 件"
    : found.length + " 件";
}
function renderOutline() {
  const host = $("#outline");
  host.querySelector("input[type=search]").value = query;
  searchOptions(host.querySelector(".table-options"), explorerFilter, () => {
    searchOptions($("#filter-settings"), explorerFilter, tree);
    tree();
  });
  outlineRows();
}
function initOutline() {
  const host = $("#outline");
  host.innerHTML = `<div class="outline-tools line"><input type="search" placeholder="モデルを検索" aria-label="モデル表を検索"><span class="count"></span><span class="space"></span>
  <button data-columns>列設定</button><button data-all="open">${icon("down")}すべて展開</button><button data-all="close">${icon("next")}折り畳む</button></div><div class="table-options"></div>
  <div class="table-scroll"><style></style><table><thead><tr>${columnNames.map((n) => "<th>" + n + '<span class="resize-column" title="ドラッグで列幅を変更"></span></th>').join("")}</tr></thead><tbody></tbody></table></div>`;
  host.querySelector("[data-columns]").onclick = () => configureColumns(host);
  host.querySelectorAll(".resize-column").forEach((handle, i) => {
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const width = columnWidths[i],
        table = host.querySelector("table"),
        total = parseFloat(table.style.width);
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (move) => {
        const next = Math.max(
          64,
          Math.min(1600, Math.round(width + move.clientX - e.clientX)),
        );
        columnWidths[i] = next;
        handle.parentElement.style.width = next + "px";
        table.style.width = total + next - width + "px";
      };
      handle.onlostpointercapture = () => (handle.onpointermove = null);
    };
  });
  host.querySelector("input").oninput = (e) => {
    query = e.target.value;
    $("#left .search input").value = query;
    tree();
  };
  host.onclick = outlineAction;
  host.onkeydown = (e) => {
    if (
      ["F2", "Enter", "ArrowLeft", "ArrowRight"].includes(e.key) &&
      e.target.matches("tr")
    ) {
      e.preventDefault();
      outlineAction(e);
    }
  };
}
function outlineAction(e) {
  const b = e.target.closest("button");
  if (b?.dataset.all) {
    foldedRows.clear();
    if (b.dataset.all === "close")
      for (const [n] of hierarchy())
        if (items(n.id).length) foldedRows.add(n.id);
    return outlineRows();
  }
  if (b?.dataset.reveal) return revealInView(b.dataset.reveal);
  if (b?.dataset.detail) {
    if (node(b.dataset.detail)) return openTab(b.dataset.detail);
    select(b.dataset.detail);
    showPane("general");
    return $("#general [name=doc]").focus();
  }
  const row = e.target.closest("tr[data-item]:not(.more-row)");
  if (!row) return;
  const id = row.dataset.item;
  if (b || e.key === "ArrowLeft" || e.key === "ArrowRight") {
    const set = b?.matches("[data-extra-row],[data-description]")
      ? extraRows
      : foldedRows;
    const add = e.key ? e.key === "ArrowLeft" : !set.has(id);
    set[add ? "add" : "delete"](id);
    outlineRows();
    if (e.key) $('#outline tr[data-item="' + id + '"]')?.focus();
    return;
  }
  if (e.detail === 2 || e.key === "Enter") {
    if (node(id) || isView(id) || isConventions(id)) return revealInView(id);
    foldedRows[foldedRows.has(id) ? "delete" : "add"](id);
    return outlineRows();
  }
  select(id);
  if (e.key === "F2") run("edit");
}
