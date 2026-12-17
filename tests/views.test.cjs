const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

function setup(t, extra = {}) {
  const w = new JSDOM(fs.readFileSync("index.html", "utf8"), {
    url: "https://test.invalid",
    runScripts: "outside-only",
  }).window;
  t.after(() => w.close());
  w.ResizeObserver = class {
    observe() {}
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 500, height: 300 });
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.structuredClone = structuredClone;
  w.TextDecoder = TextDecoder;
  w.eval(
    [...w.document.scripts].map((s) => fs.readFileSync(s.getAttribute("src"), "utf8")).join("\n") +
      "\nwindow.viewTest = { projectFromTree, install, refresh, get: () => model, openTab, viewRoots, sysml };",
  );
  const api = w.viewTest;
  const proj = api.projectFromTree("試験", {
    dirs: new Set(["設計"]),
    files: new Map([
      ["要求.sysml", "package Requirements { part Alpha; part Beta; }"],
      ["設計/詳細.sysml", "package Design { part Gamma; }"],
      ...Object.entries(extra),
    ]),
  });
  api.install(proj);
  api.refresh();
  const $ = (s) => w.document.querySelector(s);
  const all = (s) => [...w.document.querySelectorAll(s)];
  function find(s) {
    const elm = $(s);
    assert(elm, s);
    return elm;
  }
  const click = (s) => find(s).click();
  function set(s, value, event = "change") {
    const elm = find(s);
    elm.value = value;
    elm.dispatchEvent(new w.Event(event, { bubbles: true }));
  }
  function choose(s, text) {
    const option = [...find(s).options].find((item) => item.textContent === text);
    assert(option, text);
    set(s, option.value);
  }
  const get = api.get;
  const entry = (name) => get().entries.find((n) => n.name === name);
  const node = (name) => get().nodes.find((n) => n.name === name);
  const ids = (nodes) => Array.from(nodes, (n) => n.id);
  const targets = () => all("[data-view-remove]").map((el) => el.dataset.viewRemove);
  const rootIds = (view) => ids(api.viewRoots(view));
  const chooseCustom = () => set("dialog [name=range]", "custom");
  const add = (id) => click(`[data-view-add="${id}"]`);
  const remove = (id) => click(`[data-view-remove="${id}"]`);
  return {
    $,
    all,
    click,
    set,
    choose,
    get,
    entry,
    node,
    ids,
    targets,
    rootIds,
    chooseCustom,
    add,
    remove,
    openTab: api.openTab,
    sysml: api.sysml,
  };
}

test("create a view from the menu by choosing individual target kinds and a metadata snapshot", (t) => {
  const { $, click, set, choose, get, entry, node, targets, rootIds, add, remove, sysml } = setup(t, {
    "Empty.sysml": "package Empty {}",
  });
  const key = 'Status "<b>"';
  const value = '<img src=x onerror="alert(1)">';
  const alpha = node("Alpha"),
    beta = node("Beta"),
    gamma = node("Gamma");
  alpha.metadata = gamma.metadata = [{ key, value }];
  beta.metadata = [{ key, value: "" }];
  const before = JSON.stringify(get());
  click('[data-menu="追加"]');
  click('#menu [data-act="view"]');
  assert($("dialog").open);
  assert.equal($("[data-view-picker]").hidden, false);
  assert.match($('[data-view-count="selected"]').textContent, /0 件.*追加/);
  set("dialog [name=name]", "Selected");
  click("dialog .primary");
  assert($("dialog").open);
  assert.match($("#error").textContent, /「所有範囲の全要素」/);
  assert.equal(JSON.stringify(get()), before);

  set("[data-view-kind]", "directory");
  const root = entry("試験").id;
  add(root);
  assert.match($("[data-view-warning]").textContent, /プロジェクト全体/);
  remove(root);
  set("[data-view-kind]", "package");
  const empty = entry("Empty").id;
  add(empty);
  assert.match($("[data-view-warning]").textContent, /空の範囲.*expose/);
  remove(empty);

  for (const [kind, name] of [
    ["directory", "設計"],
    ["package", "Requirements"],
    ["file", "詳細.sysml"],
  ]) {
    set("[data-view-kind]", kind);
    const id = entry(name).id;
    add(id);
    assert(targets().includes(id));
    remove(id);
  }
  set("[data-view-kind]", "element");
  set("[data-view-search]", "ALPHA", "input");
  add(alpha.id);
  add(alpha.id);
  assert.deepEqual(targets(), [alpha.id]);
  assert.equal($(`[data-view-add="${alpha.id}"]`).getAttribute("aria-disabled"), "true");

  set("[data-view-search]", "", "input");
  set("[data-view-kind]", "metadata");
  choose("[data-view-key]", key);
  choose("[data-view-value]", "（空欄）");
  assert.match($('[data-view-count="results"]').textContent, /候補 1 件/);
  choose("[data-view-value]", value);
  assert.match($('[data-view-count="results"]').textContent, /候補 2 件/);
  assert.match($("[data-view-add-matches]").textContent, /未追加 1 件/);
  assert.equal($("dialog img"), null);
  click("[data-view-add-matches]");
  assert.deepEqual(targets(), [alpha.id, gamma.id]);
  assert.equal($("[data-view-add-matches]").disabled, true);
  assert.equal(JSON.stringify(get()), before);

  click("dialog .primary");
  assert.equal($("dialog").open, false);
  const created = entry("Selected");
  assert.deepEqual(Array.from(created.targets), [alpha.id, gamma.id]);
  assert.match(sysml(), /view 'Selected'/);
  assert.match(sysml(), /expose 'Design'::'Gamma'/);
  assert.deepEqual(new Set(rootIds(created)), new Set([alpha.id, gamma.id]));
  beta.metadata = [{ key, value }];
  gamma.metadata = [];
  assert.deepEqual(new Set(rootIds(created)), new Set([alpha.id, gamma.id]));
});

