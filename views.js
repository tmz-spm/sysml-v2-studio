"use strict";
function ownerColor(n) {
  if (/^#[\da-f]{6}$/i.test(n.color)) return n.color;
  const palette = [
    "#3b82d0",
    "#8b65c8",
    "#258876",
    "#c47c27",
    "#c1597c",
    "#428da4",
  ];
  return palette[
    Array.from(n.id || n.name).reduce(
      (sum, char) => sum + char.charCodeAt(0),
      0,
    ) % palette.length
  ];
}
function viewRoots(v) {
  const targets = new Set(v.targets ?? [scope(v.id)]);
  const candidates = model.nodes.filter((n) =>
    ancestry(n).some((p) => targets.has(p.id)),
  );
  const ids = new Set(candidates.map((n) => n.id));
  return candidates.filter(
    (n) =>
      !ancestry(n)
        .slice(0, -1)
        .some((p) => ids.has(p.id)),
  );
}
const displayOverrides = new Map();
function graphSettings(view) {
  return (
    displayOverrides.get(view.id) ?? { ownershipLines: !!view.ownershipLines }
  );
}
function settingsDialog(title, body, apply, reset) {
  const box = document.createElement("dialog");
  box.className = "display-settings";
  box.innerHTML = `<h2>${title}</h2>${body}<div class="actions"><button class="text" data-reset-settings>初期化</button><span class="space"></span><button data-cancel-settings>キャンセル</button><button class="primary" data-apply-settings>適用</button></div>`;
  document.body.append(box);
  box.onclose = () => box.remove();
  box.querySelector("[data-cancel-settings]").onclick = () => box.close();
  box.querySelector("[data-reset-settings]").onclick = () => {
    box.close();
    reset();
  };
  box.querySelector("[data-apply-settings]").onclick = () => {
    if (apply(box) !== false) box.close();
  };
  box.showModal();
  return box;
}
function displayOptions(view) {
  const current = graphSettings(view);
  function update(next) {
    if (next) displayOverrides.set(view.id, next);
    else displayOverrides.delete(view.id);
    render(true);
    draw();
    const after = graphSettings(view);
    if (
      current.ownershipLines !== after.ownershipLines ||
      !!current.horizontal !== !!after.horizontal
    )
      fit();
  }
  const box = settingsDialog(
    "表示内容切り替え",
    `
    <p class="sub">このタブを閉じるとビューの設定に戻ります。</p>
    <label class="check"><input type="checkbox" name="showOwners" ${current.ownershipLines ? "checked" : ""}>所有関係を線で表示</label>
    <label>所有関係の向き<select name="orientation"><option value="down">上から下</option><option value="right" ${current.horizontal ? "selected" : ""}>左から右</option></select></label>
    <h4>表示するリレーション</h4>
    <div class="settings-grid">${Object.entries(relations)
      .map(
        ([kind, name]) =>
          `<label class="check"><input type="checkbox" value="${kind}" name="edgeKind" ${(current.visible?.has(kind) ?? view.lines !== false) ? "checked" : ""}>${name}（${kind}）</label>`,
      )
      .join("")}</div>`,
    (form) =>
      update({
        ownershipLines: form.querySelector("[name=showOwners]").checked,
        horizontal:
          form.querySelector("[name=showOwners]").checked &&
          form.querySelector("select").value === "right",
        visible: new Set(
          Array.from(
            form.querySelectorAll("[name=edgeKind]:checked"),
            (input) => input.value,
          ),
        ),
        positions: current.positions ?? {},
      }),
    () => update(null),
  );
  const toggle = box.querySelector("[name=showOwners]");
  toggle.onchange = () =>
    (box.querySelector("select").disabled = !toggle.checked);
  toggle.onchange();
}
function ownershipToggle(view) {
  return `<label class="check ownership-toggle" title="子要素を独立したノードで表示します。◆ が所有元です。"><input type="checkbox" name="ownershipLines" ${view.ownershipLines ? "checked" : ""}>所有関係を線で表示</label>`;
}
// Allocate one column per leaf. Center each owner over its immediate children.
// The nested card layout and the model's actual relations are left untouched.
function ownershipCards(view, roots) {
  const settings = graphSettings(view);
  const horizontal = settings.horizontal;
  const byParent = new Map(),
    anchors = new Map(),
    boxes = [];
  for (const n of model.nodes) {
    if (!byParent.has(n.parent)) byParent.set(n.parent, []);
    byParent.get(n.parent).push(n);
  }
  function measure(n) {
    const kids = (byParent.get(n.id) || []).map(measure);
    const width = kids.reduce((sum, k) => sum + k.width, 0) || 1;
    const depth = 1 + kids.reduce((max, k) => Math.max(max, k.depth), 0);
    return { n, kids, width, depth };
  }
  function place({ n, kids }, column, row) {
    const box = { n, height: 86, rows: "" };
    boxes.push(box);
    anchors.set(n.id, { box, y: 43 });
    let next = column;
    const centers = kids.map((k) => {
      const center = place(k, next, row + 1);
      next += k.width;
      return center;
    });
    const x = kids.length ? (centers[0] + centers.at(-1)) / 2 : column * 312;
    const saved = (horizontal ? settings.positions : view.ownershipPositions)?.[
      n.id
    ];
    box.x = saved?.x ?? (horizontal ? row * 312 : x);
    box.y = saved?.y ?? (horizontal ? (x / 312) * 160 : row * 190);
    return x;
  }
  const trees = roots.map(measure);
  const area = trees.reduce((sum, t) => sum + t.width * t.depth, 0);
  const limit = Math.ceil(Math.sqrt(area));
  let column = 0,
    row = 0,
    height = 0;
  for (const tree of trees) {
    if (column && column + tree.width > limit) {
      row += height;
      column = height = 0;
    }
    place(tree, column, row);
    column += tree.width;
    height = Math.max(height, tree.depth);
  }
  return { anchors, boxes };
}
function ownershipWires(anchors, boxes) {
  const horizontal = graphSettings(entry(activeView)).horizontal;
  const paths = [];
  for (const child of boxes) {
    const parent = anchors.get(child.n.parent)?.box;
    if (!parent) continue;
    const dx = child.x - parent.x,
      dy = child.y - parent.y;
    let line;
    if ((!horizontal && Math.abs(dy) >= 110) || Math.abs(dx) < 205) {
      const sign = dy < 0 ? -1 : 1;
      line = `M${parent.x + 92} ${parent.y + 43 + 43 * sign} V${(parent.y + child.y) / 2 + 43} H${child.x + 92} V${child.y + 43 - 43 * sign}`;
    } else {
      const sign = dx < 0 ? -1 : 1;
      line = `M${parent.x + 92 + 92 * sign} ${parent.y + 43} H${(parent.x + child.x) / 2 + 92} V${child.y + 43} H${child.x + 92 - 92 * sign}`;
    }
    paths.push(
      `<path class="ownership-wire" data-child="${child.n.id}" d="${line}" marker-start="url(#ownership-diamond)"><title>所有元　${esc(parent.n.name)} → 子要素　${esc(child.n.name)}</title></path>`,
    );
  }
  return `<defs><marker id="ownership-diamond" markerWidth="18" markerHeight="14" refX="0" refY="7" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 7L9 1L18 7L9 13Z" fill="#167d77"/></marker></defs><g stroke="#167d77" stroke-width="2" fill="none" stroke-linejoin="round">${paths.join("")}</g>`;
}
function ownerLayer(n, x, y, anchors) {
  if (anchors.has(n.parent)) return "";
  const chain = ancestry(n)
    .slice(0, -1)
    .filter((p) => p.kind !== "directory");
  return `<div class="owner-layer" style="left:${x}px;top:${y - chain.length * 4 - 4}px">${chain
    .map(
      (p) =>
        `<button data-owner="${p.id}" title="${esc(pathName(p))}" aria-label="所有元 ${esc(p.name)}" style="--layer:${ownerColor(p)}"></button>`,
    )
    .join("")}</div>`;
}
function nameEditor(n) {
  return `<form class="identity line editor" data-id="${n.id}">${glyph(n)}<input name="name" aria-label="名前" required maxlength="100" ${folderSession && !n.parent ? 'readonly title="プロジェクト名は保存先フォルダー名です"' : ""} value="${esc(n.name)}"></form>`;
}
const viewTargetDrafts = new WeakMap();
const viewTargetPageSize = 40;
function viewFields(v) {
  return `<fieldset class="view-options" data-view-targets="${esc(JSON.stringify(v.targets ?? []))}"><legend>表示対象</legend>
 <label class="view-range">範囲<select name="range" aria-label="表示範囲"><option value="owner">所有範囲の全要素</option><option value="custom" ${v.targets ? "selected" : ""}>一覧から対象を個別に選ぶ</option></select></label>
 <p class="sub" data-view-owner-hint ${v.targets ? "hidden" : ""}>メタデータや別の場所から選ぶには「一覧から対象を個別に選ぶ」に切り替えます。</p>
 <div data-view-picker ${v.targets ? "" : "hidden"}>
  <p class="sub">パッケージ・ファイル・フォルダーの配下や、要素が所有する子要素も表示します。</p>
  <div class="view-pick-columns">
   <div class="view-pick-panel">
    <h4>候補一覧</h4>
    <div class="view-pick-filters">
     <label>検索<input type="search" data-view-search placeholder="名前・パス・メタデータ"></label>
     <label>種類<select data-view-kind><option value="">すべて</option><option value="metadata">メタデータ</option><option value="package">パッケージ</option><option value="element">要素</option><option value="file">ファイル</option><option value="directory">フォルダー</option></select></label>
    </div>
    <div data-view-metadata hidden>
     <div class="view-pick-filters">
      <label>項目<select data-view-key></select></label>
      <label>値<select data-view-value></select></label>
     </div>
     <p class="sub">追加時点で一致する要素を個別に登録します。値の変更や新規作成で対象が自動で増減することはありません。</p>
     <button class="text" type="button" data-view-add-matches disabled>一致する要素を追加</button>
    </div>
    <p class="view-pick-count sub" data-view-count="results" role="status"></p>
    <ul class="view-pick-list" data-view-list="results" aria-label="表示対象の候補"></ul>
    ${viewPickPager("results")}
   </div>
   <div class="view-pick-panel">
    <div class="view-pick-heading"><h4>選択した対象</h4><button type="button" class="text" data-view-clear>すべて外す</button></div>
    <p class="view-pick-count sub" data-view-count="selected" role="status"></p>
    <p class="view-pick-warning" data-view-warning role="status" hidden></p>
    <ul class="view-pick-list" data-view-list="selected" aria-label="選択した表示対象"></ul>
    ${viewPickPager("selected")}
   </div>
  </div>
 </div>
 <div class="view-render-options" aria-label="表示オプション">
  <label class="check"><input type="checkbox" name="lines" ${v.lines === false ? "" : "checked"}>リレーションを表示</label>
  ${ownershipToggle(v)}
  <label class="check"><input type="checkbox" name="layers" ${v.layers === false ? "" : "checked"}>所有層を表示</label>
 </div>
</fieldset>`;
}
function viewPickPager(name) {
  return `<div class="view-pick-pages" data-view-pages="${name}" hidden>
    <button type="button" data-view-page="-1">前へ</button>
    <span data-view-page-number></span>
    <button type="button" data-view-page="1">次へ</button>
  </div>`;
}
function viewTargetCatalog() {
  return indexed(() => {
    const list = hierarchy().map(([n]) => n);
    const nonempty = new Set(model.nodes.map((n) => n.id));
    for (let i = list.length - 1; i >= 0; i--)
      if (nonempty.has(list[i].id)) nonempty.add(list[i].parent);
    return list
      .filter((n) => n.kind !== "view" && n.kind !== "conventions")
      .map((n) => {
        const path = pathName(n);
        const type = n.type ? typeLabel(n) : kinds[n.kind][2];
        const metadata = n.metadata ?? [];
        return {
          id: n.id,
          name: n.name,
          path,
          type,
          kind: n.type ? "element" : n.kind,
          metadata,
          nonempty: nonempty.has(n.id),
          search: viewSearchText(
            [
              path,
              n.shortName,
              type,
              ...metadata.flatMap((m) => [m.key, m.value]),
            ].join(" "),
          ),
        };
      });
  });
}
const viewSearchText = (text) => text.normalize("NFKC").toLowerCase();
function initViewFields(box) {
  if (viewTargetDrafts.has(box)) return;
  const targets = new Set(JSON.parse(box.dataset.viewTargets));
  viewTargetDrafts.set(box, targets);
  const find = (s) => box.querySelector(s);
  const range = find("[name=range]");
  const panel = find("[data-view-picker]");
  const kind = find("[data-view-kind]");
  const search = find("[data-view-search]");
  const meta = find("[data-view-metadata]");
  const key = find("[data-view-key]");
  const value = find("[data-view-value]");
  const bulk = find("[data-view-add-matches]");
  const clear = find("[data-view-clear]");
  const warning = find("[data-view-warning]");
  const root = model.entries[0];
  const page = { results: 0, selected: 0 };
  let candidates,
    byId,
    groups,
    keys,
    values = [],
    found = [];
  function startPicker() {
    if (candidates) return;
    candidates = viewTargetCatalog();
    byId = new Map(candidates.map((item) => [item.id, item]));
    groups = new Map();
    for (const item of candidates) {
      for (const field of item.metadata) {
        if (!groups.has(field.key)) groups.set(field.key, new Set());
        groups.get(field.key).add(field.value);
      }
    }
    keys = [...groups.keys()].sort((a, b) => a.localeCompare(b, "ja"));
    key.innerHTML = optionList("全項目", keys);
    updateValues();
  }
  function optionList(all, texts) {
    return (
      `<option value="">${all}</option>` +
      texts
        .map(
          (text, i) =>
            `<option value="${i}">${esc(text || "（空欄）")}</option>`,
        )
        .join("")
    );
  }
  function updateValues() {
    values = [...(groups.get(keys[key.value]) ?? [])].sort((a, b) =>
      a.localeCompare(b, "ja"),
    );
    value.innerHTML = optionList("すべての値", values);
    value.disabled = !values.length;
  }
  function renderRows(name, list) {
    const last = Math.max(0, Math.ceil(list.length / viewTargetPageSize) - 1);
    page[name] = Math.min(last, Math.max(0, page[name]));
    const start = page[name] * viewTargetPageSize;
    const end = Math.min(start + viewTargetPageSize, list.length);
    const results = name === "results";
    const count = results
      ? "候補 " + list.length + " 件"
      : "選択 " + list.length + " 件";
    find(`[data-view-count="${name}"]`).textContent =
      (last ? count + `（${start + 1}〜${end} 件目）` : count) +
      (!results && !list.length ? "（対象を追加してください）" : "");
    const host = find(`[data-view-list="${name}"]`);
    host.innerHTML =
      list
        .slice(start, end)
        .map((item) => {
          const selected = targets.has(item.id);
          const verb = results ? (selected ? "追加済み" : "追加") : "外す";
          const act = results ? "add" : "remove";
          return `<li class="view-pick-item${selected ? " is-selected" : ""}">
        <div class="view-pick-description" title="${esc(item.path)}"><b>${esc(item.name)}</b><span>${esc(item.type)} · ${esc(item.path)}</span></div>
        <button type="button" class="text" data-view-${act}="${esc(item.id)}" aria-label="${esc(item.path + "：" + verb)}" ${results && selected ? 'aria-disabled="true"' : ""}>${verb}</button>
      </li>`;
        })
        .join("") ||
      (results
        ? '<li class="sub view-pick-empty">一致する候補がありません。</li>'
        : "");
    const pager = find(`[data-view-pages="${name}"]`);
    pager.hidden = last === 0;
    pager.querySelector("[data-view-page-number]").textContent =
      `${page[name] + 1} / ${last + 1}`;
    pager.firstElementChild.disabled = page[name] === 0;
    pager.lastElementChild.disabled = page[name] === last;
  }
  function renderSelection() {
    const count = found.reduce(
      (sum, item) => sum + Number(!targets.has(item.id)),
      0,
    );
    bulk.hidden = key.value === "";
    bulk.disabled = !key.value || !count;
    bulk.textContent = `一致する要素を追加（未追加 ${count} 件）`;
    const selected = [...targets].map(
      (id) =>
        byId.get(id) ?? {
          id,
          name: "見つからない対象",
          path: id,
          type: "参照切れ",
        },
    );
    const notices = [];
    if (targets.has(root.id))
      notices.push(
        `「${root.name}」はプロジェクト全体です。個別の範囲に絞るには、この対象を外してください。`,
      );
    const empty = selected.filter((item) => item.nonempty === false).length;
    if (empty)
      notices.push(
        `選択した範囲のうち ${empty} 件には要素がありません。空の範囲は SysML で expose を出力できません。`,
      );
    warning.hidden = !notices.length;
    warning.textContent = notices.join(" ");
    clear.disabled = !selected.length;
    renderRows("results", found);
    renderRows("selected", selected);
  }
  function filter() {
    const terms = viewSearchText(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const metadata = kind.value === "metadata";
    meta.hidden = !metadata;
    const k = keys[key.value];
    const v = values[value.value];
    page.results = 0;
    found = candidates.filter(
      (item) =>
        (!kind.value ||
          (metadata
            ? item.metadata.some(
                (field) =>
                  (k === undefined || field.key === k) &&
                  (v === undefined || field.value === v),
              )
            : item.kind === kind.value)) &&
        terms.every((term) => item.search.includes(term)),
    );
    renderSelection();
  }
  function showRange() {
    panel.hidden = range.value !== "custom";
    find("[data-view-owner-hint]").hidden = !panel.hidden;
    if (!panel.hidden) {
      startPicker();
      filter();
    }
  }
  range.addEventListener("change", showRange);
  kind.addEventListener("change", filter);
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) e.preventDefault();
  });
  key.addEventListener("change", () => {
    updateValues();
    filter();
  });
  value.addEventListener("change", filter);
  panel.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (data.viewPage) {
      const name = button.closest("[data-view-pages]").dataset.viewPages;
      page[name] += Number(data.viewPage);
      renderSelection();
      if (button.disabled)
        button.parentElement.querySelector("button:not(:disabled)")?.focus();
    } else if (button === bulk) {
      for (const item of found) targets.add(item.id);
      renderSelection();
      key.focus();
    } else if (button === clear) {
      targets.clear();
      renderSelection();
      search.focus();
    } else if (data.viewAdd !== undefined && !targets.has(data.viewAdd)) {
      targets.add(data.viewAdd);
      renderSelection();
      Array.from(panel.querySelectorAll("[data-view-add]"))
        .find((next) => next.dataset.viewAdd === data.viewAdd)
        ?.focus();
    } else if (data.viewRemove !== undefined) {
      const index = Array.from(button.closest("ul").children).indexOf(
        button.closest("li"),
      );
      targets.delete(data.viewRemove);
      renderSelection();
      const actions = panel.querySelectorAll("[data-view-remove]");
      (actions[Math.min(index, actions.length - 1)] ?? search).focus();
    }
  });
  showRange();
}
function readView(box) {
  return {
    targets:
      box.querySelector("[name=range]").value === "custom"
        ? [
            ...(viewTargetDrafts.get(box) ??
              new Set(JSON.parse(box.dataset.viewTargets))),
          ]
        : undefined,
    lines: box.querySelector("[name=lines]").checked,
    ownershipLines: box.querySelector("[name=ownershipLines]").checked,
    layers: box.querySelector("[name=layers]").checked,
  };
}
function validateViewDraft(draft) {
  if (draft.targets?.length === 0)
    return "表示対象を1件以上追加するか、範囲を「所有範囲の全要素」に切り替えてください。";
}
function openViewSettings(view) {
  const automatic = view.kind !== "view" || view.automatic;
  const project = model;
  const resolvedScope = scope(view.id);
  const scopeEntry = entry(resolvedScope);
  const owner =
    scopeEntry && viewOwner(scopeEntry)
      ? scopeEntry
      : indexed(() => byKind("package").find((p) => within(p, resolvedScope)));
  const title = automatic ? "自動生成ビュー設定" : "ビュー設定";
  const copy = automatic && owner;
  modal(
    title,
    `<p class="sub view-settings-scope">${esc(pathName(view))}</p>
     ${view.kind !== "view" ? '<p class="sub">このプロジェクトの表示設定としてブラウザーに保存します。</p>' : ""}
     ${displayOverrides.has(view.id) ? '<p class="sub">リレーションや所有関係の設定を変えると「表示内容切り替え」の一時設定は解除されます。</p>' : ""}
     ${viewFields(view)}`,
    () => {
      if (model !== project || tab !== view.id || entry(view.id) !== view)
        return "ビューが切り替わりました。設定を開き直してください。";
      const next = readView(dialog.querySelector(".view-options"));
      const error = validateViewDraft(next);
      if (error) return error;
      const changeDisplay =
        next.lines !== (view.lines !== false) ||
        next.ownershipLines !== !!view.ownershipLines;
      if (
        !changeDisplay &&
        next.layers === (view.layers !== false) &&
        JSON.stringify(next.targets) === JSON.stringify(view.targets)
      )
        return;
      if (changeDisplay) displayOverrides.delete(view.id);
      commit(() => {
        Object.assign(view, next);
        if (next.targets === undefined) delete view.targets;
      });
      fit();
    },
    "適用",
  );
  const fields = dialog.querySelector(".view-options");
  initViewFields(fields);
  if (copy) {
    const actions = dialog.querySelector(".actions");
    const create = document.createElement("button");
    create.type = "button";
    create.className = "text view-copy";
    create.dataset.viewCopy = "";
    create.textContent = "手動ビューとして作成…";
    create.onclick = () => {
      if (model !== project || tab !== view.id || entry(view.id) !== view)
        return;
      const draft = readView(fields);
      if (draft.targets === undefined && owner.id !== resolvedScope)
        draft.targets = [resolvedScope];
      dialog.close();
      createEntry("view", { ...draft, ownerId: owner.id });
    };
    actions.prepend(create);
  }
}
function entryFields(n) {
  if (isConventions(n.id))
    return `<div class="pad"><h4>${esc(n.name)}</h4><p class="sub">記述規約（Markdown）</p>${tab === n.id ? "" : button("conventions", "記述規約を開く", "text")}<p class="sub">${folderSession ? "プロジェクト直下の .md に自動保存します。" : "「ファイル → フォルダーに保存」でプロジェクトの保存先を選択できます。"}</p><p class="sub">構成や補助モードの変更を反映するには「再生成」を使います。手書きの内容は上書きされます。</p></div>`;
  let html = nameEditor(n);
  if (n.kind === "package" && model.assist)
    html +=
      '<div class="pad">' +
      phaseHint(n) +
      button("editPhase", "工程とパッケージ名を変更", "text") +
      "</div>";
  const manual = n.kind === "view" && !n.automatic;
  const scopeInfo = isView(n.id)
    ? '<button class="text" data-tab="' + n.id + '">ビューを開く</button>'
    : "";
  html += `<div class="pad"><div class="sub">${kinds[n.kind][2]}</div>${n.kind !== "directory" ? button("code", "コードを開く", "text") : ""}${n.id !== tab ? scopeInfo : ""}
 ${n.kind === "package" || manual ? button("relocate", "所有元の移動", "text") : ""}
 ${n.kind !== "view" ? colorInput(n) : ""}</div>`;
  if (["package", "view"].includes(n.kind))
    html += `<form class="editor content" data-id="${n.id}"><label>説明（doc）<textarea name="doc" rows="3">${esc(n.doc || "")}</textarea></label></form>`;
  if (n.kind === "package") html += importFields(n);
  return html;
}
function colorInput(n) {
  return `<label>所有層の色<input type="color" value="${ownerColor(n)}" data-color="${n.id}"></label>`;
}
function relocate(n) {
  const allowed = (o) =>
    !within(o, n.id) &&
    o.id !== n.parent &&
    (n.kind === "package"
      ? ["file", "package"].includes(o.kind)
      : n.kind === "view"
        ? viewOwner(o)
        : o.type || viewOwner(o));
  const list = hierarchy()
    .map(([o]) => o)
    .filter(allowed);
  if (!list.length) return alert("移動できる所有元がありません");
  chooseReference("所有元の移動", list, "", (id) => {
    const dest = get(id);
    const moved = { ...n, parent: id };
    const error = n.type ? actorError(moved) : nameError(moved);
    if (error) return alert(error);
    const count = items(n.id).length;
    if (
      count &&
      !confirm(
        "「" +
          n.name +
          "」には直接所有する子が " +
          count +
          " 件あります。配下すべてを「" +
          pathName(dest) +
          "」へ移動しますか？",
      )
    )
      return;
    commit(() => {
      if (n.type && dest.kind === "file") n.parent = ensurePackage(dest).id;
      else {
        changeOwnershipOrName(n, () => (n.parent = id));
        if (n.kind === "package" && dest.kind === "file") adoptViews(n);
      }
      if (isView(tab) && !within(n, scope(tab)))
        openView(n.type ? pkgOf(n).id : n.id);
    });
    fit();
  });
}
function closeTab(id) {
  displayOverrides.delete(id);
  const index = tabs.indexOf(id);
  if (index < 0) return;
  tabs.splice(index, 1);
  if (activeView === id) activeView = tabs.find(isView) ?? defaultScope().id;
  if (tab === id) {
    if (!tabs.length) {
      tab = "";
      selected = activeView;
      return render();
    }
    return openTab(tabs[Math.min(index, tabs.length - 1)]);
  }
  render();
}
function switchDetail(id) {
  if (!node(id) || id === tab) return;
  tabs = tabs.filter((t) => t !== id);
  tabs[tabs.indexOf(tab)] = id;
  openTab(id);
}
function initViews() {
  $("#tabs").onmousedown = (e) => {
    if (e.button === 1) e.preventDefault();
  };
  $("#tabs").onauxclick = (e) => {
    const item = e.target.closest("[data-tab]");
    if (e.button === 1 && item) {
      e.preventDefault();
      closeTab(item.dataset.tab);
    }
  };
  document.addEventListener("change", (e) => {
    if (e.target.matches("#tools [name=ownershipLines]") && isView(tab)) {
      const override = displayOverrides.get(tab);
      if (override) {
        override.ownershipLines = e.target.checked;
        if (!override.ownershipLines) override.horizontal = false;
        render(true);
        draw();
        fit();
        return;
      }
      commit(() => {
        entry(tab).ownershipLines = e.target.checked;
      });
      fit();
      return;
    }
    if (e.target.dataset.color)
      commit(() => (get(e.target.dataset.color).color = e.target.value));
  });
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.owner) select(btn.dataset.owner);
    if (btn.hasAttribute("data-view-settings") && isView(tab) && !dialog.open)
      openViewSettings(entry(tab));
  });
}
