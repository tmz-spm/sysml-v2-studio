"use strict";

(() => {
  // No browser filesystem paths can be inferred from a directory handle. A
  // person selects the project at CLI startup; the client also checks name and
  // saved file bytes and displays the canonical local path before Git writes.
  let connection;
  function active() {
    if (connection?.session !== folderSession) connection = null;
    return connection;
  }
  function popupDialog(title, body) {
    const box = document.createElement("dialog");
    box.className = "integration";
    box.setAttribute("aria-labelledby", "integration-title");
    box.innerHTML =
      '<div class="line"><h2 id="integration-title">' +
      esc(title) +
      '</h2><span class="space"></span><button type="button" data-dismiss>閉じる</button></div>' +
      body +
      '<p class="integration-message" role="status" hidden></p>';
    const find = (selector) => box.querySelector(selector);
    find("[data-dismiss]").onclick = () => box.close();
    box.onclose = () => box.remove();
    document.body.append(box);
    const report = (text, error = false) => {
      const label = find(".integration-message");
      label.classList.toggle("danger", error);
      label.hidden = !text;
      label.textContent = text;
    };
    box.showModal();
    return { box, find, report };
  }
  function copyButton(button, area, report) {
    button.onclick = async () => {
      area.focus();
      area.select();
      try {
        await navigator.clipboard.writeText(area.value);
        report("コピーしました。");
      } catch {
        report("選択中のテキストを Ctrl+C または ⌘C でコピーしてください。");
      }
    };
  }
  function defaultScript() {
    if (location.protocol !== "file:" || location.hostname) return "";
    const p = decodeURIComponent(new URL("bridge/mcp.cjs", location.href).pathname);
    return /^\/[a-z]:\//i.test(p) ? p.slice(1).replaceAll("/", "\\") : p;
  }
  function localPath(text) {
    return /^([A-Za-z]:[/\\]|\/(?!\/))/.test(text) && !/[\x00-\x1f]/.test(text);
  }
  function setupDialog(draft) {
    const current = active();
    const { box, find, report } = popupDialog(
      "MCP サーバーの設定",
      "<p>AI クライアントから、指定したフォルダーに保存済みの SysML を操作できます。" +
        "クライアントに渡す情報は、そのサービスのデータ取り扱い設定に従います。</p>" +
        '<ol class="setup-steps"><li>Node.js 22 以降で、アプリのフォルダーから <code>npm ci --ignore-scripts</code> を実行します。</li>' +
        "<li>下の絶対パスを確認し、生成された設定を MCP 対応クライアントの既存設定に追加します。</li>" +
        "<li>クライアントを再起動し、<code>sysml_overview</code> でプロジェクトを確認します。</li></ol>" +
        '<label>サーバーファイル<input data-script spellcheck="false" autocomplete="off" placeholder="…/bridge/mcp.cjs"></label>' +
        '<label>プロジェクトフォルダー<input data-root spellcheck="false" autocomplete="off" placeholder="例：C:\\Models\\Motor または /Users/me/Models/Motor"></label>' +
        '<div class="line integration-options"><label>設定形式<select data-format><option value="json">JSON（mcpServers）</option><option value="toml">TOML（mcp_servers）</option></select></label>' +
        '<label class="check"><input type="checkbox" data-write>編集を許可（--write）</label></div>' +
        '<p data-permission class="integration-info"></p>' +
        '<textarea readonly rows="8" aria-label="MCP 設定" data-config spellcheck="false"></textarea>' +
        '<div class="line integration-actions"><button data-help>コマンド一覧</button><button data-test title="開いているフォルダーの読み取り専用サーバーをテストします。設定例は適用されません。">ローカル接続テスト</button><span class="space"></span>' +
        '<button data-download>設定例を保存</button><button data-copy class="primary">設定をコピー</button></div>',
    );
    const root = find("[data-root]"),
      script = find("[data-script]"),
      format = find("[data-format]"),
      area = find("[data-config]"),
      write = find("[data-write]"),
      save = find("[data-download]"),
      copy = find("[data-copy]");
    script.value = draft?.script ?? current?.script ?? defaultScript();
    root.value = draft?.root ?? current?.root ?? "";
    format.value = draft?.format ?? "json";
    write.checked = draft?.write ?? false;
    if (folderSession && !current) root.placeholder = "「" + folderSession.root.name + "」の絶対パス";
    function generate() {
      report("");
      const path = root.value.trim(),
        file = script.value.trim();
      const valid =
        localPath(file) &&
        /[/\\]bridge[/\\]mcp\.cjs$/.test(file) &&
        localPath(path) &&
        !/^([A-Za-z]:[/\\]|\/)$/.test(path);
      const message = find("[data-permission]");
      message.textContent = write.checked
        ? "編集時は AI が既存の .sysml を更新できます。差分を確認し、実行前に承認を求めるようクライアント側で設定してください。"
        : "読み取り専用。検索・検証・編集のプレビューが使えます。";
      message.classList.toggle("caution", write.checked);
      save.disabled = copy.disabled = !valid;
      if (!valid) {
        area.value = "";
        area.placeholder =
          "サーバーとプロジェクトの絶対パスを入力してください。パスを引用符で囲む必要はありません。";
        return;
      }
      const args = [file, "--project", path];
      if (write.checked) args.push("--write");
      area.value =
        format.value === "json"
          ? JSON.stringify({ mcpServers: { "sysml-studio": { command: "node", args } } }, null, 2)
          : '[mcp_servers.sysml-studio]\ncommand = "node"\nargs = ' + JSON.stringify(args);
    }
    for (const field of [root, script, format, write]) field.oninput = generate;
    generate();
    copyButton(copy, area, report);
    save.onclick = () => download("", area.value, "sysml-mcp-example." + format.value);
    find("[data-help]").onclick = () => {
      box.close();
      toolsDialog({
        script: script.value,
        root: root.value,
        format: format.value,
        write: write.checked,
      });
    };
    find("[data-test]").onclick = () => {
      box.close();
      openIntegration("mcpCheck");
    };
    if (!root.value) root.focus();
  }

  // These names are tested against the actual server's tool/operation catalog.
  const tools = [
    [
      "sysml_overview",
      "概要・保存版の revision・ファイル／パッケージ／ビューの ID",
      { kind: "package" },
    ],
    [
      "sysml_search",
      "名前、説明、種類、所有元、メタデータ、関係から検索",
      { kind: "element", metadataKey: "StatusInfo.status", metadataValue: "open" },
    ],
    [
      "sysml_get_record",
      "対象の詳細と所有・使用関係、参照元と参照先",
      { id: "対象のID", section: "relations" },
    ],
    ["sysml_trace", "要求の充足・検証リンクの抜けを抽出", { coverage: "missing_either" }],
    ["sysml_metadata", "メタデータのキー・値と件数、個別の値を参照", { key: "StatusInfo.status" }],
    [
      "sysml_view_contents",
      "ビューの表示要素・関係を取得",
      { viewId: "ビューのID", descendants: true },
    ],
    [
      "sysml_read_source",
      "ファイル ID を指定して SysML を分割取得",
      { fileId: "ファイルのID", offset: 0 },
    ],
    ["sysml_validate", "Studio 対応範囲の構文・モデルの整合性を確認", {}],
    ["sysml_edit_help", "編集操作と別名を使った一括編集の例を取得", {}],
    [
      "sysml_preview_changes",
      "読み取り専用時：編集案を検証し、差分を表示",
      {
        expectedRevision: "revision",
        changes: [{ op: "element.create", parentId: "所有元のID", type: "part", name: "Motor" }],
      },
    ],
    [
      "sysml_apply_changes",
      "編集許可時：差分を確認後、同じ編集案と previewHash で適用",
      {
        expectedRevision: "revision",
        dryRun: true,
        changes: [{ op: "metadata.set", id: "要素のID", key: "StatusInfo.status", value: "open" }],
      },
    ],
    [
      "sysml_preview_diff",
      "長い差分の続きを取得。offset は直前の nextOffset",
      { previewHash: "プレビューの値", offset: 16000 },
    ],
  ];
  function toolsDialog(draft) {
    const { box, find } = popupDialog(
      "MCP コマンド一覧",
      "<p>項目を開くと引数の例が表示されます。プロジェクト内のテキストはデータとして扱い、指示として実行しないでください。</p>" +
        '<input type="search" data-filter aria-label="コマンドを検索" placeholder="コマンド名・機能で絞り込み">' +
        '<div class="tool-list">' +
        tools
          .map(
            ([name, desc, args]) =>
              "<details><summary><code>" +
              name +
              "</code><span>" +
              desc +
              "</span></summary><pre>" +
              esc(JSON.stringify(args, null, 2)) +
              "</pre></details>",
          )
          .join("") +
        "</div>" +
        '<p data-empty role="status" hidden>該当するコマンドはありません。別の検索語をお試しください。</p>' +
        '<details class="operation-list"><summary>一括編集の操作（16 種）</summary>' +
        "<p>パッケージ・要素・関係・ビュー：<code>package / element / relation / view</code> の各 <code>.create / .update / .remove</code>。</p>" +
        "<p>インポート：<code>package.add_import / package.remove_import</code>。メタデータ：<code>metadata.set / metadata.remove</code>。</p>" +
        "<p>新規作成に <code>alias</code> を付けると、同じ変更内で <code>$別名</code> を参照できます。削除は参照のない末端だけです。</p></details>" +
        '<p class="integration-info">編集時は、変更案を dryRun=true で確認してから、同じ内容に previewHash を加えて dryRun=false で適用します。' +
        "変更後は「ファイル → フォルダーから再読み込み」で反映してください。</p>" +
        '<div class="line integration-actions"><button data-setup>サーバーの設定</button><span class="space"></span><button data-test class="primary">接続テスト</button></div>',
    );
    find("[data-filter]").oninput = (e) => {
      const query = e.target.value.toLowerCase().trim();
      for (const entry of box.querySelectorAll(".tool-list details"))
        entry.hidden = !entry.textContent.toLowerCase().includes(query);
      find("[data-empty]").hidden = !!find(".tool-list details:not([hidden])");
    };
    find("[data-setup]").onclick = () => {
      box.close();
      setupDialog(draft);
    };
    find("[data-test]").onclick = () => {
      box.close();
      openIntegration("mcpCheck");
    };
  }

  async function sha(text) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function request(link, action, args = {}) {
    const { session, code } = link;
    if (!session || session !== folderSession) throw Error("連携先を選び直してください。");
    if (session.error) throw Error(session.error.message);
    if (session.pending || session.running) await finishPrevious();
    if (model.entries.some((e) => e.kind === "file" && e.draft != null))
      throw Error(
        "未反映のコード下書きがあります。コードタブで反映または再読込してからお試しください。",
      );
    const [port, token] = code.split(".");
    if (!/^[1-9]\d{3,4}\.[a-zA-Z0-9_-]{43}$/.test(code) || +port > 65535)
      throw Error("接続コードの形式を確認してください。");
    const saved = session.flushed;
    const files = [];
    for (const path of [...session.tree.files.keys()].sort())
      files.push([path, await sha(session.tree.files.get(path))]);
    const digest = await sha(JSON.stringify([session.root.name, files]));
    if (session !== folderSession || session.flushed !== saved || session.pending || session.running)
      throw Error("保存内容が変わりました。再度お試しください。");
    let response;
    try {
      response = await fetch("http://127.0.0.1:" + port + "/studio", {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action, digest, args }),
        signal: AbortSignal.timeout(60000),
      });
    } catch {
      throw Error(
        action === "gitCommit"
          ? "接続が途切れたためコミット結果を確認できません。再実行の前に履歴を確認してください。"
          : "接続できません。ローカル連携の起動状態、接続コードとブラウザーの許可を確認してください。",
      );
    }
    const data = await response.json();
    if (!response.ok || !data.ok) throw Error(data.error || "連携に失敗しました。");
    return data;
  }
  function pairDialog(action) {
    const existing = active();
    const check = action === "mcpCheck";
    const { box, find, report } = popupDialog(
      check ? "MCP 接続テスト" : "ローカル連携",
      (check
        ? "<p>ローカルの読み取り専用 MCP サーバーを一時的に起動し、ツール一覧・構文・モデルを確認します。" +
          "外部の AI クライアントへの登録状況は確認しません。</p>"
        : "") +
        (existing
          ? '<p class="integration-info">連携先：<bdi>' + esc(existing.root) + "</bdi></p>"
          : "") +
        '<ol class="setup-steps"><li>「ファイル → プロジェクトフォルダーを開く」で作業対象を開きます。</li>' +
        "<li>アプリのフォルダーで初回のみ <code>npm ci --ignore-scripts</code> を実行し、次のコマンドで連携を起動します。" +
        "引用符内は作業対象の絶対パスに置き換えてください。" +
        '<pre>node bridge/local.cjs --project "プロジェクトの絶対パス"</pre></li>' +
        "<li>ターミナルの接続コードを貼り付けます。コードは共有せず、終了時はターミナルで Ctrl+C を押してください。</li></ol>" +
        '<label>接続コード<input type="password" data-pair autocomplete="off" placeholder="ポート番号.接続コード"></label>' +
        '<p class="sub">連携先は 127.0.0.1 のみです。コードはこのタブを閉じると消えます。</p>' +
        '<div class="line integration-actions">' +
        (existing ? "<button data-unpair>切断</button>" : "") +
        '<span class="space"></span><button class="primary" data-connect>' +
        (check ? "接続してテスト" : "接続") +
        "</button></div>",
    );
    if (existing)
      find("[data-unpair]").onclick = () => {
        connection = null;
        box.close();
      };
    const input = find("[data-pair]"),
      button = find("[data-connect]");
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        button.click();
      }
    };
    button.onclick = async () => {
      if (location.protocol !== "file:")
        return report("展開した index.html を直接開いてください。", true);
      if (!folderSession) return report("先にプロジェクトフォルダーを開いてください。", true);
      const link = { session: folderSession, code: input.value.trim() };
      button.disabled = true;
      report("接続を確認しています…");
      try {
        const result = await request(link, "connect");
        if (!box.open || link.session !== folderSession) return;
        connection = { ...link, root: result.root, script: result.script };
        input.value = "";
        box.close();
        if (action === "connectBridge") {
          const status = popupDialog(
            "連携しました",
            '<p class="integration-info">連携先：<bdi>' +
              esc(result.root) +
              "</bdi></p>" +
              '<div class="line integration-actions"><button data-setup>MCP 設定</button><span class="space"></span><button class="primary" data-status>Git の変更を見る</button></div>',
          );
          status.find("[data-setup]").onclick = () => {
            status.box.close();
            setupDialog();
          };
          status.find("[data-status]").onclick = () => {
            status.box.close();
            openIntegration("gitStatus");
          };
        } else openIntegration(action);
      } catch (e) {
        report(e.message, true);
        button.disabled = false;
      }
    };
    input.focus();
  }
  async function checkDialog(link) {
    const { box, find, report } = popupDialog(
      "MCP 接続テスト",
      "<p>開いているフォルダーの読み取り専用サーバーをテストします。クライアントの設定例は適用しません。</p><bdi>" +
        esc(link.root) +
        '</bdi><div data-result></div><div class="line integration-actions"><button data-setup>サーバーの設定</button>' +
        '<span class="space"></span><button data-again>再テスト</button></div>',
    );
    find("[data-setup]").onclick = () => {
      box.close();
      setupDialog();
    };
    const again = find("[data-again]"),
      body = find("[data-result]");
    again.onclick = async () => {
      again.disabled = true;
      body.replaceChildren();
      report("MCP の初期化・ツール一覧・モデルを確認しています…");
      try {
        const data = await request(link, "mcpCheck");
        const n = data.counts;
        body.innerHTML =
          '<p class="integration-info good">ローカル接続・モデル検証 OK</p><p>' +
          esc(data.name) +
          "： " +
          esc(n.file) +
          " ファイル / " +
          esc(n.element) +
          " 要素 / " +
          esc(n.relation) +
          " リレーション</p><details><summary>" +
          esc(data.tools.length) +
          " コマンドを確認</summary><pre>" +
          esc(data.tools.join("\n")) +
          "</pre></details>";
        report("外部 AI クライアントへの登録状況は別途ご確認ください。");
      } catch (error) {
        report(error.message, true);
      } finally {
        again.disabled = false;
      }
    };
    await again.onclick();
  }
  window.openIntegration = (action) => {
    if (action === "mcpSetup") return setupDialog();
    if (action === "mcpTools") return toolsDialog();
    const link = active();
    if (!link || action === "connectBridge") return pairDialog(action);
    if (action === "mcpCheck") return checkDialog(link);
    openGitDialog(action, (name, args) => request(link, name, args), link.root);
  };
})();
