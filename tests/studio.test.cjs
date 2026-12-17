const { test } = require("node:test");
function setup(t, guided = false) {
  const { JSDOM } = require("jsdom"),
    fs = require("fs"),
    assert = require("assert/strict");
  const w = new JSDOM(fs.readFileSync("index.html", "utf8"), {
    url: "https://test.invalid",
    runScripts: "outside-only",
  }).window;
  w.SVGElement.prototype.getBBox = () => ({
    x: 0,
    y: 0,
    width: 500,
    height: 300,
  });
  w.ResizeObserver = class {
    observe() {}
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
  };
  w.alert = (msg) => {
    throw Error(msg);
  };
  w.structuredClone = structuredClone;
  w.TextDecoder = TextDecoder;
  w.confirm = () => true;
  w.eval(
    Array.from(w.document.scripts, (p) =>
      fs.readFileSync(p.getAttribute("src"), "utf8"),
    ).join("\n") +
      "\nwindow.api={projectFromTree,diskTree,createProjectFolder,flushFolder,openProjectFolder,readTree,writeTree,newSession,folder:()=>folderSession,legacy:()=>{install(presetProject('新規プロジェクト',projectPresets.minimal));refresh()},get:()=>model,sysml,run,validate,install,refresh,openTab,select,roots,parseFile,lex,relocatePane,findGroup,showPane,togglePane,loadLayout,arrange}",
  );
  if (!guided) w.api.legacy();
  const {
    get,
    sysml,
    run,
    validate,
    install,
    refresh,
    openTab,
    select,
    roots,
    parseFile,
    lex,
    relocatePane,
    findGroup,
    showPane,
    togglePane,
    loadLayout,
    arrange,
  } = w.api;
  const $ = (s) => w.document.querySelector(s),
    click = (s) => {
      assert.ok($(s), s);
      $(s).click();
    },
    change = (s, v) => {
      $(s).value = v;
      $(s).dispatchEvent(new w.Event("change", { bubbles: true }));
    };
  function add(action, title) {
    run(action);
    $("dialog [name=name]").value = title;
    click("dialog .primary");
    assert(!$("dialog").open, $("#error")?.textContent);
  }
  const right = (s) =>
    $(s).dispatchEvent(new w.MouseEvent("contextmenu", { bubbles: true }));
  const count = (s) => w.document.querySelectorAll(s).length;

  t.after(() => w.close());
  return {
    w,
    get,
    sysml,
    run,
    validate,
    install,
    refresh,
    openTab,
    select,
    parseFile,
    lex,
    relocatePane,
    findGroup,
    showPane,
    togglePane,
    loadLayout,
    arrange,
    $,
    click,
    change,
    add,
    right,
    count,
  };
}
const assert = require("node:assert/strict");
test("large model reuses cards, windows the explorer and applies the latest code", (t) => {
  const { w, install, refresh, get, select, $, count, click, run, sysml } =
    setup(t, true);
  const source =
    "package Test {\n" +
    Array.from(
      { length: 160 },
      (_, i) =>
        "part parent" +
        i +
        " { attribute a; attribute b; }" +
        (i
          ? " dependency from parent" + (i - 1) + "::a to parent" + i + "::b;"
          : ""),
    ).join("\n") +
    "\n}";
  const model = w.api.projectFromTree("Large", {
    dirs: new Set(),
    files: new Map([["Test.sysml", source]]),
  });
  install(model);
  refresh();
  assert($("#work #outline table"));
  assert.equal(count("#stage"), 0);
  run("graph");
  assert.equal(count("#stage .node"), 160);
  assert.equal(count("#stage .edge"), 159);
  assert(count("#tree .row") < 150);
  const card = $("#stage .node"),
    wires = $(".wires");
  const last = model.nodes.at(-3);
  select(last.id);
  assert.equal($("#stage .node"), card);
  assert.equal($(".wires"), wires);
  assert.equal($(".node.selected [data-node]").dataset.node, last.id);
  $("#left").scrollTop = 460 * 30;
  $("#left").onscroll();
  assert.equal($("#tree .active").dataset.node, last.id);
  const beforeDrag = wires.innerHTML;
  $("#work").onpointerdown({
    target: $(".node.selected .mainNode"),
    button: 0,
    clientX: 100,
    clientY: 100,
  });
  w.document.onpointermove({ clientX: 155, clientY: 100 });
  assert.match($(".node.selected").style.transform, /translate/);
  assert.equal($(".wires"), wires);
  w.document.onpointerup();
  assert.equal($(".node.selected").style.transform, "");
  assert.notEqual($(".wires").innerHTML, beforeDrag);
  last.name = "Renamed";
  refresh();
  assert.equal($("#stage .node"), card);
  assert.match($(".node.selected").textContent, /Renamed/);
  assert.match(sysml(), /Renamed/);
  run("code");
  const input = $(".source textarea");
  for (const name of ["First", "Latest"]) {
    input.value = source.replaceAll("parent159", name);
    input.dispatchEvent(new w.Event("input"));
  }
  click(".source-bar .primary");
  assert.equal(get().nodes.at(-3).name, "Latest");
  assert.equal(get().edges.length, 159);
  assert.equal(get().nodes.at(-3).id, last.id);
  run("graph");
  assert.equal(count("#stage .node"), 160);
  assert.match($("#stage").textContent, /Latest/);
});

