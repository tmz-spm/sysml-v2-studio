(function () {
  "use strict";

  const modes = {
    gitStatus: "変更一覧",
    gitCommit: "コミット",
    gitLog: "履歴",
  };
  const states = {
    A: "追加",
    M: "変更",
    D: "削除",
    U: "競合",
    "?": "未追跡",
    "!": "操作不可",
  };
  const FILE_PAGE = 50,
    DIFF_PAGE = 400,
    MAX_PATHS = 100,
    MAX_MESSAGE_BYTES = 16384;
  let activeDialog;

  // Render filenames, source text and Git output as text, including potentially misleading controls.
  function visible(value) {
    return String(value ?? "").replace(
      /[\x00-\x08\x0b-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    );
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = visible(text);
    return node;
  }
  function button(text, action, className = "") {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function pathText(path) {
    const code = el("code", "git-path", path);
    code.dir = "ltr";
    return code;
  }
  function pager(total, page, pageSize, selectPage) {
    const start = page * pageSize;
    const nav = el("div", "git-controls git-pager");
    const prev = button("前へ", () => selectPage(page - 1));
    const next = button("次へ", () => selectPage(page + 1));
    prev.disabled = page === 0;
    next.disabled = start + pageSize >= total;
    nav.append(
      prev,
      el("span", "", start + 1 + "–" + Math.min(start + pageSize, total) + " / " + total),
      next,
    );
    return nav;
  }
  function diffClass(line, hunk) {
    if (!hunk && /^(diff --git |index |(?:old|new|deleted) (?:file )?mode |--- |\+\+\+ |# )/.test(line))
      return "git-diff-meta";
    if (line.startsWith("@@")) return "git-diff-hunk";
    if (line.startsWith("+")) return "git-diff-add";
    if (line.startsWith("-")) return "git-diff-del";
    return "";
  }

  window.openGitDialog = function (action, request, root) {
    if (
      !Object.hasOwn(modes, action) ||
      typeof request !== "function" ||
      typeof root !== "string" ||
      !root
    )
      return;
    if (activeDialog) return activeDialog;

    const dialog = el("dialog", "studio-git-dialog");
    dialog.setAttribute("aria-labelledby", "studio-git-title");
    const banner = el("div", "git-header");
    const heading = el("h2", "", "Git / " + modes[action]);
    heading.id = "studio-git-title";
    const close = button("閉じる", () => {
      if (!committing) dialog.close();
    });
    banner.append(heading, close);
    const rootInfo = el("div", "git-project");
    rootInfo.append(el("b", "", "プロジェクト"), pathText(root));
    const scope = el("details", "git-scope");
    scope.append(
      el("summary", "", "Git の対象: .sysml とプロジェクト直下の規約ファイル"),
      el(
        "p",
        "",
        "このプロジェクトフォルダー内の、ディスクに保存された内容が対象です。他のファイル、Git で無視される未追跡ファイル、管理用フォルダー（.git / .svn / .hg / node_modules）は対象外です。リモートへの送信は行いません。",
      ),
    );

    const controls = el("div", "git-controls git-modes");
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Git 操作");
    const modeButtons = new Map(
      Object.entries(modes).map(([action, label]) => [action, button(label, () => selectMode(action))]),
    );
    const refresh = button("再取得", () => load());
    controls.append(...modeButtons.values(), refresh);

    const feedback = el("p", "git-feedback");
    feedback.setAttribute("role", "status");
    const success = el("p", "git-success");
    success.setAttribute("role", "status");
    success.hidden = true;
    const error = el("p", "git-error");
    error.setAttribute("role", "alert");
    error.hidden = true;
    const body = el("div", "git-body");
    dialog.append(banner, rootInfo, scope, controls, feedback, success, error, body);

    let mode = action,
      status = null,
      statusEpoch = 0,
      diffEpoch = 0,
      committing = false,
      closed = false;
    let proceeding = null;
    let selected = new Set(),
      message = "",
      fileQuery = "",
      filePage = 0;
    let historyLimit = 20;
    let diffPath = null;
    const updateFeedback = (text = "") => {
      feedback.textContent = text;
      feedback.hidden = !text;
    };
    function showError(value) {
      error.textContent = visible(value || "");
      error.hidden = !value;
    }
    function syncControls() {
      close.disabled = committing;
      refresh.disabled = committing || !!proceeding;
      for (const [action, b] of modeButtons) {
        b.disabled = committing || !!proceeding;
        b.setAttribute("aria-pressed", String(mode === action));
      }
    }
    async function ask(action, args = {}) {
      const response = await request(action, args);
      if (response?.ok !== true) throw Error(response?.error || "Git の結果を取得できませんでした。");
      return response;
    }
    function stamp() {
      return new Intl.DateTimeFormat("ja-JP", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
    }
    async function load() {
      if (committing || proceeding || closed) return;
      const epoch = ++statusEpoch;
      ++diffEpoch;
      diffPath = null;
      status = null;
      selected = new Set();
      showError("");
      updateFeedback("Git " + modes[mode] + "を取得中…");
      body.replaceChildren();
      const requested = mode === "gitLog" ? "gitLog" : "gitStatus";
      try {
        const result = await ask(requested, requested === "gitLog" ? { limit: historyLimit } : {});
        if (closed || epoch !== statusEpoch) return;
        if (requested === "gitStatus") {
          status = result;
          renderFiles();
        } else renderHistory(result.commits);
        updateFeedback("取得時刻 " + stamp());
      } catch (err) {
        if (closed || epoch !== statusEpoch) return;
        status = null;
        body.replaceChildren();
        showError(err?.message || "Git の情報を取得できませんでした。");
        updateFeedback("再取得できます。");
      }
    }
    function selectMode(action) {
      if (mode === action || committing || proceeding) return;
      mode = action;
      heading.textContent = "Git / " + modes[mode];
      heading.focus();
      syncControls();
      load();
    }
    function renderHistory(commits) {
      const options = el("label", "git-controls", "表示件数");
      const select = el("select");
      for (const value of [20, 50, 100]) {
        const option = el("option", "", value);
        option.value = value;
        select.append(option);
      }
      select.value = historyLimit;
      select.addEventListener("change", () => {
        historyLimit = Number(select.value);
        load();
      });
      options.append(select);
      body.replaceChildren(options);
      if (!commits.length) {
        body.append(el("p", "git-empty", "対象ファイルのコミット履歴がありません。"));
        return;
      }
      const log = el("ol", "git-history");
      for (const commit of commits) {
        const item = el("li");
        const subject = el("p", "git-subject", commit.subject || "（件名なし）");
        const details = el("p", "git-history-meta");
        const hash = pathText(commit.shortHash || commit.hash);
        hash.title = visible(commit.hash);
        const time = el("time", "", commit.date);
        time.dateTime = commit.date;
        const author = el("bdi", "", commit.author);
        details.append(hash, author, time);
        item.append(subject, details);
        log.append(item);
      }
      body.append(log);
    }
    function renderFiles() {
      if (!status) return;
      const commitMode = mode === "gitCommit";
      const holder = el("div", "git-status");
      const branch = !status.branch
        ? status.head
          ? "ブランチ未選択（detached HEAD）"
          : "不明"
        : status.branch + (status.head ? "" : "（初回コミット前）");
      const branchLine = el("div", "git-controls git-branch");
      branchLine.append(el("b", "", "ブランチ"), el("bdi", "", branch));
      if (status.head) {
        const short = pathText(status.head.slice(0, 12));
        short.title = visible(status.head);
        branchLine.append(short);
      }
      const summary = el(
        "p",
        "git-file-summary",
        "変更 " +
          status.files.length +
          " 件 / ステージ済み " +
          status.files.filter((row) => row.staged).length +
          " 件",
      );
      holder.append(branchLine, summary);
      if (!status.canCommit && status.commitBlockedReason)
        holder.append(el("p", "git-note", status.commitBlockedReason));

      const diff = el("div", "git-diff");
      if (!status.files.length) {
        holder.append(el("p", "git-empty", "対象ファイルに変更はありません。"));
        body.replaceChildren(holder);
        return;
      }

      const filter = el("input");
      filter.type = "search";
      filter.placeholder = "ファイル名・パスで絞り込み";
      filter.setAttribute("aria-label", "ファイル名・パスで絞り込み");
      filter.value = fileQuery;
      const files = el("div", "git-file-list");
      holder.append(filter, files, diff);
      let syncCompose = () => {};
      if (commitMode && status.canCommit) {
        const compose = el("div", "git-compose");
        const count = el("p");
        count.setAttribute("role", "status");
        const messageLabel = el("label", "", "コミットメッセージ");
        const input = el("textarea");
        input.rows = 3;
        input.value = message;
        input.setAttribute("aria-describedby", "git-commit-constraints");
        messageLabel.append(input);
        const constraints = el(
          "p",
          "git-note",
          "1〜100 件を選択できます。メッセージは UTF-8 で 16 KiB までです。",
        );
        constraints.id = "git-commit-constraints";
        const advance = button(
          "内容を確認",
          () => {
            if (!status?.canCommit || advance.disabled || committing || proceeding) return;
            ++diffEpoch;
            diffPath = null;
            proceeding = { paths: [...selected], message: input.value, snapshot: status.snapshot };
            renderConfirmation();
          },
          "primary",
        );
        syncCompose = () => {
          const oversized = new Blob([input.value]).size > MAX_MESSAGE_BYTES;
          count.textContent =
            "選択中 " +
            selected.size +
            " / " +
            MAX_PATHS +
            " 件" +
            (oversized ? "。メッセージが 16 KiB を超えています。" : "");
          advance.disabled =
            selected.size === 0 ||
            !input.value.trim() ||
            oversized ||
            input.value.includes("\0") ||
            typeof status.snapshot !== "string";
          for (const checkbox of files.querySelectorAll("input[data-eligible]"))
            checkbox.disabled = !checkbox.checked && selected.size >= MAX_PATHS;
        };
        input.addEventListener("input", () => {
          message = input.value;
          syncCompose();
        });
        compose.append(count, messageLabel, constraints, advance);
        holder.append(compose);
      }

      function paintFiles() {
        const filtered = status.files.filter((row) =>
          row.path.toLowerCase().includes(fileQuery.toLowerCase()),
        );
        filePage = Math.max(0, Math.min(filePage, Math.ceil(filtered.length / FILE_PAGE) - 1));
        files.replaceChildren();
        if (!filtered.length) {
          files.append(el("p", "git-empty", "一致するファイルがありません。"));
          return;
        }
        const scroll = el("div", "git-table-scroll");
        const table = el("table");
        const thead = el("thead"),
          header = el("tr"),
          tbody = el("tbody");
        for (const text of [
          ...(commitMode ? ["選択"] : []),
          "ファイル",
          "ステージ",
          "作業ツリー",
          "差分",
        ]) {
          const th = el("th", "", text);
          th.scope = "col";
          header.append(th);
        }
        thead.append(header);
        table.append(thead, tbody);
        for (const row of filtered.slice(filePage * FILE_PAGE, (filePage + 1) * FILE_PAGE)) {
          const entry = el("tr");
          const reason =
            row.blockedReason ||
            (row.staged
              ? "ステージ済みの変更を保持するため選択できません。"
              : !row.canCommit
                ? "選択できる未ステージの変更がありません。"
                : "");
          if (commitMode) {
            const cell = el("td");
            const checkbox = el("input");
            checkbox.type = "checkbox";
            checkbox.setAttribute("aria-label", "コミットに含める: " + visible(row.path));
            checkbox.checked = selected.has(row.path);
            checkbox.disabled = !(
              status.canCommit &&
              row.canCommit &&
              !row.staged &&
              !row.blockedReason
            );
            if (!checkbox.disabled) checkbox.dataset.eligible = "";
            checkbox.addEventListener("change", () => {
              if (checkbox.disabled || !status?.canCommit || !row.canCommit || committing || proceeding)
                return;
              if (checkbox.checked && selected.size < MAX_PATHS) selected.add(row.path);
              else if (!checkbox.checked) selected.delete(row.path);
              checkbox.checked = selected.has(row.path);
              syncCompose();
            });
            cell.append(checkbox);
            entry.append(cell);
          }
          const name = el("th");
          name.scope = "row";
          name.append(pathText(row.path));
          if (reason) name.append(el("span", "git-reason", reason));
          const inspect = el("td");
          const inspectButton = button("表示", () => loadDiff(row, diff));
          inspectButton.setAttribute("aria-label", "差分を表示: " + visible(row.path));
          inspectButton.setAttribute("aria-pressed", String(diffPath === row.path));
          inspectButton.dataset.gitDiff = row.path;
          inspectButton.disabled = !!row.blockedReason;
          inspect.append(inspectButton);
          entry.append(
            name,
            el("td", "", states[row.index] || "—"),
            el("td", "", states[row.worktree] || "—"),
            inspect,
          );
          tbody.append(entry);
        }
        scroll.append(table);
        files.append(scroll);
        if (filtered.length > FILE_PAGE)
          files.append(
            pager(filtered.length, filePage, FILE_PAGE, (p) => {
              filePage = p;
              paintFiles();
              filter.focus();
            }),
          );
        syncCompose();
      }
      filter.addEventListener("input", () => {
        fileQuery = filter.value;
        filePage = 0;
        paintFiles();
      });
      paintFiles();
      syncCompose();
      body.replaceChildren(holder);
    }
    async function loadDiff(row, target) {
      if (committing || proceeding || !status || row.blockedReason) return;
      diffPath = row.path;
      for (const inspect of body.querySelectorAll("[data-git-diff]"))
        inspect.setAttribute("aria-pressed", String(inspect.dataset.gitDiff === row.path));
      const epoch = ++diffEpoch;
      const label = el("h3", "git-diff-title", "差分");
      label.tabIndex = -1;
      label.append(pathText(row.path));
      const closeDiff = button("差分を閉じる", () => {
        ++diffEpoch;
        diffPath = null;
        target.replaceChildren();
        for (const inspect of body.querySelectorAll("[data-git-diff]")) {
          inspect.setAttribute("aria-pressed", "false");
          if (inspect.dataset.gitDiff === row.path) inspect.focus();
        }
      });
      const panel = el("div");
      const loading = el("p", "", "差分を取得中…");
      loading.setAttribute("role", "status");
      panel.append(loading);
      target.replaceChildren(label, closeDiff, panel);
      label.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: "nearest" });
      try {
        const result = await ask("gitDiff", { paths: [row.path] });
        if (closed || epoch !== diffEpoch) return;
        const patch = result.diff ? result.diff.replace(/\n$/, "").split("\n") : [];
        function show(page) {
          panel.replaceChildren();
          if (result.truncated)
            panel.append(el("p", "git-note", "差分が表示上限を超えたため、一部を省略しています。"));
          if (!patch.length) {
            panel.append(el("p", "git-empty", "表示できる内容の差分がありません。"));
            return;
          }
          const pre = el("pre", "git-patch");
          pre.tabIndex = 0;
          pre.setAttribute("aria-label", "変更内容");
          const start = page * DIFF_PAGE;
          let hunk = false;
          for (let i = start - 1; i >= 0; i--) {
            if (patch[i].startsWith("@@")) {
              hunk = true;
              break;
            }
            if (/^(?:diff --git |# )/.test(patch[i])) break;
          }
          for (const line of patch.slice(start, start + DIFF_PAGE)) {
            if (/^(?:diff --git |# )/.test(line)) hunk = false;
            if (line.startsWith("@@")) hunk = true;
            pre.append(el("span", "git-diff-line " + diffClass(line, hunk), line + "\n"));
          }
          panel.append(pre);
          if (patch.length > DIFF_PAGE)
            panel.append(
              pager(patch.length, page, DIFF_PAGE, (p) => {
                show(p);
                panel.querySelector("pre").focus();
              }),
            );
        }
        show(0);
        if (document.activeElement === label) target.scrollIntoView?.({ block: "nearest" });
      } catch (err) {
        if (closed || epoch !== diffEpoch) return;
        const problem = el("p", "git-error", err?.message || "差分を取得できませんでした。");
        problem.setAttribute("role", "alert");
        panel.replaceChildren(problem);
      }
    }
    function renderConfirmation() {
      const confirm = el("div", "git-confirm");
      const title = el("h3", "", "ローカルコミットの確認");
      const branch = el("p");
      branch.append("ブランチ: ", pathText(status.branch));
      const text = el(
        "p",
        "",
        "次の " +
          proceeding.paths.length +
          " 件の変更をコミットします。選択外のファイルと既存のステージ内容は保持されます。",
      );
      const list = el("ol", "git-confirm-paths");
      for (const path of proceeding.paths) {
        const li = el("li");
        li.append(pathText(path));
        list.append(li);
      }
      const note = el("pre", "git-commit-message", proceeding.message);
      const back = button("選択に戻る", () => {
        if (committing) return;
        proceeding = null;
        syncControls();
        renderFiles();
        body.querySelector("textarea")?.focus();
      });
      const apply = button("ローカルコミットを作成", () => submit(back, apply), "primary");
      const footer = el("div", "git-controls");
      footer.append(back, apply);
      confirm.append(title, branch, text, list, el("b", "", "コミットメッセージ"), note, footer);
      body.replaceChildren(confirm);
      syncControls();
      back.focus();
    }
    async function submit(back, apply) {
      if (committing || !proceeding || !status?.canCommit || closed) return;
      const args = proceeding;
      committing = true;
      back.disabled = apply.disabled = true;
      syncControls();
      showError("");
      success.hidden = true;
      updateFeedback("ローカルコミットを作成中…");
      try {
        const result = await ask("gitCommit", args);
        success.textContent = visible(
          "コミット " +
            (result.shortHash || result.hash) +
            " を作成しました（" +
            args.paths.length +
            " 件）。",
        );
        success.hidden = false;
        if (result.indexWarning) showError(result.indexWarning);
      } catch (err) {
        showError(err?.message || "コミットの結果を確認できませんでした。");
      } finally {
        committing = false;
        proceeding = null;
        status = null;
        selected.clear();
        if (!success.hidden) message = "";
        syncControls();
        body.replaceChildren();
        updateFeedback("変更一覧を再取得して、現在の状態を確認してください。");
        refresh.focus();
      }
    }
    dialog.addEventListener("cancel", (event) => {
      if (committing) event.preventDefault();
    });
    dialog.addEventListener("close", () => {
      closed = true;
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });
    activeDialog = dialog;
    heading.tabIndex = -1;
    document.body.append(dialog);
    try {
      dialog.showModal();
    } catch (err) {
      activeDialog = null;
      dialog.remove();
      throw err;
    }
    heading.focus();
    syncControls();
    load();
    return dialog;
  };
})();
