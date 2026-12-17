"use strict";

const conventionName = (name) => name + "_Conventions.md";
const isConventions = (id) => entry(id)?.kind === "conventions";
const conventionFile = (project) =>
  project.entries.find((e) => e.kind === "conventions");
function addConventions(project) {
  const file = {
    id: uid(),
    kind: "conventions",
    parent: project.entries[0].id,
    name: conventionName(project.name),
  };
  project.entries.push(file);
  return file;
}

// Each preset uses these names for a specific purpose. Keep the file and package
// paths themselves in the model, including any renamed or user-added packages.
const scopePurposes = new Map(
  Object.entries({
    Project:
      "1 ファイルで背景・要求・動作・設計・検証を分け、横断ビューで追跡する。",
    model:
      "最小構成の起点。必要な工程のパッケージをこのファイルに追加して分ける。",
    Requirements:
      "利用者の目的とシステムが満たす要求を分け、各要求を検証可能な仕様まで分解する。",
    Specification: "外部から観測できるシナリオ、業務規則、期待動作を記述する。",
    Design: "実現する部品、責務、処理、データと接続を定義する。",
    Verification:
      "検証手順と合格条件を記載し、検証する要求・仕様を直接参照する。",
    Views: "工程横断の表示対象を定義する。実体は元の工程に置いたまま参照する。",
    Stakeholders: "利用者、運用者、外部組織とそれぞれの目的を整理する。",
    SystemContext: "対象システムの境界、外部システム、入出力を整理する。",
    StakeholderRequirements:
      "関係者が望む成果とその理由を、利用者の言葉で記述する。",
    SystemRequirements:
      "対象システムに割り当てた責務と、観測可能な受入条件を定める。",
    FunctionalRequirements:
      "機能ごとに入力・処理結果・異常時の振る舞いを要求へ分解する。",
    QualityRequirements: "性能、信頼性などの測定条件、単位、境界値を明記する。",
    UseCases: "利用者の目的、開始条件、基本経路と代替経路をまとめる。",
    Rules: "判定の条件、優先順位、例外と結果をまとめる。",
    Structure: "構成部品と各部品の責務、所有境界と接続点を定義する。",
    Data: "受け渡す情報の型、属性、単位と多重度を定義する。",
    VerificationCases:
      "前提、手順、期待結果をケース単位に分け、verify で要求に結ぶ。",
    AccountSpecification: "アカウント登録、認証、権限と失敗時の動作を定める。",
    SearchSpecification: "検索条件、並べ替え、該当なしの動作を定める。",
    PaymentSpecification: "決済の成立条件、失敗、取り消しの動作を定める。",
    SystemSpecification:
      "システム全体のユースケースと機能をまたぐ動作を定める。",
    SystemArchitecture: "主要な構成要素とその責務、処理の割り当てを定義する。",
    SystemInterfaces: "システム境界のポート、交換する項目と接続先を定義する。",
    GameObjectives: "体験の目的、想定プレイヤーと達成したい成果を記述する。",
    GameCycle: "開始、進行、終了、再開までの状態と操作の順序を定める。",
    GameEntities: "登場する対象、保持する状態と交換する情報を定義する。",
    CombatRules: "ゲーム内の判定条件、処理の順序と結果を記述する。",
    VictoryConditions: "勝敗判定、引き分け、終了条件の優先順位を定める。",
    ProgressionRules: "進行度、解放条件と到達時の変化を定める。",
    StandardMode: "標準モードの参加条件、進行と終了を定める。",
    DeathmatchMode: "対戦モード固有の得点規則、時間制限と終了判定を定める。",
    CombatRequirements: "ゲーム内の操作と結果に関する要求を定める。",
    NetworkRequirements: "同期、遅延、切断時の復旧に関する要求を定める。",
    UIRequirements: "画面表示、操作、フィードバックに関する要求を定める。",
    PartDefinitions:
      "各案が共有する部品の定義を置く。個別案の構成には usage を置く。",
    InterfaceDefinitions: "案をまたいで共通のポート定義と交換項目を置く。",
    EvaluationCriteria: "比較する指標、単位、評価の前提を定義する。",
    MaterialProperties: "各案に共通の材料特性、値の型と単位を定義する。",
    DesignA: "設計案 A の構成と評価値を置き、共通定義を参照する。",
    DesignB: "設計案 B の構成と評価値を置き、共通定義を参照する。",
    TradeStudy: "同じ評価軸で案を比較し、採否と根拠を記録する。",
    背景: "開発の目的、関係者と利用環境、対象システムの境界を整理する。",
    要求: "上位要求を理由と対にして書き、下位要求と具体的な仕様に分解する。",
    動作: "利用者が観測するシナリオ、規則、状態と処理の順序を記述する。",
    設計: "仕様を実現する構成、処理、ポートとデータを定義する。",
    検証: "検証ケースの条件と手順、期待結果をまとめ、要求に結ぶ。",
    一覧: "対象を参照する横断ビューを置く。要求、実現部品、検証を一緒に表示する。",
  }),
);
function conventionScope(project) {
  const all = new Map(
    [...project.entries, ...project.nodes].map((e) => [e.id, e]),
  );
  const path = (n) => {
    const files = [],
      members = [];
    for (let p = n; p?.parent; p = all.get(p.parent)) {
      const names =
        p.kind === "file" || p.kind === "directory" ? files : members;
      names.unshift(p.name);
    }
    return [files.join("/"), ...members].join(" → ");
  };
  const rows = [];
  for (const e of project.entries) {
    if (!e.parent || e.kind === "conventions") continue;
    const key = e.name.replace(/\.sysml$/, "").replace(/^\d+_[A-Za-z]+_/, "");
    const phase = phaseOf(e.name);
    const sub =
      /^([AB])_(Requirements|Specification|Architecture|Verification)$/.exec(
        key,
      );
    let purpose = scopePurposes.get(key);
    if (sub)
      purpose =
        "サブシステム " +
        sub[1] +
        " の担当範囲。" +
        scopePurposes.get(
          sub[2] === "Architecture" ? "SystemArchitecture" : sub[2],
        );
    if (key === "Behavior")
      purpose =
        phase === "Design"
          ? "実現側の処理の分担と実行順序を定義する。"
          : "期待する動作と状態変化を外部から観測できる形で書く。";
    if (e.kind === "directory") {
      if (project.entries.some((n) => n.parent === e.id)) continue;
      purpose =
        "追加先（現在は空）。" +
        (key === "Libraries"
          ? "共有する型と定義を置く。"
          : key === "Views"
            ? "横断ビューを置く。"
            : /Integration/.test(key)
              ? "結合時の相互作用と確認項目を置く。"
              : stages[inferredPhase(path(e))][0] + "を扱う。");
    } else if (e.kind === "file") {
      const stage = inferredPhase(path(e));
      purpose ??= stages[stage][0] + "を扱う。";
      if (
        !project.entries.some((p) => p.kind === "package" && p.parent === e.id)
      ) {
        const base = e.name.slice(0, -6);
        purpose +=
          " 未作成の初期パッケージ候補は " +
          (phaseOf(base) ? base : numbered(stage, base)) +
          "。";
      }
    } else if (e.kind === "view") {
      if (e.targets) {
        const targets = e.targets.map((id) =>
          all.has(id) ? path(all.get(id)) || project.name : "未解決の参照",
        );
        purpose = targets.length
          ? "表示対象は " + targets.join("、") + "。"
          : "表示対象は未指定。";
      } else
        purpose =
          "所有範囲を表示する" + (e.automatic ? "自動" : "手動") + "ビュー。";
    } else if (!phase)
      purpose = "自由名。補助対象外。用途はプロジェクトの指示に従う。";
    else purpose ??= stages[phase][0] + "を扱う。";
    rows.push([path(e), kinds[e.kind][2], purpose]);
  }
  return rows;
}

