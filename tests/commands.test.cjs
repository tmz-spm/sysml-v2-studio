"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { studio } = require("../bridge/studio.cjs");
const { commands } = require("../bridge/commands.cjs");

const fixture = `// Original user source comment
package Motor {
  part def ControllerType;
  part controller : ControllerType {
    attribute current : ScalarValues::Real = 8.5;
  }
  requirement <'R-01'> response {
    subject system : ControllerType;
    doc /* Reply promptly */
    require constraint { system.current <= 10 }
  }
  requirement <'R-02'> recover;
  satisfy response by controller;
  verification checkCurrent { objective { verify response; } }
  metadata def Tag { attribute 'StatusInfo.status' : ScalarValues::String; }
  item event { @Tag { 'StatusInfo.status' = "open"; } }
  view Selection { expose controller; expose response; }
}
`;

function setup(t, files = [["motor.sysml", fixture]], dirs = []) {
  const s = studio();
  t.after(() => s.close());
  const tree = { dirs: new Set(dirs), files: new Map(files) };
  const model = s.projectFromTree("Project", tree);
  const run = (name, args = {}, project = model) =>
    s.withProject(project, () => {
      const command = commands.find((c) => c.name === "sysml_" + name);
      assert.ok(command, name);
      // Assert the same serializable data shape available to a JSON client.
      return JSON.parse(JSON.stringify(command.run(project, args, s)));
    });
  const find = (name, project = model) =>
    [...project.entries, ...project.nodes].find((n) => n.name === name);
  const apply = (changes) => run("apply_changes", { changes });
  return { s, model, find, run, apply };
}

test("MCP model inventory, scoped search, references, traces, metadata and view entries", (t) => {
  const { run, find } = setup(t);
  const file = find("motor.sysml"),
    pkg = find("Motor"),
    ctl = find("controller"),
    type = find("ControllerType");
  assert.equal(run("overview", { kind: "file" }).records[0].id, file.id);
  const first = run("search", { packageId: pkg.id, kind: "element", limit: 2 });
  assert.equal(first.page.total, 7);
  assert.equal(first.page.nextOffset, 2);
  assert.equal(run("search", { packageId: pkg.id, offset: 2, kind: "element" }).page.total, 7);
  assert.equal(run("search", { type: "attribute", ownerId: ctl.id }).records[0].name, "current");
  assert.equal(
    run("search", { type: "requirement", role: "usage", query: "R-01 promptly" }).records[0].name,
    "response",
  );
  assert.equal(
    run("search", { metadataKey: "StatusInfo.status", metadataValue: "open" }).records[0].name,
    "event",
  );
  assert.throws(() => run("search", { metadataValue: "" }), /requires metadataKey/);
  assert.throws(() => run("search", { scopeId: "unknown" }), /was not found/);
  const relation = run("search", { kind: "relation", relationType: "satisfy", fileId: file.id })
    .records[0];
  assert.equal(run("get_record", { id: relation.id }).from.id, ctl.id);
  const refs = run("get_record", { id: type.id, section: "references" }).connections;
  assert.deepEqual(refs.map((r) => r.connection).sort(), ["subject_of", "used_by"]);
  assert.equal(run("get_record", { id: find("response").id }).details.subjectId, type.id);
  const trace = run("trace", { coverage: "missing_either" });
  assert.equal(trace.coverageCounts.complete, 1);
  assert.equal(trace.requirements[0].requirement.name, "recover");
  assert.deepEqual(run("metadata").keys, [{ key: "StatusInfo.status", count: 1, truncated: false }]);
  assert.deepEqual(run("metadata", { key: "StatusInfo.status" }).values, [
    { value: "open", count: 1, truncated: false },
  ]);
  assert.deepEqual(
    run("view_contents", { viewId: find("Selection").id }).records.map((r) => r.name),
    ["controller", "response"],
  );
  assert.equal(
    run("view_contents", { viewId: find("Selection").id, descendants: true }).elementCount,
    3,
  );
  assert.equal(
    run("view_contents", { viewId: pkg.id, descendants: true, content: "relations" }).records.length,
    2,
  );
  assert.deepEqual(run("validate"), { valid: true, diagnostics: [] });
});

test("source reads use one existing file ID, preserve original source and paginate Unicode", (t) => {
  const raw = "// 🚗\npackage P { part A; }\n";
  const { run, find } = setup(t, [["nested/model.sysml", raw]], ["nested"]);
  const file = find("model.sysml");
  assert.equal(run("read_source", { fileId: file.id }).source, raw);
  const first = run("read_source", { fileId: file.id, maxChars: 4 });
  assert.equal(first.source, "// 🚗");
  assert.equal(first.sourceKind, "original");
  assert.throws(
    () => run("read_source", { fileId: file.id, offset: 4 }),
    /splits a Unicode code point/,
  );
  assert.equal(
    first.source + run("read_source", { fileId: file.id, offset: first.nextOffset }).source,
    raw,
  );
  assert.throws(() => run("read_source", { fileId: "../../model.sysml" }), /fileId/);
  assert.throws(
    () => run("read_source", { fileId: file.id, path: "nested/model.sysml" }),
    /Unrecognized key/,
  );
  assert.throws(() => run("read_source", { fileId: find("P").id }), /must refer to file/);
});

