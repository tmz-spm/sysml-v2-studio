"use strict";

// Objects are directories, including empty ones. A .sysml key lists its packages;
// shorthand keys list automatic views in a file of the same name.
const projectPresets = {
  simple: {
    title: "シンプル/バイブコーダー",
    description: "1 ファイルで目的から検証まで順に整理する",
    guide:
      "Context に関係者を置き、Requirements に要求と理由を書きます。仕様を具体化したら、設計・検証と結び付けます。Views には横断ビューを作成できます。",
    tree: {
      "Project.sysml": [
        "01_Context_背景",
        "02_Requirements_要求",
        "03_Specification_動作",
        "04_Design_設計",
        "05_Verification_検証",
        "06_Views_一覧",
      ],
    },
  },
  minimal: {
    title: "最小構成",
    description: "小さなモデルを試す、または自分で構成を決める",
    guide:
      "model.sysml と空のビューを 1 つずつ作成します。要素が増えたら、所有元の移動で別のパッケージに分けられます。",
    tree: { model: ["ビュー"] },
  },
  small: {
    title: "小規模開発 · 工程・成果物別",
    description: "要求・仕様・設計・検証を 5 ファイルにまとめる",
    guide:
      "各ファイルの中を成果物ごとのパッケージで分けます。仕様の Behavior は期待する動作、設計の Behavior は実現方法を記述する場所です。Views.sysml に横断ビューを追加できます。",
    tree: {
      "Requirements.sysml": ["StakeholderRequirements", "SystemRequirements"],
      "Specification.sysml": ["UseCases", "Rules", "Behavior"],
      "Design.sysml": ["Structure", "Behavior", "Data"],
      "Verification.sysml": ["VerificationCases"],
      "Views.sysml": [],
    },
  },
  medium: {
    title: "中規模開発 · 工程別・機能分野別",
    description: "共通の要求から、アカウント・検索・決済の仕様と設計を分ける",
    guide:
      "01_Context で関係者と境界を整理し、02_Requirements で機能と品質の要求を分けます。03 に各分野の仕様を書き、04 の同名フォルダーに設計ファイルを追加します。",
    tree: {
      "01_Context": { "Stakeholders.sysml": [], "SystemContext.sysml": [] },
      "02_Requirements": {
        "StakeholderRequirements.sysml": [],
        "FunctionalRequirements.sysml": [],
        "QualityRequirements.sysml": [],
      },
      "03_Specification": {
        "AccountSpecification.sysml": [],
        "SearchSpecification.sysml": [],
        "PaymentSpecification.sysml": [],
      },
      "04_Design": {
        "SystemArchitecture.sysml": [],
        Account: {},
        Search: {},
        Payment: {},
      },
      "05_Verification": {},
      Libraries: {},
      Views: {},
    },
  },
  large: {
    title: "大規模開発 · システム階層別",
    description: "システム全体と各サブシステムの要求・設計・検証を分担する",
    guide:
      "03_System で全体の責務と接続を決め、04_Subsystems の各担当が要求から検証までを管理します。05 は結合、06 はシステム全体の検証に使います。",
    tree: {
      "01_Context": {},
      "02_StakeholderRequirements": {},
      "03_System": {
        "SystemRequirements.sysml": [],
        "SystemSpecification.sysml": [],
        "SystemArchitecture.sysml": [],
        "SystemInterfaces.sysml": [],
      },
      "04_Subsystems": {
        SubsystemA: {
          ...subsystemFiles("A"),
          Components: { ComponentA1: {}, ComponentA2: {} },
        },
        SubsystemB: subsystemFiles("B"),
      },
      "05_Integration": {},
      "06_SystemVerification": {},
      Libraries: {},
      Views: {},
    },
  },
  game: {
    title: "特殊用途 · ゲーム・業務フロー中心",
    description: "進行・登場要素・ルール・モードを先に整理する",
    guide:
      "01_Concept で目的を共有し、02_GameModel に進行やルール、モードごとの差を記録します。03 からは戦闘・通信・画面の要求を仕様、構成、詳細設計、検証につなげます。",
    tree: {
      "01_Concept": {
        "GameObjectives.sysml": [],
        "StakeholderRequirements.sysml": [],
      },
      "02_GameModel": {
        "GameCycle.sysml": [],
        "GameEntities.sysml": [],
        Rules: {
          "CombatRules.sysml": [],
          "VictoryConditions.sysml": [],
          "ProgressionRules.sysml": [],
        },
        GameModes: { "StandardMode.sysml": [], "DeathmatchMode.sysml": [] },
      },
      "03_SystemRequirements": {
        "CombatRequirements.sysml": [],
        "NetworkRequirements.sysml": [],
        "UIRequirements.sysml": [],
      },
      "04_SystemSpecification": {},
      "05_Architecture": {},
      "06_DetailedDesign": {},
      "07_Verification": {},
      Libraries: {},
      Views: {},
    },
  },
  alternatives: {
    title: "設計案の比較 · 定義と使用",
    description: "共通の部品定義を使って、複数案を同じ条件で比較する",
    guide:
      "Libraries で共通の定義（def）と評価条件を決めます。各案では定義を参照する使用（usage）を配置し、Comparison で両案を見比べて採用理由を残します。",
    tree: {
      Libraries: {
        Definitions: {
          PartDefinitions: ["部品定義"],
          InterfaceDefinitions: ["接続定義"],
        },
        Calculations: { EvaluationCriteria: ["評価指標", "計算条件"] },
        Materials: { MaterialProperties: ["材料特性"] },
      },
      Designs: {
        AlternativeA: { DesignA: ["案Aの構成", "案Aの評価"] },
        AlternativeB: { DesignB: ["案Bの構成", "案Bの評価"] },
      },
      Comparison: { TradeStudy: ["評価結果の比較", "採用案と根拠"] },
    },
    crossViews: { 評価結果の比較: ["Designs", "Libraries", "Comparison"] },
  },
};

function subsystemFiles(prefix) {
  return Object.fromEntries(
    ["Requirements", "Specification", "Architecture", "Verification"].map(
      (suffix) => [prefix + "_" + suffix + ".sysml", []],
    ),
  );
}
function presetProject(name, preset) {
  const entries = [];
  function add(kind, name, parent) {
    const id = crypto.randomUUID();
    entries.push({
      id,
      kind,
      name,
      parent,
      ...(kind === "view" ? { automatic: true } : {}),
    });
    return id;
  }
  function visit(tree, parent) {
    for (const [key, value] of Object.entries(tree)) {
      if (Array.isArray(value)) {
        const packages = key.endsWith(".sysml");
        const file = add("file", packages ? key : key + ".sysml", parent);
        for (const name of value)
          add(packages ? "package" : "view", name, file);
      } else {
        visit(value, add("directory", key, parent));
      }
    }
  }
  visit(preset.tree, add("directory", name, ""));
  // Keep target IDs, so renaming a directory does not break a review view.
  const folders = new Map(
    entries
      .filter(
        (item) => item.parent === entries[0].id && item.kind === "directory",
      )
      .map((item) => [item.name, item.id]),
  );
  for (const view of entries.filter((item) => item.kind === "view")) {
    const targets = preset.crossViews?.[view.name];
    if (targets)
      view.targets = targets.map((folder) => {
        if (!folders.has(folder))
          throw Error("表示対象が見つかりません " + folder);
        return folders.get(folder);
      });
  }
  return { name, entries, nodes: [], edges: [] };
}