// The starter describes structure only. Never put a copy of the Markdown in
// itself or embed model contents, original source code, drafts or user notes.
function conventionStarter(project) {
  const ids = new Map(project.entries.map((e, i) => [e.id, "p" + i]));
  const entries = project.entries.map((e) => {
    const item = {
      id: ids.get(e.id),
      kind: e.kind,
      name: e.name,
      parent: ids.get(e.parent) || "",
    };
    if (e.kind === "view" && e.targets)
      item.targets = e.targets.filter((t) => ids.has(t)).map((t) => ids.get(t));
    for (const k of [
      "automatic",
      "ownershipLines",
      "lines",
      "layers",
      "customName",
    ])
      if (typeof e[k] === "boolean") item[k] = e[k];
    return item;
  });
  return { name: project.name, assist: true, entries, nodes: [], edges: [] };
}
function conventionExample() {
  const entries = [
    { id: "root", kind: "directory", name: "検索の作例", parent: "" },
    { id: "f", kind: "file", name: "Search.sysml", parent: "root" },
    { id: "req", kind: "package", name: "02_Requirements_検索", parent: "f" },
    { id: "design", kind: "package", name: "04_Design_検索", parent: "f" },
    { id: "test", kind: "package", name: "05_Verification_検索", parent: "f" },
    { id: "views", kind: "package", name: "06_Views_確認", parent: "f" },
    {
      id: "overview",
      kind: "view",
      name: "検索の追跡",
      parent: "views",
      targets: ["req", "design", "test"],
      ownershipLines: true,
      lines: true,
    },
  ];
  function usage(id, parent, type, name, doc, x, fields = {}) {
    return {
      id,
      parent,
      type,
      name,
      role: "usage",
      doc,
      shortName: "",
      definition: "",
      multiplicity: "",
      comment: "",
      x,
      y: 0,
      ...fields,
    };
  }
  const nodes = [
    usage(
      "r",
      "req",
      "requirement",
      "検索",
      "利用者が件名からメールを探せる。",
      350,
      {
        shortName: "R01",
        reason: "問い合わせへの返信に必要なメールを探すため。",
      },
    ),
    usage(
      "s",
      "r",
      "requirement",
      "一致なし",
      "件名の一致がゼロなら「該当なし」と表示する。",
      350,
      {
        shortName: "R01-S01",
        specGroup: "結果表示",
        explanation: "検索対象は受信済みメールとする。",
      },
    ),
    usage("ui", "design", "part", "検索画面", "検索結果を表示する。", 0),
    usage(
      "v",
      "test",
      "verification",
      "結果表示試験",
      "既知の件名を検索して対象のメールが出ること、存在しない件名では「該当なし」が出ることを確認する。",
      700,
    ),
  ];
  const edges = ["r", "s"].flatMap((to) => [
    { id: "sat_" + to, type: "satisfy", from: "ui", to },
    { id: "ver_" + to, type: "verify", from: "v", to },
  ]);
  return { name: entries[0].name, assist: true, entries, nodes, edges };
}
function conventionSources(project) {
  return withProject(project, () =>
    byKind("file")
      .map((f) => {
        const path = ancestry(f)
          .slice(1)
          .map((n) => n.name)
          .join("/");
        const code = sysml(f).trim();
        return (
          path +
          "\n\n```sysml\n" +
          (code || "// 必要な工程のパッケージをここに追加する。") +
          "\n```"
        );
      })
      .join("\n\n"),
  );
}
function conventionTable(rows) {
  const cell = (s) =>
    String(s)
      .replaceAll("|", "&#124;")
      .replace(/[\r\n]/g, " ");
  return [rows[0], rows[0].map(() => "---"), ...rows.slice(1)]
    .map((row) => "| " + row.map(cell).join(" | ") + " |")
    .join("\n");
}
function generateConventions(project) {
  const lines = ["# " + project.name + " 記述規約"];
  function section(title, content) {
    lines.push("## " + title);
    if (project.assist)
      lines.push(typeof content === "function" ? content() : content);
  }
  section(
    "AIへの作成指示",
    `「${project.name}」をプロジェクトのルートとし、下表の相対パスにある .sysml ファイルを UTF-8 で直接作成・編集する。既存の .sysml を先に読み、変更に関係するファイルだけを書き換える。各ファイルに保存するのは SysML v2 のソース本文のみ。ディレクトリは実際のフォルダーとして作り、パッケージとビューは .sysml 内に宣言する。記述規約はルート直下の ${conventionName(project.name)} に保持する。

新規作成は下の「プロジェクトの雛形」を使う。既存モデルでは名前・短縮名・要素・ビュー・他ファイルからの参照を維持する。変更した名前への参照は同時に更新する。未確定の数値、理由、合否を推測しない。ファイルを直接操作できない場合は相対パスごとに完全な SysML 本文を提示する。ファイルに Markdown の囲みやパスの見出しを含めない。`,
  );
  section(
    "ファイルの保存と再読み込み",
    `- 新規作成で「フォルダーに自動保存」を選んだ場合は親フォルダーを指定する。既存のモデルは「ファイル → プロジェクトフォルダーを開く」で .sysml 群を含むルートを選ぶ。サブフォルダーを含めて一緒に読み込まれる。
- GUI の変更は対応する .sysml に、記述規約の変更は .md に自動保存される。「ブラウザー内のみ」と表示されている場合は「ファイル → フォルダーに保存」で保存先を選択する。図の座標、パネル配置、補助モードの設定はブラウザー側で管理する。
- コードタブの入力は下書きでもファイルに保存される。簡易チェック後に「モデルに反映」を押して図とモデル表を更新する。外部編集では変更したファイルをすべて保存し、Studio で「ファイル → フォルダーから再読み込み」を実行する。
- 同じファイルの同時編集を避ける。外部変更の検出で保存が止まった場合は、未保存の変更を「別の場所にプロジェクトを保存」で退避してから読み直す。`,
  );
  section(
    "ファイル・パッケージ・ビューの責務",
    () =>
      "「/」は実際のフォルダーの区切り。「→」の右側は .sysml 内の宣言と所有階層を示す。パッケージ名やビュー名のフォルダーは作らない。\n\n" +
      conventionTable([
        ["相対パス → 宣言", "区分", "ここに書く内容"],
        ...conventionScope(project),
      ]) +
      "\n\n空のファイルには必要な工程のパッケージを作ってから要素を置く。該当する工程がない場合は専用の空フォルダーを優先し、単一ファイル構成では同じファイルに工程を追加する。名前の違う同一要素を工程ごとに複製しない。",
  );
  section(
    "命名と工程別の種類",
    () => `パッケージは半角数字_工程名_用途の形式。工程名は下表の大文字と小文字を守る。番号は工程の順に 01〜06 を基本とし、用途で分ける。入れ子では最も近いパッケージの規則を使う。既存の自由名パッケージは補助対象外。

${conventionTable([["工程名", "目的", "使用する記法"], ...Object.entries(stages).map(([k, [title, allowed]]) => [k, title, allowed.map((t) => (t === "actor" ? "part（Actor）" : t)).join("、") || "view のみ"])])}

兄弟の名前と短縮名は相互に重複させない。Actor は関係者用の型名として予約する。表示名は簡潔に、本文は doc に書く。数字始まりの名前や日本語名を単一引用符で囲む。ファイル名・フォルダー名は名前空間に含めず、別パッケージは 'パッケージ名'::'要素名' で参照する。新規の最上位パッケージ名はプロジェクト全体で一意にする。

関係者は part def Actor; を同一パッケージ内で一度だけ宣言し、part '利用者' : Actor; と書く。外部システムや構成部品は part、利用者の目的単位の操作は use case、処理は action、持続する状態は state、接続点は port、受け渡す情報は item、値は attribute、検証ケースは verification とする。`,
  );
  section(
    "USDM の要求・仕様と所有階層",
    `- 要求の正本は Requirements に置く。Specification にはシナリオ・規則・動作を置き、対応する要求や仕様を参照する。USDM の仕様は要求の子として同じパッケージに残す。
- 上位要求 → 下位要求 → 仕様、または上位要求 → 仕様。最大3層。すべて requirement の使用として親の波括弧の中に直接宣言する。要求の定義は作らない。
- 同じ親の直下に下位要求と仕様を混在させない。仕様は子を持たない。作成途中の要求は単独で保存できる。レビュー時に仕様まで分解できているか確認する。仕様グループ用の中間ノードは作らない。
- requirement <'R01'> '検索' のように全要求・仕様に一意の短縮名を付ける。上位 R01、下位 R01-R01、その仕様 R01-R01-S01、直下の仕様 R01-S01 のように採番する。既存 ID は維持する。
- 要求には doc /* 誰が何を達成したいか */ と comment '${usdmComments.reason}' /* なぜ必要か */ を使う。要求の本文・理由と仕様の本文は未入力でも作成できる。補助モードの作成画面では警告だけを表示する。未確定の項目は宣言を省略し、内容が決まってから追記する。名前と短縮名は必須。
- 仕様は comment '${usdmComments.specGroup}' /* 結果表示 */ のように空でない観点名を必ず付ける。本文が空でもこのコメントを残す。Studio はこれで下位要求と仕様を区別する。仕様の doc には条件と観測可能な結果を一つずつ記し、理由は任意とする。
- 補足や用語定義は comment '${usdmComments.explanation}' /* 補足 */ とする。本文中にコメントの終了記号を入れない。`,
  );
  section(
    "関係の選び方と向き",
    () =>
      conventionTable([
        ["目的", "記法と方向", "このプロジェクトでの選択基準"],
        [
          "所有・分解",
          "part '本体' { part '画面'; }",
          "構成部品、属性、要求の階層。所有線はビューで切り替える。",
        ],
        [
          "定義の使用",
          "part '画面' : '表示装置';",
          "同種の def を参照。複数箇所で同じ型を使う場合に使用。",
        ],
        [
          "対象の型",
          "subject '対象' : '表示装置';",
          "要求・ユースケース・検証が扱う対象。充足や検証の線とは別に設定する。",
        ],
        [
          "要求の充足",
          "satisfy　実現する使用 → 要求または仕様",
          "実装責任を持つ part または action の usage を優先。コードは satisfy 要求 by 実現要素; の順。",
        ],
        [
          "要求の検証",
          "verify　検証ケース → 要求または仕様",
          "verification の usage を使い、手順・期待結果を doc に記す。コードはケース内の objective { verify 要求; }。",
        ],
        [
          "責務の割り当て",
          "allocate　機能の action → 担当する part",
          "動作の実行主体を決める。コードは allocate 機能 to 担当部品;。",
        ],
        [
          "接続",
          "connect　提供側 port → 受け側 port",
          "部品間の構造的な接続。並びは管理上の約束で通信方向を保証しない。コードは connect 端点A to 端点B;。",
        ],
        [
          "実行順序",
          "succession　先の action → 次の action",
          "同じ親を持つ action の usage 同士だけ。親の中で first 先 then 次;。",
        ],
        [
          "その他の依存",
          "dependency　依存する要素 → 依存される要素",
          "例えばユースケース → 根拠となる仕様。専用の関係で表せる場合はそちらを使う。コードは dependency from 利用側 to 参照先;。",
        ],
      ]) +
      "\n\nsatisfy・allocate・connect・dependency は始点のパッケージ内に書く。verify は検証ケースの objective 内、first … then … は両アクションの共通の所有元に書く。別パッケージの参照先は所有階層を含めた修飾名で指定する。自己参照と同じ関係の重複は禁止。要求トレースは直接の関連だけを数える。下位から上位へ自動継承されない。各階層で根拠のある充足・検証を明示し、根拠のない箇所は未設定として残す。",
  );
  section(
    "Studio で編集できる記法",
    `- 型は part def '表示装置'; のように宣言し、使用は part '画面' : '表示装置' [1]; のように同じ種類の定義を参照する。多重度は使用だけに付ける。共有する型は Libraries があればそこに置く。
- 属性は attribute '件数' : ScalarValues::Integer = 0; のように書く。標準型は ${Object.keys(scalarTypes).join("、")}。方向 in、out、inout は item と attribute の使用で指定する。
- 要求、ユースケース、検証ケースの対象は subject で一つ指定できる。前提は assume constraint { 条件式 }、要求条件は require constraint { 条件式 } とし、内側の式は1行に収める。
- メタデータを追加する場合は対象要素より前に同じパッケージ内で metadata def '管理情報' { attribute 'Status' : ScalarValues::String; } と宣言し、要素内に @'管理情報' { 'Status' = "Draft"; } と書く。キーの重複は禁止。右側の「メタデータ」は初期状態で最小化されている。「＋」で展開し、閉じた場合は「表示」から開く。`,
  );
  section(
    "工程をまたぐビューの作成",
    `- 要求・設計・検証にまたがるモデルでは「要求の追跡」ビューを作る。既存の Views 工程のパッケージを優先する。なければ Views.sysml に 06_Views_一覧 を作る。Views フォルダーだけがあればその中にファイルを作り、単一ファイル構成ならそのファイルにパッケージを追加する。
- view '要求の追跡' { expose '02_Requirements_検索'::'検索'; } のように表示する要素を1件ずつ expose する。横断する関係の両端を含める。親の配下は所有関係で表示できる。パッケージ全体を表すワイルドカードは expose に使わない。
- 例えば検索画面が検索仕様を実現し、結果表示試験で確認する場合、画面 → 仕様に satisfy、試験 → 仕様に verify を置く。仕様を実現する操作の順番は succession で表す。操作を画面に割り当てるときは allocate を使う。これらの線を依存関係で重ねて描かない。`,
  );
  section(
    "プロジェクトの雛形",
    () =>
      "新規作成用。各パスの下にファイルの初期内容を示す。空のディレクトリは責務表どおりに作成する。既存ファイルをこの雛形で上書きしない。\n\n" +
      conventionSources(conventionStarter(project)),
  );
  section(
    "要求から検証までの作例",
    () =>
      "別の小さなプロジェクトの例。書式と参照方向だけを参考にし、例の名前や値を成果物に混ぜない。「検索の追跡」を開くと所有、充足、検証が同じ図に出る。\n\n" +
      conventionSources(conventionExample()),
  );
  section(
    "引き渡し前の確認",
    `- 各ファイルが UTF-8 で保存され、全参照が解決する。工程別の種類、親子関係、ID と短縮名の重複を確認する。
- 作成途中の要求・仕様で本文や理由が空のものは、変更したファイルの相対パスと短縮名を添えて引き渡し時に伝える。仕様の理由は任意。
- 「モデル表」で所有階層、「プロジェクト → 工程ガイド・要求の抜けを確認」で末端の仕様、「要求 → 要求トレース」で充足元と検証ケースの未設定を確認する。検証ケースへのリンクは試験合格を意味しない。
- 「ビュー」で横断範囲、接続先、所有元を確認する。図の重なりには「自動整列」、子を独立表示する場合は「所有関係を線で表示」を使う。
- コードタブで簡易チェックを行い、未対応の構文や未解決の参照を修正する。アプリを実行できない場合は、実行済みと報告しない。`,
  );
  return lines.join("\n\n") + "\n";
}

