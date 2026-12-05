# インポート / エクスポート対応

ErCreator が読み書きできる形式の一覧です。中心にあるのは ErCreator のプロジェクトファイル
**ermlx**（YAML ベースのモデル）で、あらゆる取り込み・出力はこのモデルを経由します。
ermlx のデータ構造は [ermlx ファイル仕様](ermlx-spec.md) で公開しています（スクリプトや AI でモデルを生成する場合に参照してください）。

利用形態は 3 つあり、対応形式が異なります。

| 記号 | 形態 | 説明 |
|---|---|---|
| 🖥️ | **Desktop** | Windows デスクトップ版（WPF）。全機能。 |
| 🌐 | **Web** | ブラウザ版（Blazor WASM）。インストール不要・オフライン処理。 |
| ⌨️ | **CLI** | コマンドライン（`ercreator`）／Engine ライブラリ。 |

```mermaid
flowchart LR
    subgraph IN["インポート（取り込み）"]
      direction TB
      db[("実データベース<br/>PostgreSQL / Oracle / MySQL / SQL Server")]
      xls["Excel"]
      a5["A5:SQL Mk-2<br/>.a5er"]
      mmdIn["Mermaid erDiagram"]
      aiIn["AI プロンプト<br/>自然言語から設計"]
    end

    core(["ER モデル<br/>.ermlx"])

    subgraph OUT["エクスポート（出力）"]
      direction TB
      ddl["DDL<br/>PostgreSQL / Oracle / MySQL / SQL Server"]
      ddlDiff["DDL 差分<br/>ファイル / Git / 実DB と比較"]
      xlsOut["Excel"]
      a5Out["A5:SQL Mk-2<br/>.a5er"]
      mmdOut["Mermaid<br/>ER図 / 依存関係ツリー"]
      img["画像<br/>PNG / SVG / PDF"]
      code["ソースコード<br/>ErCodeGenerator"]
    end

    db   -->|"🖥️"| core
    xls  -->|"🖥️ ⌨️"| core
    a5   -->|"🖥️ ⌨️"| core
    mmdIn -->|"⌨️"| core
    aiIn -->|"🖥️"| core

    core -->|"🖥️ 🌐"| ddl
    core -->|"🖥️"| ddlDiff
    core -->|"🖥️ ⌨️"| xlsOut
    core -->|"🖥️"| a5Out
    core -->|"🖥️"| mmdOut
    core -->|"PNG: 🖥️ 🌐 ／ SVG・PDF: 🌐"| img
    core -->|"🖥️ ⌨️"| code
```

## インポート（外部 → ER モデル）

| ソース | 🖥️ Desktop | 🌐 Web | ⌨️ CLI | 備考 |
|---|:--:|:--:|:--:|---|
| **ermlx を開く** | ✓ | ✓ | ✓ | ネイティブ形式。Web はドラッグ＆ドロップも可。 |
| **実データベースのリバース** | ✓ | – | – | PostgreSQL / Oracle / MySQL / SQL Server に接続し、既存スキーマから ER 図を生成。 |
| **Excel から読み込み** | ✓ | – | ✓ | ドメイン定義・テーブル定義シートから復元。CLI は `convert --from-excel`。 |
| **A5:SQL Mk-2（.a5er）** | ✓ | – | ✓ | CLI は `convert --from-a5er`。 |
| **Mermaid（erDiagram）** | – | – | ✓ | `convert --from-mermaid`。自動整列で座標を付与。 |
| **AI から生成** | ✓ | – | – | 自然言語プロンプトから DB 設計を生成（BYO-API-key）。CLI は AI スキーマ JSON を `convert --from-aischema`。 |

## エクスポート（ER モデル → 外部）

| 形式 | 🖥️ Desktop | 🌐 Web | ⌨️ CLI | 備考 |
|---|:--:|:--:|:--:|---|
| **ermlx で保存** | ✓ | ✓ | — | ネイティブ形式。 |
| **DDL 生成** | ✓ | ✓ | – | PostgreSQL / Oracle / MySQL / SQL Server。Web はエンティティ右クリック→「create table」/「drop → create table」。 |
| **DDL 差分生成** | ✓ | – | ✓ | 別ファイル / Git ログ / 実DB と比較して ALTER 等を生成。CLI は `diff`。 |
| **Excel** | ✓ | △ | ✓ | 定義書として出力。Web は開発用 `/ddl` ページでのみ試験的。CLI は `export --format excel`。 |
| **A5:SQL Mk-2（.a5er）** | ✓ | – | – | |
| **Mermaid** | ✓ | – | – | ER 図（全体 / 現在ページ）と依存関係ツリー。 |
| **画像 PNG** | ✓ | ✓ | – | |
| **画像 SVG / PDF** | – | ✓ | – | Web のみ（クライアント側で生成）。 |
| **ソースコード生成** | ✓ | – | ✓ | ErCodeGenerator（テンプレートベースのコード生成）。CLI は `generate`。 |
| **AI 用の分割ファイル** | ✓ | – | ✓ | テーブル1つ＝1ファイル。AI が必要なテーブルだけ読めるようにする（トークン節約）。CLI は `export --format ai-split`。 |

## 補足

- **ermlx** は YAML ベースのテキスト形式なので、Git 差分が読みやすく、バージョン管理に向いています。
- Web 版はすべてブラウザ内（WASM）で処理し、モデルをサーバーへ送信しません。実DB リバース・Git 連携・AI 機能は Desktop 版専用です。
- CLI（`ercreator`）は `convert` / `export` / `diff` / `generate` / `list-generators` を提供します。

## AI 用の分割ファイル（ai-split）

AI に設計を読ませるとき、`.ermlx` は全文を読ませると大きすぎることがあります（400テーブルで約 2MB）。
`ai-split` は同じ内容を**テーブル単位のファイル**に分けて書き出し、AI が必要なテーブルのファイルだけを
読めるようにします。目的はトークン節約だけなので、人間が読みやすい整形はしません。

出力（`model.ermlx` → 隣に `model.ai/`）:

```
model.ai/
  index.json          目次。DB 種別・ドメイン・テーブル名/論理名/ファイル名の一覧と、読み方(howto)
  tables/<table>.json 1テーブル1ファイル
  relationships.json  全リレーション（グラフ全体を見たいとき用）
```

- **1ファイルで完結**します。列・索引に加えて、そのテーブルが参加するリレーションを
  相手テーブル名と列の対応まで書くので、関連を知るために相手のファイルを開く必要がありません。
- 列の型はそのまま（`varchar(10)` などの SQL 型、またはドメイン名）です。ドメイン名のときは
  `index.json` の `domains` に解決済みの SQL 型があります。
- **省略の規約**: 空文字・空配列・`false` は書きません。したがって `isNullable` が無い列は NOT NULL、
  `isPrimaryKey` が無い列は主キーではありません。この規約は `index.json` の `howto` にも書かれています。
- 語彙は AI 生成/レビューで使う AiSchema と同じ（`name` / `type` / `isPrimaryKey` …）です。
- 出力は**決定的**です（時刻などを入れない）。保存のたびに Git の差分が暴れません。
  前回の出力に残っている、もう存在しないテーブルのファイルは削除されます。

使い方:

- Desktop: 設定 →「ファイル設定」タブの「保存時に AI 用の分割ファイルを出力する」をオンにすると、保存のたびに更新されます（設定はファイルごとに .ermlx へ保存されます）。
- CLI: `ercreator-cli export --in model.ermlx --format ai-split --out model.ai`

**書き戻しはしません。** 編集するのは `.ermlx` で、分割ファイルは常にそこから作り直される派生物です。