test("automatic scope settings are only in the graph toolbar; cancel, apply, undo, redo and copy", (t) => {
  const { $, click, set, get, entry, node, targets, rootIds, chooseCustom, add, openTab } = setup(t);
  const file = entry("要求.sysml");
  const gamma = node("Gamma").id;
  openTab(file.id);
  assert.equal($("#general .view-options"), null);
  assert($('#tools [data-act="add"] + [data-view-settings]'));
  const original = JSON.stringify(get());
  click("#tools [data-view-settings]");
  assert.equal($("dialog h2").textContent, "自動生成ビュー設定");
  assert.equal($("[data-view-owner-hint]").hidden, false);
  chooseCustom();
  add(gamma);
  click("#cancel");
  assert.equal(JSON.stringify(get()), original);
  assert.equal($('#tools [data-act="undo"]').disabled, true);

  click("#tools [data-view-settings]");
  click("dialog .primary");
  assert.equal(JSON.stringify(get()), original);
  assert.equal($('#tools [data-act="undo"]').disabled, true);

  click("#tools [data-view-settings]");
  click("[data-view-copy]");
  assert.match($("dialog h2").textContent, /ビューを追加/);
  assert.deepEqual(targets(), [file.id]);
  click("#cancel");
  assert.equal(JSON.stringify(get()), original);

  click("#tools [data-view-settings]");
  chooseCustom();
  add(gamma);
  click("dialog [name=layers]");
  click("[data-view-copy]");
  assert.deepEqual(targets(), [gamma]);
  set("dialog [name=name]", "Private view");
  click("dialog .primary");
  assert.equal(entry("Private view").layers, false);
  assert.deepEqual(rootIds(entry("Private view")), [gamma]);
  assert.equal(entry(file.name).targets, undefined);

  openTab(file.id);
  click("#tools [data-view-settings]");
  chooseCustom();
  add(gamma);
  click("dialog [name=ownershipLines]");
  click("dialog .primary");
  assert.deepEqual(rootIds(entry(file.name)), [gamma]);
  assert.equal(entry(file.name).ownershipLines, true);
  assert($(`#stage [data-node="${gamma}"]`));
  click('#tools [data-act="undo"]');
  assert.equal(entry(file.name).targets, undefined);
  assert.equal(entry(file.name).ownershipLines, undefined);
  click('#tools [data-act="redo"]');
  assert.deepEqual(rootIds(entry(file.name)), [gamma]);
  assert.equal(entry(file.name).ownershipLines, true);

  openTab(entry("Private view").id);
  click("#tools [data-view-settings]");
  assert.equal($("dialog h2").textContent, "ビュー設定");
  assert.equal($("[data-view-copy]"), null);
  click("#cancel");
});

test("target lists page large models, preserve picks across filters, and allow clearing the draft", (t) => {
  const { $, all, click, set, entry, get, targets, chooseCustom, add, remove, openTab } = setup(t, {
    "Many.sysml":
      "package Many {" + Array.from({ length: 97 }, (_, i) => "part Unit" + i + ";").join("") + "}",
  });
  const list = get().nodes.filter((n) => n.name.startsWith("Unit"));
  for (const n of list) n.metadata = [{ key: "Status", value: "Draft" }];
  openTab(entry("Many").id);
  click("#tools [data-view-settings]");
  chooseCustom();
  set("[data-view-kind]", "metadata");
  assert.equal(all("[data-view-add]").length, 40);
  assert.match($('[data-view-count="results"]').textContent, /97 件/);
  click('[data-view-pages="results"] [data-view-page="1"]');
  assert.match($('[data-view-count="results"]').textContent, /41〜80/);
  add(list[40].id);
  set("[data-view-search]", "unit96", "input");
  assert.equal(all("[data-view-add]").length, 1);
  add(list[96].id);
  assert.deepEqual(targets(), [list[40].id, list[96].id]);
  remove(list[40].id);
  remove(list[96].id);
  assert.equal(targets().length, 0);
  set("[data-view-search]", "", "input");
  set("[data-view-key]", "0");
  click("[data-view-add-matches]");
  assert.match($('[data-view-count="selected"]').textContent, /97 件/);
  assert.equal(targets().length, 40);
  click('[data-view-pages="selected"] [data-view-page="1"]');
  assert.match($('[data-view-count="selected"]').textContent, /41〜80/);
  click("[data-view-clear]");
  assert.match($('[data-view-count="selected"]').textContent, /0 件/);
  click("dialog .primary");
  assert($("dialog").open);
  assert.match($("#error").textContent, /表示対象を1件以上追加/);
  set("dialog [name=range]", "owner");
  click("dialog .primary");
  assert.equal($("dialog").open, false);
  assert.equal(entry("Many").targets, undefined);
  assert($("#stage .node"));
});