// Versions before folder-based projects embedded JSON examples. Only migrate
// Studio's own templates, never arbitrary Markdown that happens to mention JSON.
function upgradeConventions(project) {
  const file = conventionFile(project);
  if (!file?.content) return;
  const source = file.content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (
    !/^# .+ 記述規約\n+## AIへの作成指示\n/.test(source) ||
    source.includes("\n## ファイルの保存と再読み込み\n")
  )
    return;
  const legacy =
    source.includes("\n## Studio の保存形式と表示条件") ||
    source.includes("納品は JSON 本体のみ。");
  const oldFolder =
    source.includes(
      "フォルダー内の実ファイルを UTF-8 で直接作成・編集する。",
    ) && source.includes("\n## Studio で編集できる記法");
  if (!legacy && !oldFolder) return;

  // Keep the original level of detail even if the user later toggled assistance.
  const full =
    /納品は JSON 本体のみ|^```json|^対象は SysML Studio の補助モード/m.test(
      source,
    ) || oldFolder;
  const current = generateConventions({ ...project, assist: full });
  const sections = current
    .trimEnd()
    .split(/^## /m)
    .map((s) => s.trimEnd());
  const byTitle = new Map(
    sections.slice(1).map((s, i) => [s.split("\n", 1)[0], i + 1]),
  );
  // End markers used by the two published templates. Preserve appended text
  // under the same heading and keep the complete original for inline edits.
  const ends = {
    AIへの作成指示: oldFolder
      ? /相対パスごとに完全な SysML 本文を提示する。/
      : /未確定の点は説明に「要確認」と明記する。/,
    "ファイル・パッケージ・ビューの責務": /工程ごとに複製しない。/,
    命名と工程別の種類: oldFolder
      ? /検証ケースは verification とする。/
      : /プロジェクト全体で一意にする。/,
    "USDM の要求・仕様と所有階層":
      /本文とコメントに \*\/ を含めない。|本文中にコメントの終了記号を入れない。/,
    関係の選び方と向き: /根拠のない箇所は未設定として残す。/,
    "Studio の保存形式と表示条件": /下書きを開いて「モデルに反映」する。/,
    "Studio で編集できる記法": /キーの重複は禁止。/,
    工程をまたぐビューの作成: /依存関係で重ねて描かない。/,
    プロジェクトの雛形: /^[\s\S]*\n```(?=\n|$)/,
    要求から検証までの作例: /^[\s\S]*\n```(?=\n|$)/,
    引き渡し前の確認: /実行済みと報告しない。/,
  };

  for (const block of source.split(/^## /m).slice(1)) {
    const [title, ...body] = block.trimEnd().split("\n");
    const target =
      title === "Studio の保存形式と表示条件"
        ? "Studio で編集できる記法"
        : title;
    if (!byTitle.has(target)) {
      sections.push(block.trimEnd());
      continue;
    }
    const rest = body.join("\n").trim();
    if (!rest) continue;
    const end = ends[title]?.exec(rest);
    const extra = full
      ? end
        ? rest.slice(end.index + end[0].length).trim()
        : ""
      : rest;
    if (extra) sections[byTitle.get(target)] += "\n\n" + extra;
  }
  file.previousContent = file.content;
  file.content = sections.join("\n\n## ") + "\n";
}

function openConventions() {
  let file = conventionFile(model);
  if (!file)
    commit(() => {
      file = addConventions(model);
      file.content = generateConventions(model);
    });
  openTab(file.id);
}
function conventionTools(file) {
  return `<button data-doc-tool="edit">編集</button>
    <button data-doc-tool="copy">全文をコピー</button>
    ${file.previousContent ? '<button data-doc-tool="previous" title="自動更新前の規約を別名で保存">更新前の原文を保存</button>' : ""}
    <span role="status" class="sub"></span><span class="space"></span>
    <button data-doc-tool="regenerate">再生成</button>
    <button class="primary" data-doc-tool="save">.md を保存</button>`;
}
// Only render the Markdown subset produced here. Imported projects can
// contain arbitrary text, so never interpret inline HTML or links.
function conventionPreview(content) {
  const lines = content.split(/\r?\n/),
    html = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const start = ++i;
      while (i < lines.length && lines[i] !== "```") i++;
      html.push("<pre>" + esc(lines.slice(start, i).join("\n")) + "</pre>");
    } else if (line.startsWith("|") && /^\|\s*---/.test(lines[i + 1])) {
      const row = (s, tag) =>
        "<tr>" +
        s
          .slice(1, -1)
          .split("|")
          .map(
            (v) =>
              "<" +
              tag +
              ">" +
              esc(v.trim().replaceAll("&#124;", "|")) +
              "</" +
              tag +
              ">",
          )
          .join("") +
        "</tr>";
      html.push(
        '<div class="convention-table"><table><thead>',
        row(line, "th"),
        "</thead><tbody>",
      );
      i++;
      while (lines[i + 1]?.startsWith("|")) html.push(row(lines[++i], "td"));
      html.push("</tbody></table></div>");
    } else if (line.startsWith("## "))
      html.push("<h2>" + esc(line.slice(3)) + "</h2>");
    else if (line.startsWith("# "))
      html.push("<h1>" + esc(line.slice(2)) + "</h1>");
    else if (line) html.push("<p>" + esc(line.replace(/^- /, "• ")) + "</p>");
  }
  return html.join("");
}
function renderConventions(file) {
  const work = $("#work"),
    tool = (action) => $('#tools [data-doc-tool="' + action + '"]'),
    status = $("#tools [role=status]");
  work.className = "convention-work";
  function display(editing) {
    status.textContent = "";
    tool("edit").textContent = editing ? "プレビュー" : "編集";
    if (!editing) {
      work.innerHTML =
        '<article class="convention-preview">' +
        conventionPreview(file.content) +
        "</article>";
      return;
    }
    work.innerHTML =
      '<textarea aria-label="記述規約のMarkdown" spellcheck="false"></textarea>';
    const input = work.querySelector("textarea");
    input.value = file.content;
    let first = true;
    input.oninput = () => {
      const update = () => {
        file.content = input.value;
      };
      if (first) commit(update, persist);
      else {
        update();
        persist();
      }
      first = false;
    };
    input.onblur = () => {
      first = true;
    };
    input.focus();
  }
  display(false);
  if (tool("previous")) {
    status.textContent = "旧版から更新済み";
    tool("previous").onclick = () =>
      download(
        ".md",
        file.previousContent,
        file.name.replace(/\.md$/, "_previous.md"),
      );
  }
  tool("edit").onclick = () => display(!work.querySelector("textarea"));
  tool("save").onclick = () => download(".md", file.content, file.name);
  tool("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(file.content);
      status.textContent = "コピーしました";
    } catch {
      if (!status.isConnected || tab !== file.id) return;
      display(true);
      work.querySelector("textarea").select();
      status.textContent = "Ctrl+C でコピー";
    }
  };
  tool("regenerate").onclick = () => {
    const mode = model.assist
      ? "現在の構成で本文を作成します。"
      : "補助モードがオフのため見出しだけが残ります。";
    if (confirm("編集内容を上書きして記述規約を再生成しますか？\n" + mode))
      commit(() => {
        file.content = generateConventions(model);
      });
  };
}
