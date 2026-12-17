"use strict";

// Reuse Studio's own parser, ownership rules and serializer. No project code is
// executed: only these fixed, bundled scripts ever enter the DOM's JS context.
// Project data is passed as plain text to projectFromTree *after* initialization.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { Script } = require("node:vm");
const { JSDOM } = require("jsdom");

const asset = (name) => readFileSync(join(__dirname, "..", name), "utf8");
const scripts = [
  "presets.js",
  "search.js",
  "views.js",
  "editor.js",
  "workspace.js",
  "outline.js",
  "modeling.js",
  "assist.js",
  "conventions.js",
  "folder.js",
  "studio.js",
];

// The disk format doesn't contain UUIDs. Use opaque, reproducible identifiers
// instead of relying on parser allocation order. Moving or renaming a record
// will change its ID and those of its children, hence the revision precondition.
function identify(project) {
  const index = new Map([...project.entries, ...project.nodes].map((n) => [n.id, n]));
  const ids = new Map([["", ""]]);
  const hash = (prefix, fields) =>
    prefix + "_" + createHash("sha256").update(JSON.stringify(fields)).digest("hex").slice(0, 24);
  function id(key) {
    if (!ids.has(key)) {
      const item = index.get(key);
      if (!item) throw Error("モデルに解決できない参照があります。");
      ids.set(key, hash(item.kind || "node", [id(item.parent), item.name]));
    }
    return ids.get(key);
  }
  for (const key of index.keys()) id(key);
  for (const n of index.values()) {
    n.id = id(n.id);
    n.parent = id(n.parent);
    if (n.definition) n.definition = id(n.definition);
    if (n.subject) n.subject = id(n.subject);
    if (n.targets) n.targets = n.targets.map(id);
    for (const key of ["positions", "ownershipPositions"]) {
      if (n[key])
        n[key] = Object.fromEntries(Object.entries(n[key]).map(([k, value]) => [id(k), value]));
    }
  }
  for (const e of project.edges) {
    e.from = id(e.from);
    e.to = id(e.to);
    e.id = hash("edge", [e.type, e.from, e.to]);
  }
  return project;
}

function studio() {
  const dom = new JSDOM(asset("index.html"), {
    url: "https://studio.invalid",
    runScripts: "outside-only",
  });
  const win = dom.window;
  win.ResizeObserver = class {
    observe() {}
  };
  win.HTMLElement.prototype.scrollIntoView = () => {};
  win.structuredClone = structuredClone;
  win.TextDecoder = TextDecoder;
  win.alert = (message) => {
    throw Error(message);
  };
  // Never silently downgrade assistance rules on behalf of an agent.
  win.confirm = () => false;
  const context = dom.getInternalVMContext();
  for (const name of scripts) new Script(asset(name), { filename: name }).runInContext(context);
  const api = new Script(
    "({ projectFromTree, diskTree, withProject, get, node, entry, within, ancestry, " +
      "pathName, pkgOf, byKind, children, items, users, viewRoots, relationError, " +
      "validate, actorError, nameError, checkMetadata, sysml, uid, ensurePackage, " +
      "guidedKinds, phaseAt, typeNames, relations, indexed, viewOwner, phaseOf, " +
      "changeOwnershipOrName, adoptViews, importName, exportPackageNames, lex })",
  ).runInContext(context);
  return {
    ...api,
    projectFromTree: (name, tree) => api.validate(identify(api.projectFromTree(name, tree))),
    close: () => win.close(),
  };
}
module.exports = { studio, identify };
