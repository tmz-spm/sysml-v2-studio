"use strict";
// The nearest package sets the editing policy. Free names are an explicit opt-out.
const stages = {
  Context: [
    "開発目的・利用環境・関係者",
    ["actor", "part", "use case", "item", "attribute"],
  ],
  Requirements: ["要求・要件", ["requirement"]],
  Specification: [
    "ユースケース・ルール・動作仕様",
    [
      "use case",
      "action",
      "state",
      "item",
      "actor",
      "attribute",
      "requirement",
    ],
  ],
  Design: [
    "構造・処理・データ設計",
    ["part", "action", "state", "port", "item", "attribute", "actor"],
  ],
  Verification: [
    "検証項目・検証方法",
    ["verification", "action", "attribute", "item", "part"],
  ],
  Views: ["各種ビューの定義", []],
};
const customWarning = "このパッケージ内で補助機能は適用されません";
const writingHints = {
  actor: "誰が利用するか、何を達成したいか",
  part: "担当する役割と、外部との境界",
  "use case": "利用者、開始条件、主な流れ、完了条件",
  action: "開始条件、入力、処理、出力",
  state: "この状態に入る条件と、次の状態に移る条件",
  port: "何と接続し、何をやり取りするか",
  item: "受け渡す情報や物の意味",
  attribute: "値の意味、単位、許容範囲",
  verification: "前提条件、確認手順、期待結果、合格基準",
};
const phaseOf = (name) => {
  const match = /^(\d+)_([A-Za-z]+)_(\S.*)$/.exec(name);
  return match && Object.hasOwn(stages, match[2]) ? match[2] : "";
};
function inferredPhase(path) {
  if (/verification|test/i.test(path)) return "Verification";
  if (/requirements?/i.test(path)) return "Requirements";
  if (/context|stakeholders|concept|objectives/i.test(path)) return "Context";
  if (/specification|gamemodel|rules|cycle|modes/i.test(path))
    return "Specification";
  if (/views/i.test(path)) return "Views";
  return "Design";
}
function numbered(phase, suffix) {
  return (
    "0" + (Object.keys(stages).indexOf(phase) + 1) + "_" + phase + "_" + suffix
  );
}
function phaseAt(owner) {
  if (!model.assist || !owner) return "";
  const pkg = pkgOf(owner);
  if (pkg) return phaseOf(pkg.name);
  if (pendingFile(owner))
    return (
      phaseOf(owner.name.slice(0, -6)) ||
      inferredPhase(
        ancestry(owner)
          .slice(1)
          .map((n) => n.name)
          .join("/"),
      )
    );
  return "";
}
function prepareAssistance(draft, enabled) {
  draft.assist = enabled;
  if (!enabled) return;
  for (const p of draft.entries.filter((n) => n.kind === "package")) {
    if (phaseOf(p.name)) continue;
    const file = draft.entries.find((n) => n.id === p.parent);
    p.name = numbered(inferredPhase(file.name), p.name);
  }
}
function toggleAssistance() {
  if (model.assist)
    return commit(() => {
      model.assist = false;
    });
  const free = byKind("package").filter((p) => !phaseOf(p.name));
  if (
    free.length &&
    !confirm(
      "既存の自由名パッケージ " +
        free.length +
        " 件は名前を保持します。" +
        customWarning +
        "。工程名は後から設定できます。続けますか？",
    )
  )
    return;
  const candidate = structuredClone(model);
  candidate.assist = true;
  for (const p of candidate.entries.filter((p) => p.kind === "package"))
    p.customName = !phaseOf(p.name);
  try {
    validate(candidate);
  } catch (e) {
    return alert("補助モードを有効にできません。" + e.message);
  }
  commit(() => {
    model = candidate;
  });
}
function packageFields(pkg, owner) {
  const existing = pkg?.name || "";
  const phase = pkg
    ? phaseOf(existing)
    : phaseAt(owner) || inferredPhase(pathName(owner));
  const parts = existing.split("_");
  const suffix = phase && pkg ? parts.slice(2).join("_") : existing;
  return `<div class="package-fields">
  <label>工程<select name="phase">${options([...Object.entries(stages).map(([key, [help]]) => [key, key + "　" + help]), ["", "自身で入力"]], phase)}</select></label>
  <label data-number>番号<input name="number" inputmode="numeric" value="${phase && pkg ? parts[0] : "0" + (Object.keys(stages).indexOf(phase) + 1)}"></label>
  <p class="caution" data-free>${customWarning}</p>
  <label><span data-name-label></span><input required name="name" maxlength="100" value="${esc(suffix)}" placeholder="例　検索機能"></label>
  <output class="phase-hint"></output></div>`;
}
function bindPackageFields() {
  const box = dialog.querySelector(".package-fields");
  const f = box.closest("form").elements;
  function update() {
    const phase = f.phase.value;
    box.querySelector("[data-number]").hidden = !phase;
    box.querySelector("[data-free]").hidden = !!phase;
    box.querySelector("[data-name-label]").textContent = phase
      ? "名前（末尾の文字列）"
      : "パッケージ名";
    box.querySelector("output").textContent = phase
      ? f.number.value +
        "_" +
        phase +
        "_" +
        (f.namedItem("name").value.trim() || "…")
      : "";
  }
  f.phase.onchange = () => {
    if (f.phase.value)
      f.number.value = "0" + (Object.keys(stages).indexOf(f.phase.value) + 1);
    update();
  };
  box.oninput = update;
  update();
}
function applyPackageFields(item, data) {
  const suffix = data.name.trim();
  if (!suffix) return "名前を入力してください。";
  if (data.phase && !/^\d+$/.test(data.number))
    return "番号は半角数字で入力してください。";
  if (!data.phase && phaseOf(suffix))
    return "工程名に一致しています。工程を選択してください。";
  item.name = data.phase
    ? data.number + "_" + data.phase + "_" + suffix
    : suffix;
  item.customName = !data.phase;
}
function editPackage(pkg) {
  modal(
    "工程とパッケージ名を変更",
    packageFields(pkg, get(pkg.parent)),
    (data) => {
      const next = { ...pkg };
      const err = applyPackageFields(next, data) || nameError(next);
      if (err) return err;
      commit(() => changeOwnershipOrName(pkg, () => Object.assign(pkg, next)));
    },
    "適用",
  );
  bindPackageFields();
}
function phaseHint(owner) {
  if (!model.assist) return "";
  const phase = phaseAt(owner);
  return phase
    ? `<div class="phase-hint"><b>${phase}</b>　${stages[phase][0]}</div>`
    : pkgOf(owner)
      ? `<div class="caution">${customWarning}</div>`
      : "";
}
function guidedKinds(owner) {
  const phase = phaseAt(owner);
  if (!phase) return Object.keys(types);
  if (owner.type === "requirement")
    return owner.specGroup ? [] : ["requirement"];
  return stages[phase][1].filter((k) => k !== "requirement" || !owner.type);
}
function usdmLevel(n) {
  if (n.type !== "requirement") return "";
  if (n.specGroup) return "仕様";
  return node(n.parent)?.type === "requirement" ? "下位要求" : "上位要求";
}
function guidedRequirement(n) {
  return n?.type === "requirement" && !!phaseAt(get(n.parent));
}
const usdmComments = {
  reason: "USDM_理由",
  explanation: "USDM_説明",
  specGroup: "USDM_仕様グループ",
};
function guideError(n) {
  for (const key of Object.keys(usdmComments)) {
    if (n[key] != null && (typeof n[key] !== "string" || n[key].includes("*/")))
      return "理由・説明・仕様グループの内容を確認してください。";
  }
  const owner = get(n.parent),
    phase = phaseAt(owner);
  if (!phase) return;
  if (!guidedKinds(owner).includes(n.type))
    return owner.specGroup
      ? "仕様は最下層です。"
      : phase +
          " には " +
          typeNames[n.type] +
          " を追加できません。工程と所有元を確認してください。";
  if (n.type !== "requirement") return;
  if (n.role !== "usage")
    return "補助モードの要求と仕様は使用（usage）で作成してください。";
  if (n.specGroup && (owner.type !== "requirement" || !n.specGroup.trim()))
    return "仕様には所有元の要求と仕様グループが必要です。";
  if (owner.type === "requirement") {
    if (node(owner.parent) && !n.specGroup)
      return "下位要求の下には仕様のみ追加できます（最大3層）。";
    if (
      children(owner.id).some(
        (c) => c.id !== n.id && !!c.specGroup !== !!n.specGroup,
      )
    )
      return "同じ要求の直下には下位要求と仕様を混在させられません。";
  }
  if (!n.shortName?.trim()) return "要求・仕様の ID を入力してください。";
  if (
    (indexForModel()
      ? (activeIndex.requirements.get(n.shortName) ?? [])
      : model.nodes
    ).some(
      (c) =>
        c.id !== n.id &&
        c.type === "requirement" &&
        c.shortName === n.shortName &&
        guidedRequirement(c),
    )
  )
    return "同じ要求・仕様 ID が既にあります。";
}
// Validate descendants against the proposed owner/type without modifying persisted state.
function branchError(next) {
  if (!model.assist || !next.id) return;
  if (get(next.id) === next) return;
  const list = next.type ? model.nodes : model.entries;
  const index = list.findIndex((n) => n.id === next.id);
  const old = list[index];
  if (
    !old ||
    (next.type &&
      next.parent === old.parent &&
      next.type === old.type &&
      next.specGroup === old.specGroup) ||
    (!next.type && next.name === old.name && next.parent === old.parent)
  )
    return;
  list[index] = next;
  try {
    for (const child of model.nodes) {
      if (child.id === next.id || !within(child, next.id)) continue;
      const err = guideError(child);
      if (err) return child.name + "　" + err;
    }
  } finally {
    list[index] = old;
  }
}
function nextShortName(owner, spec) {
  const prefix = (owner.type ? owner.shortName + "-" : "") + (spec ? "S" : "R");
  for (let i = 1; ; i++) {
    const id = prefix + String(i).padStart(2, "0");
    if (!model.nodes.some((n) => n.shortName === id || n.name === id))
      return id;
  }
}
function guideControls(n) {
  const text = (key, title, hint) =>
    `<label>${title}<textarea rows="2" name="${key}" placeholder="${hint}">${esc(n[key] || "")}</textarea></label>`;
  return `<div class="usdm wide" hidden>
    <div class="caution" data-writing-warning role="status" hidden></div>
    <label>区分<select name="level"></select></label>
    <label data-group>仕様グループ<input name="specGroup" placeholder="例　入力チェック" value="${esc(n.specGroup || "")}"></label>
    ${text("reason", "理由", "なぜ必要か、何を防ぎたいか")}
    ${text("explanation", "説明（任意）", "前提や用語を補足します")}
    <div class="sub" data-advice></div>
  </div>`;
}
function configureAssist(form, n) {
  const f = form.elements;
  if (!f.type || !f.level) return;
  const create = form.classList.contains("create");
  const owner = get(create ? f.parent.value : n.parent);
  const phase = phaseAt(owner);
  const hint = form.querySelector(".assist-header");
  const allowed = guidedKinds(owner);
  const basic = create && phase && !form.dataset.advanced;
  form.classList.toggle("basic", !!basic);
  hint.innerHTML =
    phaseHint(owner) +
    (create && phase
      ? `<button type="button" class="text" data-normal>${basic ? "通常モードで追加" : "簡易画面に戻る"}</button>`
      : "");
  hint.hidden = !hint.innerHTML;
  if (create && phase && pendingFile(owner))
    hint.insertAdjacentHTML(
      "afterbegin",
      `<div class="sub">作成するパッケージ　${esc(automaticPackageName(owner))}</div>`,
    );
  if (hint.querySelector("button"))
    hint.querySelector("button").onclick = () => {
      form.dataset.advanced = basic ? "yes" : "";
      configureAssist(form, n);
    };
  for (const option of f.type.options) {
    const changeRequirement =
      !create &&
      phase &&
      (n.type === "requirement") !== (option.value === "requirement");
    option.disabled = !allowed.includes(option.value) || !!changeRequirement;
    option.hidden = !!basic && option.disabled;
  }
  const req = f.type.value === "requirement";
  const guided = phase && req;
  const usdm = guided || (req && (n.reason || n.explanation || n.specGroup));
  form.querySelector(".usdm").hidden = !usdm;
  const warning = form.querySelector("[data-writing-warning]");
  function updateWarning() {
    const missing = [];
    if (create && guided) {
      if (!f.doc.value.trim()) missing.push("本文");
      if (f.level.value !== "仕様" && !f.reason.value.trim())
        missing.push("理由");
    }
    warning.hidden = !missing.length;
    warning.textContent = missing.length
      ? missing.join("と") +
        "が未入力です。このまま作成し、後から入力できます。"
      : "";
  }
  if (create) f.doc.oninput = f.reason.oninput = updateWarning;
  if (usdm) {
    const specific = form.querySelector(".specific");
    specific.before(f.doc.closest("label"), form.querySelector(".usdm"));
  }
  const def = form.querySelector("[name=role][value=def]");
  def.disabled = !!guided;
  if (guided) {
    form.querySelector("[name=role][value=usage]").checked = true;
    f.definition.nextElementSibling.disabled = false;
  }
  const label = f.doc.closest("label");
  label.firstChild.textContent = "説明（doc）";
  f.doc.placeholder = phase ? writingHints[f.type.value] || "" : "";
  f.specGroup.required = false;
  const id = f.shortName;
  if (!usdm) {
    updateWarning();
    if (create && id && id.value === id.dataset.auto) id.value = "";
    return;
  }
  const peer = children(owner.id).find(
    (p) => p.type === "requirement" && p.id !== n.id,
  );
  const levels = !create
    ? [usdmLevel(n)]
    : owner.type !== "requirement"
      ? ["上位要求"]
      : node(owner.parent) || peer?.specGroup
        ? ["仕様"]
        : peer
          ? ["下位要求"]
          : ["下位要求", "仕様"];
  f.level.innerHTML = options(
    levels.map((k) => [k, k]),
    f.level.value,
  );
  function updateLevel() {
    const spec = f.level.value === "仕様";
    form.querySelector("[data-group]").hidden = !spec;
    f.specGroup.required = !!guided && spec;
    if (create && spec && !f.specGroup.value)
      f.specGroup.value = peer?.specGroup || "基本動作";
    if (create && guided && (!id.value || id.value === id.dataset.auto))
      id.value = id.dataset.auto = nextShortName(owner, spec);
    label.firstChild.textContent = spec ? "仕様本文（doc）" : "要求本文（doc）";
    f.doc.placeholder = spec
      ? "条件と、そのときの具体的な動作"
      : "誰が、何を、どうしたいか";
    f.reason.closest("label").firstChild.textContent = spec
      ? "理由（任意）"
      : "理由";
    updateWarning();
    form.querySelector("[data-advice]").textContent = spec
      ? "仕様は末端です。入力と期待結果を検証できる粒度で書きます。"
      : "要求と理由を対にして書きます。所有要素として" +
        (f.level.value === "上位要求" ? "下位要求または" : "") +
        "仕様を追加できます。";
  }
  f.level.onchange = updateLevel;
  updateLevel();
}
function readGuide(form, n, changed) {
  if (!form.elements.level) return;
  if (n.type !== "requirement") {
    for (const k of Object.keys(usdmComments)) delete n[k];
    return;
  }
  for (const key of Object.keys(usdmComments)) {
    if (changed && changed !== key) continue;
    n[key] =
      key === "specGroup" && form.elements.level.value !== "仕様"
        ? ""
        : form.elements[key].value.trim();
  }
}
function automaticPackageName(owner) {
  const base = owner.name.slice(0, -6).trim() || "Model";
  return !model.assist || phaseOf(base) ? base : numbered(phaseAt(owner), base);
}
function reviewAssistance() {
  const reqs = model.nodes.filter(guidedRequirement);
  const gaps = reqs.filter((n) => !n.specGroup && !children(n.id).length);
  modal(
    "補助モードの確認",
    `<div class="guide">
    <p>パッケージ名の例　02_Requirements_検索</p>
    ${Object.entries(stages)
      .map(
        ([key, [desc, types]]) =>
          `<h4>${key}　${desc}</h4><p>${types.map((t) => typeNames[t]).join("・") || "ビューのみ"}</p>`,
      )
      .join("")}
    <h4>要求と仕様の確認</h4><p>上位要求 → 下位要求 → 仕様の最大 3 層です。上位要求に直接仕様を置くこともできます。同じ階層では下位要求と仕様のどちらかに揃えます。仕様グループには同じ観点の仕様をまとめます。</p>
    <p>ID は短縮名、本文は doc、理由・説明・仕様グループは名前付きコメントとして出力します。仕様も検証可能な requirement として扱います。</p>
    <p>${model.assist ? "仕様または下位要求が未登録　" + gaps.length + " 件" : "補助モードがオフのため、チェック対象はありません。"}</p>${gaps.map((n) => `<div><button class="text" type="button" data-review="${n.id}">${esc(n.shortName + " · " + n.name)}</button></div>`).join("")}
    <p><a href="https://affordd.jp/libraries/usdm-schema/" target="_blank" rel="noopener noreferrer">AFFORDD USDM-Schema</a></p>
    </div>`,
    () => {},
    "閉じる",
  );
  $("#cancel").hidden = true;
  for (const b of dialog.querySelectorAll("[data-review]"))
    b.onclick = () => {
      dialog.close();
      openTab(b.dataset.review);
    };
}