test("atomic alias edits create model elements, trace, metadata, imports and view that reopen from SysML", (t) => {
  const { s, model, find, run, apply } = setup(t);
  const result = apply([
    { op: "package.create", parentId: find("motor.sysml").id, name: "Additions", alias: "newPackage" },
    { op: "package.add_import", id: "$newPackage", targetId: find("Motor").id, visibility: "public" },
    {
      op: "element.create",
      parentId: "$newPackage",
      name: "review",
      type: "verification",
      alias: "review",
    },
    {
      op: "element.create",
      parentId: "$newPackage",
      name: "fault handler",
      type: "part",
      definitionId: find("ControllerType").id,
      alias: "handler",
    },
    { op: "metadata.set", id: "$handler", key: "StatusInfo.status", value: "done" },
    {
      op: "relation.create",
      type: "verify",
      fromId: "$review",
      toId: find("recover").id,
      alias: "verified",
    },
    { op: "relation.create", type: "satisfy", fromId: "$handler", toId: find("recover").id },
    {
      op: "view.create",
      parentId: "$newPackage",
      name: "Fault flow",
      targetIds: ["$handler", find("response").id],
    },
  ]);
  assert.equal(result.changes.length, 8);
  assert.equal(result.changes[3].id, result.aliases.handler);
  const diskTree = s.diskTree(model);
  assert.match(diskTree.files.get("motor.sysml"), /public import 'Motor'::\*/);
  const reopened = s.projectFromTree(model.name, diskTree);
  const faultHandler = find("fault handler", reopened);
  assert.notEqual(result.aliases.handler, faultHandler.id);
  assert.equal(run("trace", { coverage: "complete" }, reopened).coverageCounts.complete, 2);
  assert.equal(run("metadata", { elementId: faultHandler.id }, reopened).fields[0].value, "done");
  assert.deepEqual(
    run("view_contents", { viewId: find("Fault flow", reopened).id }, reopened)
      .records.map((r) => r.name)
      .sort(),
    ["fault handler", "response"],
  );
  assert.equal(
    run("get_record", { id: faultHandler.id }, reopened).details.definitionId,
    find("ControllerType", reopened).id,
  );
});

test("batch preconditions reject unknown fields, dangling references, self ownership, no-op patches and invalid traces", (t) => {
  const { model, find, apply } = setup(t);
  const snapshot = JSON.stringify(model);
  const pkg = find("Motor"),
    ctl = find("controller"),
    req = find("response");
  assert.throws(
    () =>
      apply([
        { op: "element.create", parentId: pkg.id, type: "part", name: "A", alias: "new" },
        { op: "element.update", id: "$new", patch: { arbitraryJS: "ignored?" } },
      ]),
    /Unrecognized key/,
  );
  assert.throws(
    () =>
      apply([
        { op: "element.create", parentId: pkg.id, type: "part", name: "A", alias: "new" },
        { op: "relation.create", type: "verify", fromId: ctl.id, toId: req.id },
      ]),
    /Relation.*verify/,
  );
  assert.throws(
    () => apply([{ op: "element.remove", id: find("ControllerType").id }]),
    /Referenced by/,
  );
  assert.throws(() => apply([{ op: "element.remove", id: ctl.id }]), /recursive deletion/);
  assert.throws(
    () => apply([{ op: "element.update", id: ctl.id, patch: { parentId: find("current").id } }]),
    /cannot own/,
  );
  assert.throws(() => apply([{ op: "element.update", id: ctl.id, patch: {} }]), /at least one field/);
  assert.throws(
    () => apply([{ op: "element.update", id: ctl.id, patch: { explanation: "ignored?" } }]),
    /belong to requirements/,
  );
  assert.throws(
    () => apply([{ op: "element.create", parentId: "$missing", type: "part", name: "A" }]),
    /earlier create/,
  );
  assert.equal(JSON.stringify(model), snapshot);
});

