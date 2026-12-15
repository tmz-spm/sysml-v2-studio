"use strict";
const paneDefs = {
  left: ["エクスプローラー", "tree"],
  workspace: ["作業スペース", "graph"],
  general: ["全般", "props"],
  ownership: ["所有関係", "tree"],
  relation: ["リレーション", "link"],
  usage: ["使用関係", "box"],
  metadata: ["メタデータ", "tag"],
};
const layoutKey = "sysml-studio-layout-v1";
const group = (...ids) => ({ ids, active: ids[0] });
const split = (axis, ratio, a, b) => ({ axis, ratio, a, b });
function defaultLayout() {
  return split(
    "x",
    0.19,
    group("left"),
    split("x", 0.69, group("workspace"), {
      ...group("general", "ownership", "relation", "usage", "metadata"),
      stack: true,
    }),
  );
}
let layoutRoot = defaultLayout(),
  closed = new Set(),
  minimized = new Set(["metadata"]),
  maximized = null;
function groups(t = layoutRoot) {
  return t.ids ? [t] : [...groups(t.a), ...groups(t.b)];
}
const findGroup = (id) => groups().find((g) => g.ids.includes(id));
function saveLayout() {
  try {
    localStorage.setItem(
      layoutKey,
      JSON.stringify({
        layoutRoot,
        closed: [...closed],
        minimized: [...minimized],
      }),
    );
  } catch {}
}
function loadLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey));
    if (!saved) return;
    const old = split(
      "x",
      0.19,
      group("left"),
      split(
        "x",
        0.72,
        group("workspace"),
        split(
          "y",
          0.58,
          group("general", "metadata"),
          group("ownership", "relation", "usage"),
        ),
      ),
    );
    if (
      !saved.closed.length &&
      JSON.stringify(saved.layoutRoot) === JSON.stringify(old)
    )
      return;
    const pending = new Set(Object.keys(paneDefs));
    function check(t, depth = 0) {
      if (depth >= Object.keys(paneDefs).length) return false;
      if (Array.isArray(t.ids))
        return (
          t.ids.includes(t.active) && t.ids.every((id) => pending.delete(id))
        );
      return (
        ["x", "y"].includes(t.axis) &&
        Number.isFinite(t.ratio) &&
        t.ratio > 0 &&
        t.ratio < 1 &&
        check(t.a, depth + 1) &&
        check(t.b, depth + 1)
      );
    }
    if (
      check(saved.layoutRoot) &&
      !pending.size &&
      saved.closed.every((id) => Object.hasOwn(paneDefs, id))
    ) {
      layoutRoot = saved.layoutRoot;
      closed = new Set(saved.closed);
      if (Array.isArray(saved.minimized))
        minimized = new Set(
          saved.minimized.filter((id) => Object.hasOwn(paneDefs, id)),
        );
    }
  } catch {}
}
function showPane(id) {
  const g = findGroup(id);
  const restoring = minimized.delete(id);
  if (g.stack) {
    closed.delete(id);
    if (maximized !== g) maximized = null;
    arrange();
    const section = $("#" + id).closest("details");
    section.open = true;
    section.scrollIntoView({ block: "start" });
    return;
  }
  if (
    !restoring &&
    !closed.has(id) &&
    g.active === id &&
    (!maximized || maximized === g)
  )
    return;
  closed.delete(id);
  if (maximized !== g) maximized = null;
  g.active = id;
  arrange();
}
function togglePane(id) {
  if (closed.has(id)) return showPane(id);
  closed.add(id);
  maximized = null;
  arrange();
}
function resetLayout() {
  minimized = new Set(["metadata"]);
  layoutRoot = defaultLayout();
  closed.clear();
  maximized = null;
  arrange();
}
function relocatePane(id, target, side) {
  const src = findGroup(id);
  if (
    !target ||
    (src === target && (side === "center" || src.ids.length === 1))
  )
    return;
  src.ids.splice(src.ids.indexOf(id), 1);
  minimized.delete(id);
  if (src.active === id) src.active = src.ids[0];
  // Keep closed panels in the split tree so reopening restores their exact location.
  function rewrite(t) {
    if (t === target) {
      if (side === "center") {
        delete t.stack;
        t.ids.push(id);
        t.active = id;
        return t;
      }
      const first = side === "left" || side === "top";
      const axis = ["left", "right"].includes(side) ? "x" : "y";
      return split(axis, 0.5, first ? group(id) : t, first ? t : group(id));
    }
    if (t.ids) return t.ids.length ? t : null;
    t.a = rewrite(t.a);
    t.b = rewrite(t.b);
    return t.a && t.b ? t : t.a || t.b;
  }
  layoutRoot = rewrite(layoutRoot);
  maximized = null;
  arrange();
}
function setRatio(el, t, value) {
  const horizontal = t.axis === "x",
    size = horizontal ? el.clientWidth : el.clientHeight;
  const limit = Math.min(0.43, (horizontal ? 122 : 65) / Math.max(1, size - 5));
  if (value != null) t.ratio = Math.max(limit, Math.min(1 - limit, value));
  el.style[horizontal ? "gridTemplateColumns" : "gridTemplateRows"] =
    `minmax(0,${t.ratio}fr) 5px minmax(0,${1 - t.ratio}fr)`;
}
function makeSplit(t, a, b) {
  const el = document.createElement("div");
  el.className = "split " + t.axis;
  const bar = document.createElement("div");
  bar.className = "divider";
  bar.tabIndex = 0;
  bar.role = "separator";
  bar.title = "ドラッグでサイズ変更・ダブルクリックで均等に分割";
  bar.setAttribute(
    "aria-orientation",
    t.axis === "x" ? "vertical" : "horizontal",
  );
  bar.ondblclick = () => {
    setRatio(el, t, 0.5);
    saveLayout();
  };
  bar.onkeydown = (e) => {
    const keys =
      t.axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    setRatio(el, t, t.ratio + (e.key === keys[0] ? -0.035 : 0.035));
    saveLayout();
  };
  bar.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    bar.onpointermove = (ev) =>
      setRatio(
        el,
        t,
        t.axis === "x"
          ? (ev.clientX - r.left) / r.width
          : (ev.clientY - r.top) / r.height,
      );
    bar.onlostpointercapture = () => {
      bar.onpointermove = null;
      saveLayout();
    };
  };
  el.append(a, bar, b);
  setRatio(el, t);
  return el;
}
function makeGroup(t) {
  const ids = t.ids.filter(
    (id) => !closed.has(id) && (t.stack || !minimized.has(id)),
  );
  if (!ids.length) return null;
  if (!ids.includes(t.active)) t.active = ids[0];
  const id = t.active;
  const el = document.createElement("div");
  el.className = "dock";
  el.dataset.group = id;
  if (t.stack) {
    el.classList.add("inspector-stack");
    for (const k of ids) {
      const section = document.createElement("details");
      const [title, key] = paneDefs[k];
      section.open = !minimized.has(k);
      section.innerHTML = `<summary class="dock-head" title="ドラッグで分割・クリックで開閉">${icon(key)}${title}<span class="space"></span><button type="button" data-minimize="${k}" aria-controls="${k}"></button><button type="button" data-hide title="${title}を閉じる">${icon("close")}</button></summary>`;
      const head = section.firstElementChild;
      head.onpointerdown = (e) => beginDock(e, k);
      const minimize = head.querySelector("[data-minimize]");
      function syncButton() {
        const label = title + (section.open ? "を最小化" : "を元に戻す");
        minimize.title = label;
        minimize.setAttribute("aria-label", label);
        minimize.setAttribute("aria-expanded", String(section.open));
        minimize.innerHTML = icon(section.open ? "minus" : "plus");
      }
      function syncState() {
        if (!section.isConnected || section.open !== minimized.has(k)) return;
        if (section.open) minimized.delete(k);
        else minimized.add(k);
        syncButton();
        saveLayout();
      }
      syncButton();
      minimize.onclick = (e) => {
        e.preventDefault();
        section.open = !section.open;
        syncState();
      };
      head.querySelector("[data-hide]").onclick = (e) => {
        e.preventDefault();
        togglePane(k);
      };
      section.ontoggle = syncState;
      const pane = $("#" + k);
      pane.hidden = false;
      section.append(pane);
      el.append(section);
    }
    return el;
  }
  const title = paneDefs[id][0];
  el.innerHTML = `<div class="dock-head"><div class="dock-tabs">${ids.map((k) => `<button data-pane="${k}" class="${k === id ? "front" : ""}" title="${paneDefs[k][0]} · ドラッグして分割・タブ化" aria-pressed="${k === id}">${icon(paneDefs[k][1])}<span>${paneDefs[k][0]}</span></button>`).join("")}</div>
  ${id === "left" ? '<button data-menu="追加" title="追加">' + icon("plus") + "</button>" : ""}
  <button data-minimize="${id}" aria-label="${title}を最小化" title="${title}を最小化">${icon("minus")}</button>
  <button data-max title="${maximized ? "元のサイズに戻す" : "最大化"}">${icon(maximized ? "restore" : "maximize")}</button><button data-hide title="${title}を閉じる">${icon("close")}</button></div><div class="pane-body"></div>`;
  const head = el.firstElementChild;
  head.querySelector("[data-hide]").onclick = () => togglePane(id);
  head.querySelector("[data-minimize]").onclick = () => {
    minimized.add(id);
    maximized = null;
    arrange();
  };
  const maximize = () => {
    maximized = maximized ? null : t;
    arrange();
  };
  head.querySelector("[data-max]").onclick = maximize;
  head.ondblclick = (e) => {
    if (!e.target.closest("button:not([data-pane])")) maximize();
  };
  head.onpointerdown = (e) => beginDock(e, id);
  for (const btn of head.querySelectorAll("[data-pane]")) {
    btn.onclick = () => showPane(btn.dataset.pane);
  }
  for (const k of ids) {
    const content = $("#" + k);
    content.hidden = k !== id;
    el.lastElementChild.append(content);
  }
  return el;
}
function arrange() {
  const offset = $(".inspector-stack")?.scrollTop || 0;
  const pool = $("#pool"),
    host = $("#layout");
  const scroll = [];
  for (const id of Object.keys(paneDefs)) {
    const pane = $("#" + id);
    scroll.push([pane, pane.scrollTop, pane.scrollLeft]);
    pool.append(pane);
  }
  function build(t) {
    if (t.ids) return makeGroup(t);
    const a = build(t.a),
      b = build(t.b);
    return a && b ? makeSplit(t, a, b) : a || b;
  }
  const root = build(maximized || layoutRoot);
  // Stacked panes keep their summary in place. A detached pane releases
  // its split and can be restored at the original position from this bar.
  const tray = $("#minimized-panes");
  const detached = [...minimized].filter(
    (id) => !closed.has(id) && !findGroup(id).stack,
  );
  tray.hidden = !detached.length;
  tray.innerHTML = detached
    .map(
      (id) =>
        `<button data-show-pane="${id}" title="${paneDefs[id][0]}を元に戻す">${icon(paneDefs[id][1])}${paneDefs[id][0]}${icon("restore")}</button>`,
    )
    .join("");
  if (root) host.replaceChildren(root);
  else
    host.innerHTML =
      '<div class="blank">「表示」からパネルを開けます<button data-act="resetLayout" class="text">レイアウトを初期化</button></div>';
  const stack = $(".inspector-stack");
  if (stack) stack.scrollTop = offset;
  for (const [pane, y, x] of scroll) {
    pane.scrollTop = y;
    pane.scrollLeft = x;
  }
  for (const btn of host.querySelectorAll(".front"))
    btn.scrollIntoView({ block: "nearest", inline: "nearest" });
  saveLayout();
}
function beginDock(e, id) {
  if (e.button !== 0 || e.target.closest("button:not([data-pane])")) return;
  const handle = e.target.closest("[data-pane]") || e.currentTarget;
  const key = handle.dataset.pane || id;
  const marker = $("#preview-drop");
  let destination, side;
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (ev) => {
    if (
      Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5 &&
      marker.hidden
    )
      return;
    const dock = document
      .elementFromPoint(ev.clientX, ev.clientY)
      ?.closest(".dock");
    marker.hidden = true;
    destination = null;
    if (!dock) return;
    const r = dock.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width,
      y = (ev.clientY - r.top) / r.height;
    const dist = Math.min(x, 1 - x, y, 1 - y);
    side =
      dist > 0.26
        ? "center"
        : dist === x
          ? "left"
          : dist === 1 - x
            ? "right"
            : dist === y
              ? "top"
              : "bottom";
    destination = findGroup(dock.dataset.group);
    if (
      destination === findGroup(key) &&
      (side === "center" ||
        destination.ids.filter((k) => !closed.has(k)).length < 2)
    ) {
      destination = null;
      return;
    }
    marker.hidden = false;
    marker.textContent =
      paneDefs[key][0] +
      " · " +
      {
        left: "左に分割",
        right: "右に分割",
        top: "上に分割",
        bottom: "下に分割",
        center: "タブに追加",
      }[side];
    Object.assign(marker.style, {
      left: r.left + (side === "right" ? r.width / 2 : 0) + "px",
      top: r.top + (side === "bottom" ? r.height / 2 : 0) + "px",
      width: r.width / (["left", "right"].includes(side) ? 2 : 1) + "px",
      height: r.height / (["top", "bottom"].includes(side) ? 2 : 1) + "px",
    });
  };
  handle.onpointerup = handle.onpointercancel = (ev) => {
    handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
    marker.hidden = true;
    if (destination && ev.type === "pointerup")
      relocatePane(key, destination, side);
  };
}
function renderInspectors(n) {
  const stack = $(".inspector-stack");
  if (stack && stack.dataset.selection !== n.id) {
    stack.dataset.selection = n.id;
    stack.scrollTop = 0;
  }
  const bodies = n.type ? panelBodies(n, false) : {};
  const owner = get(n.parent),
    kids = items(n.id);
  if (!n.type) {
    bodies.ownership =
      table("親", owner ? [[owner, kindOf(owner)]] : []) +
      table(
        "子",
        kids.map((k) => [k, kindOf(k)]),
      );
  }
  for (const id of ["general", "ownership", "relation", "usage", "metadata"]) {
    const host = $("#" + id);
    const y = host.dataset.selection === n.id ? host.scrollTop : 0;
    host.dataset.selection = n.id;
    const label = `<div class="selection" title="${esc(pathName(n))}">${glyph(n)}<b class="cut">${esc(n.name)}</b><span class="space"></span>${n.type ? button("show", "詳細", "text") : ""}</div>`;
    if (id === "general") {
      host.innerHTML = n.type
        ? nameEditor(n) +
          button("show", "詳細を表示", "text") +
          '<div class="content">' +
          bodies.general +
          "</div>"
        : entryFields(n);
    } else {
      host.innerHTML =
        label +
        '<div class="content">' +
        (bodies[id] || '<p class="sub">モデル要素を選択してください。</p>') +
        "</div>";
    }
    host.scrollTop = y;
  }
}
const contextBranches = {
  追加: [
    "add",
    "child",
    "attribute",
    "requirement",
    "verification",
    "nextAction",
    "-",
    "view",
    "package",
    "file",
    "directory",
  ],
  所有関係: ["child", "relocate", "-", "!ownership"],
  リレーション: [
    "wire",
    "incoming",
    "outgoing",
    "-",
    "satisfy",
    "verify",
    "trace",
    "-",
    "!relation",
  ],
  使用関係: ["addUse", "addDef", "-", "chooseUse", "chooseDef", "-", "!usage"],
};
function contextActions() {
  if (isConventions(selected)) return ["conventions", "table"];
  return [
    "show",
    "table",
    "edit",
    "code",
    "-",
    ">追加",
    ">所有関係",
    ">リレーション",
    ">使用関係",
    "-",
    "!metadata",
    "remove",
  ];
}
function menuItems(actions) {
  return actions
    .map((a) => {
      if (a === "-") return "<hr>";
      if (a === "assist")
        return `<button data-act="assist" role="menuitemcheckbox" aria-checked="${!!model.assist}">${icon("check")}補助モードを有効にする<span class="space"></span><span class="dot">${model.assist ? "●" : ""}</span></button>`;
      if (a.startsWith(">")) {
        const name = a.slice(1);
        return `<button data-submenu="${name}" aria-haspopup="menu">${icon({ 追加: "plus", 所有関係: "tree", リレーション: "link", 使用関係: "box" }[name])}${name}<span class="space"></span>${icon("next")}</button>`;
      }
      if (a.startsWith("!")) {
        const id = a.slice(1),
          [label, k] = paneDefs[id];
        return `<button data-show-pane="${id}">${icon(k)}${label}を開く</button>`;
      }
      if (a.startsWith("@")) {
        const id = a.slice(1),
          [label, k] = paneDefs[id],
          visible = !closed.has(id);
        return `<button data-toggle-pane="${id}" role="menuitemcheckbox" aria-checked="${visible}">${icon(k)}${label}<span class="space"></span><span class="dot">${visible ? "●" : ""}</span></button>`;
      }
      return button(a, commands[a][0]);
    })
    .join("");
}
function dismissMenus() {
  $("#menu").hidden = $("#submenu").hidden = true;
}
function popup(actions, x, y) {
  dismissMenus();
  const m = $("#menu");
  m.innerHTML = menuItems(actions);
  m.hidden = false;
  m.style.left =
    Math.max(0, Math.min(x, innerWidth - m.offsetWidth - 4)) + "px";
  m.style.top =
    Math.max(0, Math.min(y, innerHeight - m.offsetHeight - 4)) + "px";
}
function showSubmenu(btn) {
  const m = $("#submenu"),
    r = btn.getBoundingClientRect();
  m.innerHTML = menuItems(contextBranches[btn.dataset.submenu]);
  m.hidden = false;
  m.style.left =
    Math.max(
      0,
      r.right + m.offsetWidth > innerWidth
        ? r.left - m.offsetWidth + 2
        : r.right - 2,
    ) + "px";
  m.style.top =
    Math.max(0, Math.min(r.top - 5, innerHeight - m.offsetHeight - 4)) + "px";
}
function initWorkspace() {
  loadLayout();
  arrange();
  $("#menu").onmouseover = (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.submenu) showSubmenu(b);
    else if (b) $("#submenu").hidden = true;
  };
  initOutline();
}
