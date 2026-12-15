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
function viewFields(v, auto = false) {
  const targets = v.targets;
  return `<fieldset class="view-options" ${auto ? "disabled" : ""}><legend>表示対象</legend>
 <select name="range" aria-label="表示対象"><option value="owner">所有範囲の全要素</option><option value="custom" ${targets ? "selected" : ""}>指定した範囲を横断</option></select>
 <div class="target-list" ${targets ? "" : "hidden"}>${(targets ?? []).map((id) => targetRow(get(id))).join("")}<button type="button" data-add-target class="text">＋ 表示対象を追加...</button></div>
 <label class="check"><input type="checkbox" name="lines" ${v.lines === false ? "" : "checked"}>リレーションを表示</label>
 ${ownershipToggle(v)}
 <label class="check"><input type="checkbox" name="layers" ${v.layers === false ? "" : "checked"}>所有層を表示</label></fieldset>`;
}
function targetRow(n) {
  if (!n) return "";
  return `<div class="line" data-target="${n.id}"><span title="${esc(pathName(n))}" class="cut">${esc(pathName(n))}</span><button type="button" data-remove-target title="対象から外す">${icon("close")}</button></div>`;
}
function readView(box) {
  return {
    targets:
      box.querySelector("[name=range]").value === "custom"
        ? Array.from(
            box.querySelectorAll("[data-target]"),
            (r) => r.dataset.target,
          )
        : undefined,
    lines: box.querySelector("[name=lines]").checked,
    ownershipLines: box.querySelector("[name=ownershipLines]").checked,
    layers: box.querySelector("[name=layers]").checked,
  };
}
function updateView(box) {
  if (dialog.contains(box)) return;
  const v = entry(box.closest("[data-view]").dataset.view);
  if (
    v.ownershipLines !== box.querySelector("[name=ownershipLines]").checked ||
    v.lines !== box.querySelector("[name=lines]").checked
  )
    displayOverrides.delete(v.id);
  commit(() => Object.assign(v, readView(box)));
  fit();
}
function entryFields(n) {
  if (isConventions(n.id))
    return `<div class="pad"><h4>${esc(n.name)}</h4><p class="sub">記述規約（Markdown）</p>${tab === n.id ? "" : button("conventions", "記述規約を開く", "text")}<p class="sub">${folderSession ? "プロジェクト直下の .md に自動保存します。" : "「保存」でプロジェクトの保存先を選択できます。"}</p><p class="sub">構成や補助モードの変更を反映するには「再生成」を使います。手書きの内容は上書きされます。</p></div>`;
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
 ${n.kind === "package" ? button("relocate", "所有元の移動", "text") : ""}
 ${n.kind !== "view" ? colorInput(n) : ""}</div>`;
  if (manual || n.id === activeView) {
    html += `<div class="pad" data-view="${n.id}"><b>${manual ? "ビュー設定" : "自動生成ビュー"}</b>${viewFields(n, !manual)}
 ${manual ? button("relocate", "所有元の移動", "text") : '<button class="text create-link" data-act="view">詳細調節をしたい場合はビューを手動で作成してください</button>'}</div>`;
  }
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
    const box = e.target.closest(".view-options");
    if (box) {
      box.querySelector(".target-list").hidden =
        box.querySelector("[name=range]").value !== "custom";
      updateView(box);
    }
    if (e.target.dataset.color)
      commit(() => (get(e.target.dataset.color).color = e.target.value));
  });
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.owner) select(btn.dataset.owner);
    const box = btn.closest(".view-options");
    if (!box) return;
    if (btn.hasAttribute("data-add-target")) {
      const list = hierarchy()
        .map(([n]) => n)
        .filter(
          (n) =>
            n.kind !== "view" &&
            n.kind !== "conventions" &&
            !box.querySelector('[data-target="' + n.id + '"]'),
        );
      chooseReference("表示対象", list, "", (id) => {
        btn.insertAdjacentHTML("beforebegin", targetRow(get(id)));
        updateView(box);
      });
    }
    if (btn.hasAttribute("data-remove-target")) {
      btn.closest("[data-target]").remove();
      updateView(box);
    }
  });
}