// Stand-in for the picker and its directory handles. Files are written through
// Node's filesystem in an isolated, per-test temporary project.
function scratchDirectory(t) {
  const fs = require("node:fs/promises"),
    path = require("node:path");
  const tmp = path.resolve(require("node:os").tmpdir());
  function dir(location) {
    async function lookup(name, create, directory) {
      assert.equal(path.basename(name), name);
      const target = path.join(location, name);
      if (create) {
        if (directory) await fs.mkdir(target);
        else await fs.writeFile(target, "", { flag: "wx" });
      }
      try {
        const stat = await fs.stat(target);
        assert.equal(stat.isDirectory(), directory);
      } catch (e) {
        if (e.code === "ENOENT") e.name = "NotFoundError";
        throw e;
      }
      if (directory) return dir(target);
      return {
        name,
        kind: "file",
        getFile: async () => ({ arrayBuffer: () => fs.readFile(target) }),
        createWritable: async () => {
          let data;
          return {
            write: async (text) => (data = text),
            close: async () => fs.writeFile(target, data),
          };
        },
      };
    }
    return {
      name: path.basename(location),
      kind: "directory",
      getDirectoryHandle: (name, options) =>
        lookup(name, options?.create, true),
      getFileHandle: (name, options) => lookup(name, options?.create, false),
      async *values() {
        for (const item of await fs.readdir(location, { withFileTypes: true }))
          yield lookup(item.name, false, item.isDirectory());
      },
      async removeEntry(name) {
        const target = path.join(location, name);
        assert.equal(path.dirname(target), location);
        if ((await fs.stat(target)).isDirectory()) await fs.rmdir(target);
        else await fs.unlink(target);
      },
    };
  }
  return fs.mkdtemp(path.join(tmp, "studio-test-")).then((location) => {
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(location)), tmp);
      assert.match(path.basename(location), /^studio-test-[\w-]+$/);
      await fs.rm(location, { recursive: true, force: true });
    });
    return dir(location);
  });
}
test("folder autosave writes real files, renames, restores and detects conflicts", async (t) => {
  const { w, run, get, $, click, select, change, add } = setup(t, true);
  const { flushFolder, readTree, folder, openProjectFolder } = w.api;
  const parent = await scratchDirectory(t);
  w.showDirectoryPicker = async () => parent;
  run("fresh");
  assert($("dialog [name=disk]").checked);
  click("dialog [name=conventions]");
  $("dialog [name=name]").value = "試験";
  click("dialog .primary");
  for (let i = 0; i < 100 && $("dialog").open; i++)
    await new Promise((r) => setTimeout(r, 15));
  assert(!$("dialog").open, $("#error").textContent);
  const root = await parent.getDirectoryHandle("試験");
  const files = async () => (await readTree(root)).files;
  let saved = await files();
  assert.equal(saved.size, 2);
  assert.match(saved.get("Project.sysml"), /package '04_Design_設計'/);
  assert.match(saved.get("試験_Conventions.md"), /USDM/);
  select(get().entries.find((e) => e.name === "04_Design_設計").id);
  add("add", "入力欄");
  assert(await flushFolder());
  assert.match((await files()).get("Project.sysml"), /入力欄/);
  run("conventions");
  click('[data-doc-tool="edit"]');
  const input = $("#work textarea");
  for (const text of ["# 1", "# 2", "# 3"]) {
    input.value = text;
    input.dispatchEvent(new w.Event("input"));
  }
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await files()).get("試験_Conventions.md"), "# 3");
  select(get().entries.find((e) => e.kind === "file").id);
  change("#general input[name=name]", "Main.sysml");
  assert(await flushFolder());
  saved = await files();
  assert(!saved.has("Project.sysml"));
  assert.match(saved.get("Main.sysml"), /入力欄/);
  const file = await root.getFileHandle("Main.sysml");
  const writer = await file.createWritable();
  const external = saved.get("Main.sysml").replace("入力欄", "外部の変更");
  await writer.write(external);
  await writer.close();
  run("code");
  const code = $("#work textarea");
  code.value = saved.get("Main.sysml").replace("入力欄", "編集");
  code.dispatchEvent(new w.Event("input"));
  assert.equal(await flushFolder(), false);
  assert.match(folder().error.message, /外部/);
  assert.equal((await files()).get("Main.sysml"), external);
  await openProjectFolder(true);
  assert.equal(get().nodes[0].name, "外部の変更");
  assert.equal(
    get().entries.find((e) => e.kind === "conventions").content,
    "# 3",
  );
  await assert.rejects(w.api.createProjectFolder(get()), /空ではありません/);
});
test("folder creates nested and empty directories, resolves mutual imports and preserves untouched sources", async (t) => {
  const { w, get, run, click, $, refresh } = setup(t, true);
  const {
    createProjectFolder,
    readTree,
    projectFromTree,
    diskTree,
    flushFolder,
  } = w.api;
  const parent = await scratchDirectory(t);
  run("fresh");
  click("dialog [name=preset][value=large]");
  $("dialog [name=name]").value = "Large";
  click("dialog .primary");
  w.showDirectoryPicker = async () => parent;
  await createProjectFolder(get());
  const root = await parent.getDirectoryHandle("Large");
  let tree = await readTree(root);
  assert(tree.dirs.has("04_Subsystems/SubsystemA/Components/ComponentA1"));
  assert(tree.files.has("04_Subsystems/SubsystemB/B_Architecture.sysml"));
  assert.equal(tree.files.size, 12);
  get().entries.push({
    id: "extra",
    kind: "file",
    parent: get().entries[0].id,
    name: "Added.sysml",
  });
  refresh();
  assert(await flushFolder());
  assert((await readTree(root)).files.has("Added.sysml"));
  const files = new Map([
    [
      "A.sysml",
      "// Preserve\npackage A { part a; dependency from a to B::b; }",
    ],
    ["lib/B.sysml", "package B { part b; dependency from b to A::a; }"],
  ]);
  const m = projectFromTree("AI", { dirs: new Set(["lib"]), files });
  assert.equal(m.edges.length, 2);
  assert.equal(diskTree(m).files.get("A.sysml"), files.get("A.sysml"));
  assert.throws(
    () =>
      projectFromTree("AI", {
        dirs: new Set(),
        files: new Map([["A.sysml", files.get("A.sysml")]]),
      }),
    /参照先/,
  );
});
test("opening a real project upgrades old JSON conventions without rewriting SysML or losing the original", async (t) => {
  const { w, run, get, $ } = setup(t, true);
  const { openProjectFolder, flushFolder, readTree } = w.api;
  const parent = await scratchDirectory(t);
  const root = await parent.getDirectoryHandle("旧版", { create: true });
  const code =
    "// User source\r\npackage '02_Requirements_画面' { requirement <'R01'> '表示'; }\r\n";
  const old = [
    "# 旧版 記述規約",
    "## AIへの作成指示",
    "対象は SysML Studio の補助モード。納品は JSON 本体のみ。",
    "未確定の点は説明に「要確認」と明記する。",
    "追記　用語は用語集に合わせる。",
    "## Studio の保存形式と表示条件",
    "- name はプロジェクト名、assist は true。",
    "下書きを開いて「モデルに反映」する。",
    "## プロジェクトの雛形",
    '```json\n{"nodes":[],"edges":[]}\n```',
    "## チーム独自の規則",
    "単位を明記する。",
  ]
    .join("\n\n")
    .replaceAll("\n", "\r\n");
  for (const [name, text] of [
    ["画面.sysml", code],
    ["旧版_Conventions.md", old],
  ]) {
    const handle = await root.getFileHandle(name, { create: true });
    const writer = await handle.createWritable();
    await writer.write(text);
    await writer.close();
  }
  w.showDirectoryPicker = async () => root;
  await openProjectFolder();
  run("conventions");
  assert(await flushFolder());
  const files = (await readTree(root)).files;
  const rules = files.get("旧版_Conventions.md");
  assert.equal(files.size, 2);
  assert.equal(files.get("画面.sysml"), code);
  assert.equal(
    get().entries.find((e) => e.kind === "conventions").previousContent,
    old,
  );
  assert($('[data-doc-tool="previous"]'));
  assert.doesNotMatch(rules, /json|nodes|edges|保存形式と表示条件/i);
  assert.match(rules, /画面\.sysml\n\n```sysml/);
  assert.match(rules, /追記　用語は用語集に合わせる。/);
  assert.match(rules, /## チーム独自の規則\n\n単位を明記する。/);
  assert.match(rules, /本文・理由と仕様の本文は未入力でも作成できる/);
  assert.match(rules, /フォルダーから再読み込み/);
  assert.match(rules, /下書きでもファイルに保存/);
  await openProjectFolder(true);
  assert.equal(
    get().entries.find((e) => e.kind === "conventions").content,
    rules,
  );
});
test("migration respects headings-only and handwritten documents and refreshes the older folder guide once", (t) => {
  const { get, run, install, refresh } = setup(t, true);
  run("conventions");
  const project = get(),
    file = project.entries.find((e) => e.kind === "conventions");
  const latest = file.content;
  file.content = "# 独自の記述規約\n\n## 交換形式\n\nJSON を利用する。";
  const custom = file.content;
  install(project);
  refresh();
  assert.equal(file.content, custom);
  const old =
    "# 旧版 記述規約\n\n## AIへの作成指示\n\n## Studio の保存形式と表示条件\n\n## 引き渡し前の確認\n";
  file.content = old;
  install(project);
  refresh();
  assert(!file.content.includes("保存形式と表示条件"));
  assert(
    file.content.split("\n").every((line) => !line || line.startsWith("#")),
  );
  file.content =
    "# Project 記述規約\n\n## AIへの作成指示\n\n「Project」フォルダー内の実ファイルを UTF-8 で直接作成・編集する。\n\n## USDM の要求・仕様と所有階層\n\n- 本文と理由を必ず記す。\n\n## Studio で編集できる記法\n\nキーの重複は禁止。\n";
  const prior = file.content;
  install(project);
  refresh();
  assert.equal(file.content, latest);
  file.content += "\n追加のメモ";
  install(project);
  refresh();
  assert.equal(file.previousContent, prior);
  assert.equal(file.content, latest + "\n追加のメモ");
});
test("conventions are optional and unassisted projects get only headings", (t) => {
  const { get, run, w, $, click, validate } = setup(t, true);
  const doc = () => get().entries.find((e) => e.kind === "conventions");
  run("fresh");
  $("dialog [name=name]").value = "NoDoc";
  click("dialog .primary");
  assert.equal(doc(), undefined);
  run("fresh");
  click("dialog [name=assist]");
  click("dialog [name=conventions]");
  const name = $("dialog [name=name]");
  name.value = "空の規約";
  name.dispatchEvent(new w.Event("input"));
  assert.match(
    $("#convention-hint").textContent,
    /空の規約_Conventions.md.*見出し/,
  );
  click("dialog .primary");
  assert.equal(doc().name, "空の規約_Conventions.md");
  assert.equal(doc().parent, get().entries[0].id);
  assert.match(doc().content, /## USDM/);
  assert(
    doc()
      .content.split("\n")
      .every((line) => !line || line.startsWith("#")),
  );
  click('#tree [data-node="' + doc().id + '"]');
  assert.equal($("#work h1").textContent, "空の規約 記述規約");
  click('[data-doc-tool="edit"]');
  const input = $("#work textarea");
  input.value = "## 自分の規則\n<img src=x onerror=alert(1)>";
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
  click('[data-doc-tool="edit"]');
  assert.equal($("#work img"), null);
  assert.equal($("#work p").textContent, "<img src=x onerror=alert(1)>");
  run("assist");
  const reloaded = validate(JSON.parse(JSON.stringify(get())));
  assert.equal(
    reloaded.entries.find((e) => e.kind === "conventions").content,
    input.value,
  );
  w.confirm = () => false;
  click('[data-doc-tool="regenerate"]');
  assert.equal(doc().content, input.value);
  w.confirm = () => true;
  click('[data-doc-tool="regenerate"]');
  assert.match(doc().content, /satisfy/);
  run("undo");
  assert.equal(doc().content, input.value);
  let saved;
  w.URL.createObjectURL = () => "blob:test";
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    saved = this.download;
  };
  click('[data-doc-tool="save"]');
  assert.equal(saved, doc().name);
});
test("conventions for every preset include loadable SysML and a traceable example", (t) => {
  const {
    w,
    get,
    run,
    click,
    $,
    validate,
    install,
    refresh,
    openTab,
    parseFile,
    lex,
    sysml,
    count,
  } = setup(t, true);
  let demo;
  for (const preset of [
    "simple",
    "minimal",
    "small",
    "medium",
    "large",
    "game",
    "alternatives",
  ]) {
    run("fresh");
    click("dialog [name=preset][value=" + preset + "]");
    click("dialog [name=conventions]");
    $("dialog [name=name]").value = "開発_" + preset;
    click("dialog .primary");
    const project = validate(get());
    const doc = project.entries.find((e) => e.kind === "conventions");
    assert.equal(project.nodes.length, 0);
    assert.equal(doc.name, project.name + "_Conventions.md");
    const roles = doc.content.split("## 命名")[0];
    for (const item of project.entries.filter((e) =>
      ["file", "package", "view"].includes(e.kind),
    ))
      assert(roles.includes(item.name), item.name);
    for (const type of [
      "satisfy",
      "verify",
      "allocate",
      "connect",
      "succession",
      "dependency",
      "USDM_仕様グループ",
      "USDM_理由",
      "USDM_説明",
    ])
      assert(doc.content.includes(type), type);
    assert(!doc.content.includes("JSON"));
    const blocks = Array.from(
      doc.content.matchAll(
        /([^\n]+\.sysml)\n\n\x60{3}sysml\n([\s\S]*?)\n\x60{3}/g,
      ),
      (m) => [m[1], m[2]],
    );
    const example = blocks.pop();
    assert.equal(
      blocks.length,
      project.entries.filter((e) => e.kind === "file").length,
    );
    const dirs = w.api.diskTree(project).dirs;
    const starter = w.api.projectFromTree(project.name, {
      dirs,
      files: new Map(blocks),
    });
    assert.equal(
      starter.entries.filter((e) => e.kind === "package").length,
      project.entries.filter((e) => e.kind === "package").length,
    );
    demo = w.api.projectFromTree("Demo", {
      files: new Map([example]),
      dirs: new Set(),
    });
  }
  install(demo);
  refresh();
  openTab(demo.entries.find((e) => e.kind === "view").id);
  assert.equal(count(".ownership-wire"), 1);
  assert.equal(count("#stage .edge"), 4);
  run("trace");
  assert.equal(count(".trace-scroll .gap"), 0);
  const next = parseFile(
    get().entries.find((e) => e.kind === "file"),
    lex(sysml()).tokens,
  );
  assert.equal(next.edges.length, 4);
  run("conventions");
  assert.equal(count("#work .convention-table"), 3);
  assert.equal(get().entries.filter((e) => e.kind === "conventions").length, 1);
  assert(!sysml().includes("Conventions.md"));
});
test("conventions follow project renames and regenerate from current structure without embedding notes", (t) => {
  const { get, run, change, click, select, validate } = setup(t, true);
  run("conventions");
  const project = get(),
    file = project.entries.find((e) => e.kind === "conventions");
  const original = file.content;
  select(project.entries[0].id);
  change("#general input[name=name]", "更新後");
  assert.equal(file.name, "更新後_Conventions.md");
  assert.equal(file.content, original);
  project.entries.find((e) => e.kind === "file").draft = "編集途中の内容";
  project.entries.push({
    id: "more",
    kind: "package",
    parent: project.entries.find((e) => e.kind === "file").id,
    name: "04_Design_追加分",
    doc: "内部の備考",
  });
  run("conventions");
  click('[data-doc-tool="regenerate"]');
  assert.match(file.content, /^# 更新後 記述規約/);
  assert.match(file.content, /Project\.sysml → 04_Design_追加分/);
  assert.doesNotMatch(file.content, /編集途中の内容|内部の備考/);
  validate(project);
  const invalid = structuredClone(project);
  invalid.entries.find((e) => e.kind === "conventions").content = [];
  assert.throws(() => validate(invalid), /記述規約/);
});
test("guided preset, package naming, opt-out and project switch", (t) => {
  const { run, click, $, get, change, validate, add, select, count } = setup(
    t,
    true,
  );
  run("fresh");
  assert($("[name=assist]").checked);
  assert($("[value=simple]").checked);
  $("dialog [name=name]").value = "Guided";
  click("dialog .primary");
  assert(get().assist);
  assert.equal(count(".inspector-stack > details"), 5);
  assert.equal(get().entries.filter((n) => n.kind === "package").length, 6);
  const file = get().entries.find((n) => n.kind === "file");
  select(file.id);
  run("package");
  change("[name=phase]", "Requirements");
  $("dialog [name=name]").value = "検索";
  $("dialog [name=number]").value = "a";
  click("dialog .primary");
  assert($("dialog").open);
  $("dialog [name=number]").value = "07";
  click("dialog .primary");
  assert.equal(get().entries.at(-1).name, "07_Requirements_検索");
  run("package");
  change("[name=phase]", "");
  assert(!$("[data-free]").hidden);
  $("dialog [name=name]").value = "Example";
  click("dialog .primary");
  assert.equal(get().entries.at(-1).name, "Example");
  add("add", "actor1");
  validate(get());
  click('[data-menu="プロジェクト"]');
  assert.equal($("[data-act=assist]").getAttribute("aria-checked"), "true");
  click("[data-act=assist]");
  assert.equal(get().assist, false);
  run("assist");
  assert.equal(get().assist, true);
  validate(get());
});
test("guided edits reject incompatible package changes and explicitly select the project", (t) => {
  const {
    run,
    select,
    get,
    $,
    click,
    change,
    add,
    validate,
    sysml,
    lex,
    parseFile,
  } = setup(t, true);
  const phase = (key) =>
    get().entries.find((n) => n.name.includes("_" + key + "_"));
  select(phase("Design").id);
  add("add", "Controller");
  assert.equal(get().nodes[0].type, "part");
  select(phase("Design").id);
  run("editPhase");
  change("dialog [name=phase]", "Requirements");
  click("dialog .primary");
  assert.match($("#error").textContent, /Controller/);
  click("#cancel");
  select(phase("Views").id);
  assert($("#tools [data-act=view]"));
  run("view");
  $("dialog [name=name]").value = "Overview";
  assert.equal($("dialog [data-view-picker]").hidden, false);
  change("dialog [data-view-kind]", "directory");
  click('dialog [data-view-add="' + get().entries[0].id + '"]');
  click("dialog .primary");
  assert.equal(get().entries.at(-1).targets[0], get().entries[0].id);
  validate(get());
  const f = get().entries.find((n) => n.kind === "file");
  parseFile(f, lex(sysml(f)).tokens);
});
test("guided projects infer phases for empty files and adapt the add form to a different owner", (t) => {
  const { run, click, get, $, select, change, validate } = setup(t, true);
  run("fresh");
  click("[value=medium]");
  $("dialog [name=name]").value = "Project";
  click("dialog .primary");
  const file = (name) => get().entries.find((n) => n.name === name + ".sysml");
  select(file("Stakeholders").id);
  run("add");
  assert.equal($("dialog [name=type]").value, "actor");
  change("dialog [name=parent]", file("FunctionalRequirements").id);
  assert.equal($("dialog [name=type]").value, "requirement");
  $("dialog [name=name]").value = "Read";
  $("dialog [name=doc]").value = "Read messages";
  $("dialog [name=reason]").value = "Respond to inquiries";
  click("dialog .primary");
  assert.equal(
    get().entries.at(-1).name,
    "02_Requirements_FunctionalRequirements",
  );
  validate(get());
});
test("missing requirement text and reason are live warnings, not creation or reload errors", (t) => {
  const {
    w,
    select,
    get,
    run,
    $,
    click,
    change,
    sysml,
    lex,
    parseFile,
    validate,
  } = setup(t, true);
  select(get().entries.find((p) => p.name.includes("_Requirements_")).id);
  run("add");
  const warning = () => $("dialog [data-writing-warning]");
  function input(name, value) {
    const field = $("dialog [name=" + name + "]");
    field.value = value;
    field.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  assert(!warning().hidden);
  assert.match(warning().textContent, /本文と理由/);
  input("doc", "検索できる");
  assert.match(warning().textContent, /理由が未入力/);
  input("reason", "調査のため");
  assert(warning().hidden);
  input("doc", "  ");
  assert.match(warning().textContent, /本文が未入力/);
  input("reason", "");
  click("dialog [data-normal]");
  assert.match(warning().textContent, /本文と理由/);
  input("name", "検索");
  const id = $("dialog [name=shortName]").value;
  input("shortName", "");
  click("dialog .primary");
  assert.match($("#error").textContent, /ID/);
  input("shortName", id);
  click("dialog .primary");
  assert(!$("dialog").open);
  assert.equal(get().nodes[0].doc, "");
  assert.equal(get().nodes[0].reason, "");
  run("child");
  assert.match(warning().textContent, /本文と理由/);
  change("dialog [name=level]", "仕様");
  assert.match(warning().textContent, /本文が未入力/);
  input("doc", "結果を表示する");
  assert(warning().hidden);
  input("doc", "");
  input("name", "結果表示");
  click("dialog .primary");
  assert(!$("dialog").open);
  const f = get().entries.find((e) => e.kind === "file");
  const reloaded = validate(parseFile(f, lex(sysml(f)).tokens));
  assert.equal(reloaded.nodes.length, 2);
  assert.equal(reloaded.nodes[1].specGroup, "基本動作");
  select(get().nodes[0].id);
  change("#general [name=reason]", "後から補足");
  assert.equal(get().nodes[0].reason, "後から補足");
  select(get().nodes[1].id);
  run("remove");
  assert.equal(get().nodes.length, 1);
  assert.equal(
    parseFile(f, lex(sysml(f)).tokens).nodes[0].reason,
    "後から補足",
  );
});
test("USDM two-level requirements with leaf specification and named comments round trip", (t) => {
  const {
    w,
    run,
    select,
    get,
    click,
    $,
    validate,
    parseFile,
    lex,
    sysml,
    change,
    openTab,
  } = setup(t, true);
  const pkg = get().entries.find((n) => n.name.includes("_Requirements_"));
  select(pkg.id);
  run("add");
  assert($("form.basic"));
  assert.equal($("dialog [name=type]").value, "requirement");
  assert($("dialog [name=type] [value=part]").disabled);
  click("dialog [data-normal]");
  assert(!$("form.basic"));
  assert($("dialog [name=type] [value=part]").disabled);
  click("dialog [data-normal]");
  function submit(title, level) {
    assert.equal($("dialog [name=level]").value, level);
    $("dialog [name=name]").value = title;
    $("dialog [name=doc]").value = "本文" + title;
    if (level !== "仕様") $("dialog [name=reason]").value = "理由" + title;
    $("dialog [name=explanation]").value = "説明" + title;
    click("dialog .primary");
    assert(!$("dialog").open, $("#error")?.textContent);
  }
  submit("Login", "上位要求");
  run("child");
  submit("LoginInput", "下位要求");
  run("child");
  submit("LoginValid", "仕様");
  let [a, b, c] = get().nodes;
  assert.equal(c.parent, b.id);
  assert.equal(b.parent, a.id);
  assert.equal(c.specGroup, "基本動作");
  assert($("#ownership [data-act=child]").disabled);
  assert.equal(new Set(get().nodes.map((n) => n.shortName)).size, 3);
  openTab(a.id);
  change("#work [name=reason]", "理由の更新");
  const src = sysml();
  assert.match(src, /USDM_理由/);
  assert.match(src, /理由の更新/);
  const f = get().entries.find((n) => n.kind === "file");
  const next = parseFile(f, lex(src).tokens);
  assert.equal(next.nodes[2].specGroup, "基本動作");
  assert.equal(next.nodes[0].explanation, "説明Login");
  assert.throws(
    () =>
      parseFile(
        f,
        lex(src.replace(/comment 'USDM_仕様グループ' [^\n]+/, "")).tokens,
      ),
    /最大3層/,
  );
  assert.throws(
    () =>
      parseFile(
        f,
        lex(src.replace("02_Requirements_要求", "02_Design_要求")).tokens,
      ),
    /追加できません/,
  );
  assert.throws(
    () => parseFile(f, lex(src.replace("02_Requirements_要求", "bad")).tokens),
    /パッケージ名/,
  );
  run("verification");
  assert.equal(
    $("dialog [name=parent]").value,
    get().entries.find((n) => n.name.includes("_Verification_")).id,
  );
  $("dialog [name=name]").value = "LoginTest";
  click("dialog .primary");
  assert.equal(get().edges[0].type, "verify");
  validate(get());
  select(b.id);
  run("relocate");
  let error = "";
  w.alert = (msg) => (error = msg);
  const dest = get().entries.find((n) => n.name.includes("_Design_"));
  click('#reference-results [data-id="' + dest.id + '"]');
  click("#apply-reference");
  assert(error);
  assert.equal(b.parent, a.id);
});
test("USDM one-level requirement and explicit specification, ownership guards", (t) => {
  const { run, select, get, $, change, click, validate } = setup(t, true);
  select(get().entries.find((n) => n.name.includes("_Requirements_")).id);
  run("requirement");
  $("dialog [name=name]").value = "Search";
  $("dialog [name=doc]").value = "find messages";
  $("dialog [name=reason]").value = "save time";
  click("dialog .primary");
  run("child");
  change("dialog [name=level]", "仕様");
  $("dialog [name=name]").value = "SearchRule";
  $("dialog [name=doc]").value = "match all words";
  $("dialog [name=specGroup]").value = "入力";
  click("dialog .primary");
  const [a, b] = get().nodes;
  assert.equal(b.specGroup, "入力");
  assert.equal(b.parent, a.id);
  validate(get());
  select(a.id);
  run("child");
  assert.equal($("dialog [name=level]").value, "仕様");
  click("#cancel");
  run("review");
  assert.match($(".guide").textContent, /未登録　0 件/);
});
test("file import uses a separate draft and checks syntax before applying", async (t) => {
  const { w, run, get, validate, click, $ } = setup(t);
  let fileInput;
  const original = w.HTMLInputElement.prototype.click;
  w.HTMLInputElement.prototype.click = function () {
    if (this.type === "file") fileInput = this;
    else original.call(this);
  };
  run("importCode");
  Object.defineProperty(fileInput, "files", {
    value: [
      {
        name: "model.sysml",
        text: async () => "package Imported { part device; }",
      },
    ],
  });
  await fileInput.onchange();
  assert.equal($("dialog [name=name]").value, "model_2.sysml");
  click("dialog .primary");
  assert.equal(get().nodes.length, 0);
  const input = $("#work textarea");
  const source = input.value;
  assert.match(source, /Imported/);
  input.value = "package Imported { part device MissingColon; }";
  input.oninput();
  assert($("#work .primary").disabled);
  input.value = source;
  input.oninput();
  assert(!$("#work .primary").disabled);
  click("#work .primary");
  validate(get());
  assert.equal(get().nodes[0].name, "device");
  assert.equal(get().entries.filter((n) => n.kind === "file").length, 2);
});
test("requirement fields survive a declaration switch and attributes can switch from scalar to a custom type", (t) => {
  const { get, run, validate, click, change, $, add } = setup(t);
  run("requirement");
  $("dialog [name=name]").value = "Response";
  $("dialog [name=constraints]").value = "device.delay < 5";
  click("dialog [name=role][value=def]");
  click("dialog [name=role][value=usage]");
  click("dialog .primary");
  assert.equal(get().nodes[0].constraints, "device.delay < 5");
  change("#general [name=shortName]", "R-10");
  assert.equal(get().nodes[0].shortName, "R-10");
  run("attribute");
  $("dialog [name=name]").value = "delay";
  change("dialog [name=scalar]", "Real");
  click("dialog .primary");
  add("addDef", "Duration");
  assert.equal(get().nodes[1].definition, get().nodes[2].id);
  validate(get());
});
test("presets preserve empty directories and equal package names", (t) => {
  const { get, run, validate, openTab, $, click, add } = setup(t);
  for (const [key, files, dirs, pkgs] of [
    ["small", 5, 0, 9],
    ["medium", 9, 10, 0],
    ["large", 12, 13, 0],
    ["game", 12, 11, 0],
  ]) {
    run("fresh");
    click("[name=assist]");
    click("dialog [name=preset][value=" + key + "]");
    $("dialog [name=name]").value = "Test";
    click("dialog .primary");
    const m = validate(get());
    const num = (k) => m.entries.filter((n) => n.kind === k).length;

    assert.equal(num("file"), files);
    assert.equal(num("directory") - 1, dirs);
    assert.equal(num("package"), pkgs);
    assert.equal(num("view"), 0);
    const file = m.entries.find((v) => v.kind === "file");
    openTab(file.id);
    add("requirement", "Req");
    validate(get());
  }
});
test("same named requirements under both Behavior packages remain distinct", (t) => {
  const { get, run, select, add, click, $, parseFile, lex, sysml } = setup(t);
  run("fresh");
  click("[name=assist]");
  click("[name=preset][value=small]");
  $("dialog [name=name]").value = "Project";
  click("dialog .primary");
  for (const p of get().entries.filter((n) => n.name === "Behavior")) {
    select(p.id);
    add("requirement", "Response");
  }
  run("trace");
  click("[data-new-case]");
  $("dialog [name=name]").value = "TestResponse";
  click("dialog .primary");
  const [a, b, v] = get().nodes;
  click('[data-item="' + b.id + '"] [data-add-trace=verify]');
  click('#reference-results [data-id="' + v.id + '"]');
  click("#apply-reference");
  const verification = get().entries.find(
    (n) => n.name === "Verification.sysml",
  );
  const code = sysml(verification);
  assert.match(code, /Specification_Behavior/);
  assert.match(code, /Design_Behavior/);
  const next = parseFile(verification, lex(code).tokens);
  assert.deepEqual(new Set(next.edges.map((e) => e.to)), new Set([a.id, b.id]));
  for (const prefix of ["Design", "Specification"]) {
    assert.ok(sysml().includes("package '" + prefix + "_Behavior'"));
    assert.ok(
      sysml(get().entries.find((n) => n.name === prefix + ".sysml")).includes(
        "package 'Behavior'",
      ),
    );
  }
});
test("cross-file trace, verification objective, attribute and per-file round trips", (t) => {
  const {
    get,
    sysml,
    run,
    validate,
    select,
    parseFile,
    lex,
    $,
    click,
    change,
    add,
    count,
  } = setup(t);
  run("fresh");
  click("[name=assist]");
  click("[name=preset][value=small]");
  $("dialog [name=name]").value = "Project";
  click("dialog .primary");
  validate(get());
  assert.equal(get().entries.filter((n) => n.kind === "package").length, 9);
  assert.equal(get().entries.filter((n) => n.name === "Behavior").length, 2);
  const pkg = (name) => get().entries.find((n) => n.name === name);
  select(pkg("SystemRequirements").id);
  run("requirement");
  $("dialog [name=name]").value = "Performance";
  $("dialog [name=shortName]").value = "R-1";
  $("dialog [name=subjectName]").value = "device";
  $("dialog [name=constraints]").value = "device.delay <= 10\ndevice.load > 0";
  click("dialog .primary");
  const r = get().nodes[0];
  assert.equal(r.type, "requirement");
  select(pkg("Structure").id);
  run("add");
  change("dialog [name=type]", "part");
  $("dialog [name=name]").value = "device";
  click("dialog .primary");
  const d = get().nodes[1];
  run("attribute");
  $("dialog [name=name]").value = "delay";
  change("dialog [name=scalar]", "Real");
  $("dialog [name=initial]").value = "9.5";
  click("dialog .primary");
  assert.equal(get().nodes[2].parent, d.id);
  run("trace");
  click("[data-add-trace=satisfy]");
  click('#reference-results [data-id="' + d.id + '"]');
  click("#apply-reference");
  click("[data-new-case]");
  $("dialog [name=name]").value = "DelayTest";
  $("dialog [name=objectiveName]").value = "time";
  click("dialog .primary");
  assert(!$("dialog").open, $("#error")?.textContent);
  assert.equal(count(".trace-scroll .gap"), 0);
  assert.equal(get().edges.length, 2);
  assert.equal(get().edges[1].type, "verify");
  validate(get());
  for (const f of get().entries.filter((n) => n.kind === "file")) {
    const m = parseFile(f, lex(sysml(f)).tokens);
    assert.equal(m.edges.length, 2);
    assert.equal(m.nodes.length, 4);
    assert.equal(m.nodes.find((t) => t.name === "delay").initial, "9.5");
  }
});
test("subject, constraint, directed item and verification syntax", (t) => {
  const { get, sysml, validate, install, refresh, parseFile, lex } = setup(t);
  const f = get().entries.find((n) => n.kind === "file");
  const code =
    "package Example { private import ScalarValues::*; part def Device { attribute speed : Real = 5.5; port p { in item a; out item b; } } requirement <'REQ-1'> power { subject x : Device; assume constraint { x.speed >= 0 } require constraint { x.speed <= 20 } } part device : Device { satisfy power; } verification def SpeedCheck { subject y : Device; objective sample { verify power; } } }";
  let m = parseFile(f, lex(code).tokens);
  install(m);
  refresh();
  validate(get());
  assert.equal(m.edges.length, 2);
  assert.equal(m.nodes.find((n) => n.name === "power").subject, m.nodes[0].id);
  const next = parseFile(
    get().entries.find((n) => n.kind === "file"),
    lex(sysml()).tokens,
  );
  assert.equal(next.edges.length, 2);
  assert.equal(next.nodes[1].scalar, "Real");
  assert.equal(next.nodes[3].direction, "in");
  assert.throws(() =>
    parseFile(
      get().entries.find((n) => n.kind === "file"),
      lex(sysml().replace("verify 'power'", "verify 'device'")).tokens,
    ),
  );
});
test("chain actions and reject a move that would split a succession", (t) => {
  const {
    w,
    get,
    sysml,
    run,
    validate,
    install,
    refresh,
    select,
    parseFile,
    lex,
    click,
    add,
  } = setup(t);
  const f = get().entries.find((n) => n.kind === "file");
  let code =
    "package Flow { action def Check { action one; action two; action three; first one then two then three; } }";
  let m = parseFile(f, lex(code).tokens);
  install(m);
  refresh();
  validate(m);
  assert.equal(m.edges.length, 2);
  select(m.nodes[3].id);
  add("nextAction", "four");
  assert.equal(get().edges.length, 3);
  assert.equal(get().nodes[4].definition, "");
  const src = sysml();
  assert.equal(
    parseFile(
      m.entries.find((n) => n.kind === "file"),
      lex(src).tokens,
    ).edges.length,
    3,
  );
  select(get().nodes[4].id);
  run("relocate");
  const p = get().entries.find((v) => v.kind === "package");
  let reason = "";
  w.alert = (t) => (reason = t);
  click('#reference-results [data-id="' + p.id + '"]');
  click("#apply-reference");
  assert(reason.length > 0);
});
test("private imports follow a package rename", (t) => {
  const { get, sysml, run, select, parseFile, lex, $, click, change, add } =
    setup(t);
  add("add", "Thing");
  const p = get().entries.find((n) => n.kind === "package"),
    file = get().entries.find((n) => n.kind === "file");
  select(file.id);
  add("package", "Lib");
  const lib = get().entries.at(-1);
  select(p.id);
  click("#general [data-import=private]");
  click('#reference-results [data-id="' + lib.id + '"]');
  click("#apply-reference");
  assert(p.imports[0].includes("Lib"));
  select(lib.id);
  change("#general [name=name]", "Revised");
  assert(p.imports[0].includes("Revised"));
  assert.equal(
    parseFile(file, lex(sysml(file)).tokens).entries.find((m) => m.id === p.id)
      .imports[0],
    p.imports[0],
  );
  run("guide");
  assert($(".guide"));
  click("dialog .primary");
  assert(!$("dialog").open);
});
test("usage links, model table and navigation", (t) => {
  const { w, get, $, click, add, right, count } = setup(t);
  assert.equal(count(".dock"), 3);
  add("add", "Alpha");
  const a = get().nodes[0];
  add("addDef", "Definition");
  const d = get().nodes[1];
  assert.equal(a.definition, d.id);
  add("addUse", "Beta");
  const b = get().nodes[2];
  assert.equal(b.definition, d.id);
  add("incoming", "Gamma");
  const c = get().nodes[3];
  right('[data-node="' + b.id + '"]');
  click("#menu [data-act=table]");
  assert.equal(
    count("#outline [data-extra-row]"),
    get().nodes.length + get().entries.length,
  );
  click('#outline [data-item="' + b.id + '"] [data-extra-row]');
  assert.equal(count(".more-row [data-reveal]"), 3);
  click('.more-row [data-reveal="' + c.id + '"]');
  assert($(".node.selected").textContent.includes("Gamma"));
  click('[data-tab="table:"]');
  const search = $("#outline input");
  search.value = "Alpha";
  search.dispatchEvent(new w.Event("input"));
  assert.equal(count("#outline tbody tr:not(.more-row)"), 1);
  assert.equal($("#left input").value, "Alpha");
});
test("ownership lines expand descendants independently per view without editing SysML", (t) => {
  const {
    get,
    sysml,
    run,
    openTab,
    select,
    add,
    $,
    click,
    count,
    validate,
    install,
    refresh,
  } = setup(t);
  add("add", "Root");
  const root = get().nodes[0];
  add("child", "Branch");
  const branch = get().nodes[1];
  add("child", "Leaf");
  select(root.id);
  add("child", "Second");
  add("incoming", "Third");
  select(root.id);
  add("child", "Fourth");
  const view = get().entries.find((n) => n.kind === "view");
  openTab(view.id);
  click('#stage [data-expand="' + root.id + '"]');
  run("layout");
  const normal = JSON.stringify(view.positions);
  const source = sysml();
  const toggle = "#tools [name=ownershipLines]";
  assert.equal(count("#stage .node"), 1);
  click(toggle);
  assert.equal(count("#stage .node"), 6);
  assert.equal(count(".ownership-wire"), 5);
  assert.equal(count(".owner-layer"), 1);
  assert.equal(count("#stage .edge"), 1);
  assert.equal(count("#stage .fold"), 0);
  assert.equal($("#general [name=ownershipLines]"), null);
  click("#tools [data-view-settings]");
  assert.equal($("dialog [name=ownershipLines]").checked, true);
  click("#cancel");
  const card = (n) => $('#stage [data-node="' + n.id + '"]').closest(".node");
  assert(parseFloat(card(branch).style.top) > parseFloat(card(root).style.top));
  const beforeDisplay = JSON.stringify(get());
  click("[data-display-options]");
  $(".display-settings select").value = "right";
  click(
    '.display-settings [name=edgeKind][value="' + get().edges[0].type + '"]',
  );
  click("[data-apply-settings]");
  assert.equal(count("#stage .edge"), 0);
  assert.equal(count(".ownership-wire"), 5);
  assert(
    parseFloat(card(branch).style.left) > parseFloat(card(root).style.left),
  );
  assert.equal(JSON.stringify(get()), beforeDisplay);
  openTab(root.parent);
  openTab(view.id);
  assert.equal(count("#stage .edge"), 0);
  click("[data-display-options]");
  click("[data-reset-settings]");
  assert.equal(count("#stage .edge"), 1);
  assert.equal(card(branch).style.top, "190px");
  assert.equal(sysml(), source);
  view.ownershipPositions = { [branch.id]: { x: 450, y: 320 } };
  refresh();
  assert.equal(card(branch).style.left, "450px");
  run("layout");
  assert.equal(card(branch).style.top, "190px");
  assert.equal(JSON.stringify(view.positions), normal);
  openTab(root.parent);
  assert(!$(toggle).checked);
  openTab(view.id);
  assert($(toggle).checked);
  click(toggle);
  assert.equal(count(".ownership-wire"), 0);
  assert.equal(count("#stage .node"), 1);
  assert.equal(count("#stage .childrow"), 0);
  run("undo");
  assert.equal(count(".ownership-wire"), 5);
  install(validate(JSON.parse(JSON.stringify(get()))));
  openTab(view.id);
  assert.equal(count(".ownership-wire"), 5);
  assert.equal(sysml(), source);
});
test("scoped view ownership lines stay independent of relation visibility", (t) => {
  const { get, add, click, $, count, refresh, select, run, change } = setup(t);
  add("add", "A");
  add("child", "B");
  add("child", "C");
  const [a, b, c] = get().nodes;
  select(a.id);
  run("view");
  $("dialog [name=name]").value = "Scoped";
  change("dialog [name=range]", "owner");
  click("dialog [name=ownershipLines]");
  click("dialog [name=lines]");
  click("dialog .primary");
  const v = get().entries.find((n) => n.name === "Scoped");
  v.targets = [b.id, c.id];
  get().edges.push({ id: "test", type: "dependency", from: b.id, to: c.id });
  refresh();
  assert.equal(count("#stage .node"), 2);
  assert.equal(count(".ownership-wire"), 1);
  assert.equal($(".ownership-wire").dataset.child, c.id);
  assert.equal(count("#stage .edge"), 0);
  assert.equal($("#general .view-options"), null);
  click("#tools [data-view-settings]");
  click("dialog [name=lines]");
  click("dialog .primary");
  assert.equal(count("#stage .edge"), 1);
  click("#tools [data-view-settings]");
  click("dialog [name=ownershipLines]");
  click("dialog .primary");
  assert(!$("#tools [name=ownershipLines]").checked);
  assert.equal(count("#stage .node"), 1);
});
test("layout changes and restoration", (t) => {
  const {
    relocatePane,
    findGroup,
    showPane,
    togglePane,
    loadLayout,
    arrange,
    $,
    click,
    count,
  } = setup(t);
  click("nav button:nth-child(3)");
  assert.equal(count("#menu [aria-checked=true]"), 7);
  click("[data-toggle-pane=left]");
  assert.equal(count(".dock"), 2);
  click("nav button:nth-child(3)");
  assert.equal(
    $("[data-toggle-pane=left]").getAttribute("aria-checked"),
    "false",
  );
  click("[data-toggle-pane=left]");
  relocatePane("usage", findGroup("workspace"), "bottom");
  assert.equal(count(".dock"), 4);
  relocatePane("workspace", findGroup("metadata"), "center");
  assert.equal(count(".dock"), 3);
  togglePane("workspace");
  showPane("workspace");
  loadLayout();
  arrange();
  assert(findGroup("workspace").ids.includes("metadata"));
  assert.equal(count("#workspace"), 1);
  for (const id of [
    "workspace",
    "left",
    "usage",
    "ownership",
    "metadata",
    "relation",
    "general",
  ])
    togglePane(id);
  click(".blank [data-act=resetLayout]");
  assert.equal(count(".dock"), 3);
});
test("minimized inspectors persist independently of closing and restore after docking", async (t) => {
  const {
    w,
    $,
    click,
    run,
    arrange,
    loadLayout,
    relocatePane,
    findGroup,
    showPane,
    refresh,
  } = setup(t);
  const open = (id) => $("#" + id).closest("details").open;
  assert(!open("metadata"));
  assert(open("general"));
  click('[data-minimize="metadata"]');
  assert(open("metadata"));
  click('[data-minimize="general"]');
  assert(!open("general"));
  refresh();
  loadLayout();
  arrange();
  assert(open("metadata"));
  assert(!open("general"));
  click('[data-menu="表示"]');
  assert.equal(
    $('[data-toggle-pane="general"]').getAttribute("aria-checked"),
    "true",
  );
  showPane("general");
  assert(open("general"));
  $("#metadata").closest("details").querySelector("summary").click();
  await new Promise((resolve) => w.setTimeout(resolve, 10));
  assert.equal(
    $('[data-minimize="metadata"]').getAttribute("aria-expanded"),
    "false",
  );
  relocatePane("metadata", findGroup("workspace"), "bottom");
  click('[data-minimize="metadata"]');
  assert($("#pool #metadata"));
  click('#minimized-panes [data-show-pane="metadata"]');
  assert($("#layout .pane-body #metadata"));
  assert($("#minimized-panes").hidden);
  run("resetLayout");
  assert(!open("metadata"));
  assert(open("general"));
});
test("shared search filters, metadata groups and child navigation", (t) => {
  const { get, run, select, $, click, change, add, right, count } = setup(t);
  add("add", "Parent");
  const a = get().nodes[0];
  add("child", "Kid");
  const b = get().nodes[1];
  b.metadata = [{ key: "Status", value: "ok" }];
  select(a.id);
  add("outgoing", "Next");
  const c = get().nodes[2];
  run("table");
  click("#outline [data-all=close]");
  assert.equal(count("#outline tr[data-item]"), 1);
  right('#tree [data-node="' + b.id + '"]');
  click("#menu [data-act=table]");
  assert.equal($("#outline .active").dataset.item, b.id);
  change("#outline [data-filter=key]", "Status");
  assert.equal(count("#outline tr[data-item]"), 1);
  assert.equal($("#tree [data-node]").dataset.node, b.id);
  click("#outline [data-filter=group]");
  assert.equal($("#outline .group-title").textContent, "Status");
  click("#outline [data-reset]");
  click("#outline [data-base]");
  click('#reference-results [data-id="' + a.id + '"]');
  click("#apply-reference");
  assert.equal(count("#outline tr[data-item]"), 1);
  assert.equal($("#outline tr[data-item]").dataset.item, b.id);
  change("#filter-settings [data-filter=relation]", "out");
  assert.equal($("#outline tr[data-item]").dataset.item, c.id);
  click("#outline [data-reset]");
  click('#outline [data-item="' + b.id + '"] [data-extra-row]');
  click('.more-row [data-reveal="' + b.id + '"]');
  assert.equal($(".childrow.active [data-node]").dataset.node, b.id);
});
test("documentation and table tabs", (t) => {
  const {
    w,
    get,
    sysml,
    run,
    openTab,
    select,
    parseFile,
    lex,
    $,
    click,
    change,
    add,
  } = setup(t);
  assert($("#work #outline table"));
  assert.equal($("header [data-act=save]"), null);
  assert.equal($("header button#saved"), null);
  assert.equal($("#tools [data-view-settings]"), null);
  click('[data-menu="ファイル"]');
  assert($("#menu [data-act=save]"));
  add("add", "Test");
  assert.match($("#work #outline table").textContent, /Test/);
  assert.equal($("#stage"), null);
  run("graph");
  assert.equal($(".node-title").textContent, "Test");
  assert.match($(".mainNode div").textContent, /^.{3}( def)?$/);
  run("table");
  click("[data-columns]");
  click(".display-settings .line:nth-of-type(2) input");
  $('.display-settings [aria-label="名前の列幅"]').value = "356";
  click("[data-apply-settings]");
  assert.equal($("#outline th").style.width, "356px");
  assert.equal(
    w.getComputedStyle($("#outline th:nth-child(2)")).display,
    "none",
  );
  click("[data-columns]");
  click("[data-reset-settings]");
  assert.equal($("#outline th").style.width, "270px");
  assert.notEqual(
    w.getComputedStyle($("#outline th:nth-child(2)")).display,
    "none",
  );
  const p = get().entries.find((i) => i.kind === "package"),
    v = get().entries.find((i) => i.kind === "view"),
    file = get().entries.find((i) => i.kind === "file");
  for (const item of [p, v]) {
    select(item.id);
    change("#general [name=doc]", item.name + " Doc");
    assert.equal(item.doc, item.name + " Doc");
  }
  const next = parseFile(file, lex(sysml(file)).tokens);
  for (const item of [p, v])
    assert.equal(next.entries.find((i) => i.id === item.id).doc, item.doc);
  select(p.id);
  run("table");
  click('#outline [data-item="' + p.id + '"] [data-extra-row]');
  assert.equal($(".description").textContent, p.name + " Doc");
  const docCell = '#outline [data-item="' + p.id + '"] [data-description]';
  click(docCell);
  assert(!$(".description"));
  click(docCell);
  assert.equal($(".description").textContent, p.name + " Doc");
  click(".description");
  assert.equal(w.document.activeElement.name, "doc");
  run("code");
  run("table");
  select(get().nodes[0].id);
  run("show");
  openTab(v.id);
  click('#tabs [data-tab="table:"] [data-close]');
  assert(!$('#tabs [data-tab="table:"]'));
  run("table");
  assert($('#tabs [data-tab="table:"]'));
});

test("adding table rows reveals collapsed ancestors and preserves matching searches", (t) => {
  const { $, click, add, w } = setup(t);
  const search = () => $("#outline input[type=search]");
  const enter = (text) => {
    search().value = text;
    search().dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  click('#outline [data-all="close"]');
  add("add", "Control");
  assert.match($("#outline tr.active").textContent, /Control/);
  enter("Control");
  add("add", "ControlBackup");
  assert.equal(search().value, "Control");
  assert.match($("#outline tr.active").textContent, /ControlBackup/);
  add("add", "Recorder");
  assert.equal(search().value, "");
  assert.match($("#outline tr.active").textContent, /Recorder/);
  assert.equal($("#stage"), null);
});
