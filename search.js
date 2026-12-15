"use strict";
function searchModel() {
  return {
    query: "",
    kind: "",
    relation: "",
    base: "",
    key: "",
    value: "",
    group: false,
  };
}
let explorerFilter = searchModel();
function kindOf(n) {
  return n.type ? typeLabel(n) : kinds[n.kind][2];
}
function searchOptions(host, state, update, allowBase = true) {
  const keys = [
    ...new Set(
      model.nodes.flatMap((n) => (n.metadata ?? []).map((m) => m.key)),
    ),
  ].sort();
  const values = [
    ...new Set(
      model.nodes.flatMap((n) =>
        (n.metadata ?? [])
          .filter((m) => m.key === state.key)
          .map((m) => m.value),
      ),
    ),
  ].sort();
  const relations = [
    ["", "すべて"],
    ["parent", "所有元"],
    ["child", "所有先（直接）"],
    ["below", "所有先（すべて）"],
    ["in", "リレーション元"],
    ["out", "リレーション先"],
    ["both", "リレーション両方向"],
    ["uses", "使用元"],
    ["def", "使用先"],
  ];
  function select(key, labels) {
    return `<select data-filter="${key}">${options(labels, state[key])}</select>`;
  }
  const open =
    host.querySelector("details")?.open ??
    !!(state.relation || state.key || state.group);
  host.innerHTML = `<details class="filters" ${open ? "open" : ""}><summary>検索オプション</summary>
 ${
   allowBase
     ? `<button type="button" class="text" data-base title="${esc(get(state.base) ? pathName(get(state.base)) : "")}">${icon("search")}${esc(get(state.base)?.name ?? "基準要素を参照...")}</button>
 <label>基準から見た関係${select("relation", relations)}</label>`
     : ""
 }
 <label>メタデータ${select("key", [["", "全項目"], ...keys.map((k) => [k, k])])}</label>
 ${state.key ? `<label>値${select("value", [["", "すべて"], ...values.map((v) => [v, v])])}</label>` : ""}
 <label class="check"><input type="checkbox" data-filter="group" ${state.group ? "checked" : ""}>メタデータごとに並び替え</label>
 <button type="button" class="text" data-reset>条件をクリア</button></details>`;
  const rebuild = () => {
    searchOptions(host, state, update, allowBase);
    update();
  };
  host.onchange = (e) => {
    const k = e.target.dataset.filter;
    if (!k) return;
    state[k] = k === "group" ? e.target.checked : e.target.value;
    if (k === "key") state.value = "";
    rebuild();
  };
  host.querySelector("[data-reset]").onclick = () => {
    Object.assign(state, searchModel(), {
      query: state.query,
      kind: state.kind,
    });
    rebuild();
  };
  if (allowBase)
    host.querySelector("[data-base]").onclick = () =>
      chooseReference(
        "基準要素",
        hierarchy().map(([n]) => n),
        state.base,
        (id) => {
          state.base = id;
          if (!state.relation) state.relation = "child";
          rebuild();
        },
        false,
        true,
      );
}
function matches(n, s) {
  const base = get(s.base);
  if (s.kind && s.kind !== kindOf(n)) return false;
  if (s.query) {
    const text = [
      pathName(n),
      n.shortName,
      n.doc,
      n.reason,
      n.explanation,
      n.specGroup,
      kindOf(n),
      n.type ? roleLabel(n) : "",
    ]
      .join(" ")
      .toLowerCase();
    if (
      !s.query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((t) => text.includes(t))
    )
      return false;
  }
  if (
    s.key &&
    !n.metadata?.some(
      (m) => m.key === s.key && (!s.value || m.value === s.value),
    )
  )
    return false;
  if (!s.relation) return true;
  if (!base) return false;
  switch (s.relation) {
    case "parent":
      return base.parent === n.id;
    case "child":
      return n.parent === base.id;
    case "below":
      return n !== base && within(n, base.id);
    case "def":
      return n.id === base.definition;
    case "uses":
      return n.definition === base.id;
    default:
      return model.edges.some(
        (e) =>
          (s.relation !== "out" && e.to === base.id && e.from === n.id) ||
          (s.relation !== "in" && e.from === base.id && e.to === n.id),
      );
  }
}
function resultTree(state, chosen, allowed, folded, referenceMode, windowRows) {
  const filtered =
    state.query || state.kind || state.relation || state.key || state.group;
  const found =
    filtered &&
    hierarchy()
      .map(([n]) => n)
      .filter((n) => matches(n, state));
  function branch(n, depth, root = false) {
    const kids = items(n.id);
    const closed = filtered ? !folded.has(n.id) : folded.has(n.id);
    const indent = depth * 14 + 8;
    const valid = !allowed || allowed.has(n.id);
    const path = root && filtered ? pathName(n) : n.name;
    const html = `<button type="button" class="row ${chosen === n.id ? "active" : ""}" ${referenceMode ? "data-id" : "data-node"}="${n.id}" title="${esc(pathName(n))}" data-valid="${valid}" style="padding-left:${indent}px"><b data-toggle>${kids.length ? icon(closed ? "next" : "down") : ""}</b>${glyph(n)}<span>${esc(path)}</span>${n.role === "def" ? "<small>def</small>" : ""}${referenceMode ? "<small>" + kindOf(n) + "</small>" : ""}</button>`;
    if (windowRows) windowRows.push([n.id, html]);
    const nested = closed ? "" : kids.map((k) => branch(k, depth + 1)).join("");
    return windowRows ? "" : html + nested;
  }
  const rows = (list) => list.map((n) => branch(n, 0, true)).join("");
  if (!state.group)
    return rows(filtered ? found : items("")) || '<p class="sub">該当なし</p>';
  return (
    metadataGroups(found, state)
      .map(([key, list]) => "<h3>" + esc(key) + "</h3>" + rows(list))
      .join("") || '<p class="sub">該当なし</p>'
  );
}
function metadataGroups(found, state) {
  const groups = new Map();
  for (const n of found) {
    if (!n.type) continue;
    const fields = (n.metadata ?? []).filter(
      (m) => !state.key || m.key === state.key,
    );
    for (const key of fields.length ? fields.map((m) => m.key) : ["未設定"]) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(n);
    }
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, "ja"));
}
function chooseReference(title, list, value, apply, optional, nested = false) {
  const popup = reference.open ? reference.cloneNode(true) : reference;
  if (popup !== reference) {
    popup.removeAttribute("open");
    popup.id = "base-reference";
    document.body.append(popup);
    popup.onclose = () => popup.remove();
  }
  const find = (s) => popup.querySelector(s);
  const search = find("input"),
    filter = find("select"),
    results = find("#reference-results"),
    accept = find("#apply-reference");
  const permitted = new Set(list.map((n) => n.id)),
    folded = new Set(),
    state = searchModel();
  let chosen = value;
  find("h2").textContent = "他要素を参照...　" + title;
  search.value = "";
  filter.innerHTML = options(
    [
      ["", "すべての種類"],
      ...Array.from(new Set(list.map(kindOf)), (k) => [k, k]),
    ],
    "",
  );
  function populate() {
    if (!indexForModel()) return indexed(populate);
    results.innerHTML = resultTree(state, chosen, permitted, folded, true);
    const valid = list.filter((n) => matches(n, state));
    find("#reference-count").textContent = valid.length + " 件の選択候補";
    accept.disabled =
      !permitted.has(chosen) || !valid.some((n) => n.id === chosen);
  }
  function finish(id) {
    popup.close();
    apply(id);
  }
  searchOptions(find(".ref-filters"), state, populate, !nested);
  search.oninput = () => {
    state.query = search.value;
    populate();
  };
  filter.onchange = () => {
    state.kind = filter.value;
    populate();
  };
  results.onclick = (e) => {
    const row = e.target.closest("[data-id]");
    if (!row) return;
    const id = row.dataset.id;
    if (e.target.closest("[data-toggle]") || !permitted.has(id)) {
      if (folded.has(id)) folded.delete(id);
      else folded.add(id);
      populate();
      return;
    }
    chosen = id;
    for (const r of results.querySelectorAll("[data-id]"))
      r.classList.toggle("active", r.dataset.id === id);
    accept.disabled = false;
    if (e.detail === 2) finish(chosen);
  };
  find("#clear-reference").hidden = !optional || !value;
  find("#clear-reference").onclick = () => finish("");
  find("#cancel-reference").onclick = () => popup.close();
  accept.onclick = () => finish(chosen);
  populate();
  popup.showModal();
  results.scrollTop = 0;
  results.querySelector(".active")?.scrollIntoView({ block: "nearest" });
}
function standardMetadata(row) {
  const fields = [
    ["Issue.text", "", "要素に関する課題"],
    ["Rationale.text", "", "選択や設計判断の根拠"],
    [
      "StatusInfo.status",
      "open",
      "進捗状態（open、done、closed、tbc、tbd、tbr）",
    ],
    ["StatusInfo.owner", "", "現在の担当者"],
    ["StatusInfo.originator", "", "起案者"],
    ["Risk.probability", "", "リスクの発生確率（0～1）"],
    ["Risk.impact", "", "リスクの影響度（0～1）"],
    ["projectName", model.name, "プロジェクト名"],
    ["author", "", "作成者"],
    ["modifiedAt", new Date().toISOString(), "更新日時"],
    ["approved", "false", "承認済みかどうか"],
    ["approver", "", "承認担当者"],
    ["toolName", "", "利用ツール名"],
    ["uri", "", "関連するリソースの識別子"],
  ];
  const pop = $("#standards");
  pop.innerHTML = `<h2>標準メタデータを利用</h2><p class="sub">SysML 2.0 の記述例をもとにした項目です。初期値は編集できます。</p><table><thead><tr><th>キーワード</th><th>デフォルト値</th><th>用途</th></tr></thead><tbody>${fields.map((a, i) => `<tr tabindex="0" data-index="${i}">${a.map((v) => "<td>" + esc(v || "（空欄）") + "</td>").join("")}</tr>`).join("")}</tbody></table><div class="actions"><button>キャンセル</button><button class="primary" disabled>使用</button></div>`;
  const use = pop.querySelector(".primary");
  let index;
  function insert() {
    const [key, value] = fields[index];
    const html = metadataRow({ key, value });
    if (row.children[0].value || row.children[2].value)
      row.insertAdjacentHTML("afterend", html);
    else row.outerHTML = html;
    pop.close();
  }
  function select(tr) {
    pop.querySelector(".active")?.classList.remove("active");
    tr.classList.add("active");
    index = tr.dataset.index;
    use.disabled = false;
  }
  pop.onclick = (e) => {
    const tr = e.target.closest("tr[data-index]");
    if (tr) {
      select(tr);
      if (e.detail === 2) insert();
    }
  };
  pop.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.dataset.index !== undefined) {
      select(e.target);
      insert();
    }
  };
  pop.querySelector("button").onclick = () => pop.close();
  use.onclick = insert;
  pop.showModal();
}