test("safe explicit leaf removal and metadata removal require removing active references first", (t) => {
  const { find, run, apply } = setup(t);
  const selection = find("Selection"),
    response = find("response"),
    event = find("event");
  assert.throws(() => apply([{ op: "element.remove", id: response.id }]), /Remove relation/);
  const edges = run("get_record", { id: response.id, section: "relations" }).connections.map(
    (r) => r.relation.id,
  );
  assert.throws(
    () =>
      apply([
        ...edges.map((id) => ({ op: "relation.remove", id })),
        { op: "element.remove", id: response.id },
      ]),
    /explicit target/,
  );
  apply([
    ...edges.map((id) => ({ op: "relation.remove", id })),
    { op: "view.update", id: selection.id, patch: { targetIds: [find("controller").id] } },
    { op: "element.remove", id: response.id },
    { op: "metadata.remove", id: event.id, key: "StatusInfo.status" },
  ]);
  assert.equal(find("response"), undefined);
  assert.deepEqual(run("metadata", { elementId: event.id }).fields, []);
  assert.equal(run("view_contents", { viewId: selection.id }).rootCount, 1);
});

test("guided projects enforce phase constraints on a whole batch", (t) => {
  const { model, find, apply, run } = setup(t, [
    ["guided.sysml", "package '02_Requirements_Motor' { requirement <'R-01'> R; }"],
  ]);
  assert.equal(model.assist, true);
  const pkg = find("02_Requirements_Motor");
  assert.throws(
    () => apply([{ op: "element.create", parentId: pkg.id, type: "part", name: "Invalid" }]),
    /Studio validation/,
  );
  const { aliases } = apply([
    {
      op: "element.create",
      parentId: pkg.id,
      type: "requirement",
      name: "New requirement",
      shortName: "R-02",
      alias: "r",
    },
    {
      op: "element.create",
      parentId: "$r",
      type: "requirement",
      name: "New requirement's spec",
      shortName: "S-01",
      specGroup: "Performance",
    },
  ]);
  assert.equal(
    run("get_record", { id: aliases.r, section: "children" }).connections[0].record.shortName,
    "S-01",
  );
});

test("package import links survive safe renames; referenced or non-empty packages cannot be removed", (t) => {
  const { s, model, find, run, apply } = setup(t, [
    ["model.sysml", "package P { part A; } package Q {} package Empty {}"],
  ]);
  const p = find("P"),
    q = find("Q"),
    empty = find("Empty");
  apply([
    { op: "package.add_import", id: q.id, targetId: p.id },
    { op: "package.add_import", id: q.id, targetId: empty.id },
    { op: "package.update", id: p.id, patch: { name: "Renamed" } },
  ]);
  assert.deepEqual(
    run("get_record", { id: q.id, section: "imports" }).connections.map((c) => c.declaration),
    ["private import 'Renamed'::*", "private import 'Empty'::*"],
  );
  assert.throws(() => apply([{ op: "package.remove", id: p.id }]), /recursive deletion/);
  assert.throws(() => apply([{ op: "package.remove", id: empty.id }]), /imports in either direction/);
  apply([
    { op: "package.remove_import", id: q.id, declaration: "private import 'Empty'::*" },
    { op: "package.remove", id: empty.id },
  ]);
  assert.doesNotThrow(() => s.projectFromTree(model.name, s.diskTree(model)));
});

test("cross-file moves update typed references and preserve an untyped actor usage", (t) => {
  const { s, model, find, run, apply } = setup(t, [
    ["a.sysml", "package Alpha { part def Controller; }"],
    ["b.sysml", "package Beta { part client : Alpha::Controller; }"],
    ["c.sysml", "// untouched user styles\npackage Other { item unused; }"],
  ]);
  const beta = find("Beta"),
    controller = find("Controller");
  assert.throws(
    () =>
      apply([
        { op: "element.create", parentId: beta.id, name: "Operator", type: "actor", role: "def" },
      ]),
    /Only untyped actor usages/,
  );
  apply([
    {
      op: "element.update",
      id: controller.id,
      patch: { parentId: beta.id, name: "Controller implementation" },
    },
    { op: "element.create", parentId: beta.id, name: "Operator", type: "actor" },
  ]);
  const tree = s.diskTree(model);
  assert.equal(tree.files.get("c.sysml"), "// untouched user styles\npackage Other { item unused; }");
  const reopened = s.projectFromTree(model.name, tree);
  const client = find("client", reopened),
    implementation = find("Controller implementation", reopened);
  assert.equal(run("get_record", { id: client.id }, reopened).details.definitionId, implementation.id);
  assert.equal(find("Operator", reopened).type, "actor");
});

test("materialized named views cannot silently turn an empty custom scope into owner scope", (t) => {
  const { model, find, apply } = setup(t, [["a.sysml", "package P { part A; } package Empty {}"]]);
  const snapshot = JSON.stringify(model);
  assert.throws(
    () =>
      apply([
        {
          op: "view.create",
          parentId: find("P").id,
          name: "Empty custom",
          targetIds: [find("Empty").id],
        },
      ]),
    /would have no exposed elements/,
  );
  assert.equal(JSON.stringify(model), snapshot);
});
