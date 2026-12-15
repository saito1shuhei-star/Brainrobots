# Brainrobots 2.0 カスタムモジュール・ビルド定義仕様 (v1)

Brainrobots 2.0 では、機体パーツ（5スロット）と相性ルール（シナジー）、および共有ビルドをデータ駆動の JSON 形式で定義・検証できます。将来の「C：ユーザー定義モジュールの追加・公開」もこのフォーマットを共通土台としています。

## 1. スロットと機体ID

| スロット (`slot`) | 日本語名 | 主な役割 |
| --- | --- | --- |
| `head` | 頭部 | 知覚・測距（観測遅れ、ノイズ、待機電力、風先読み） |
| `torso` | 胴体 | 電源・冷却（冷却倍率、電力枠、受風面積） |
| `arms` | 腕部 | 補機・姿勢（制動、昇降、接触安定性、ゲージ回復） |
| `legs` | 脚部 | 駆動・足回り（駆動力、最高速、抵抗、消費電力） |
| `core` | コア | 制御・中枢（応答時定数、標準制御の風補償・ゲイン・制動余裕） |

| 機体 (`body`) | 名称 | コスト上限 (`costLimit`) | 許容重量 (`minMass`〜`maxMass`) |
| --- | --- | ---: | ---: |
| `hako` | ハコ | 24 | 60〜112 kg |
| `mugi` | ムギ | 23 | 44〜88 kg |
| `tagane` | タガネ | 28 | 88〜150 kg |
| `tsubame` | ツバメ | 22 | 35〜72 kg |

塗装ID (`paint`): `vermilion`（郵便朱）、`marine`（船底藍）、`honey`（麦の黄）、`sage`（若竹）

---

## 2. モジュールパック形式 (`brainrobots-modules`)

整備画面の「カスタム定義」からそのまま読み込める形式です。単一パーツオブジェクトのみを渡すこともできます。

```json
{
  "format": "brainrobots-modules",
  "schemaVersion": 1,
  "packName": "試作モジュール集",
  "parts": [
    {
      "id": "harbor-beacon-eye",
      "slot": "head",
      "name": "港湾灯標シーカー",
      "note": "黄橙光に特化した試作測距頭。遅れを1段抑えつつ風補償を少し備える。",
      "cost": 6,
      "mass": 2,
      "tags": ["aero", "precision"],
      "compatibleBodies": ["hako", "mugi", "tsubame"],
      "requiresTags": [],
      "conflictsWith": [],
      "stats": {
        "delayAdd": 1,
        "noiseAdd": 0.022,
        "idleAdd": 26
      },
      "behavior": {
        "windComp": 0.25
      }
    }
  ],
  "synergies": [
    {
      "id": "harbor-set",
      "name": "港湾整備セット",
      "note": "aero と precision を揃えると風の影響を抑え、制動力を少し高める。",
      "requireTags": ["aero", "precision"],
      "bonuses": {
        "areaMul": 0.92,
        "brakeMul": 1.08
      }
    }
  ]
}
```

### 2.1 パーツ (`parts[]`) 必須項目と値域

| フィールド | 必須 | 型・値域 | 説明 |
| --- | --- | --- | --- |
| `id` | ○ | `/^[a-z0-9][a-z0-9_-]{1,39}$/` | 一意な識別子。標準パーツIDとの衝突不可 |
| `slot` | ○ | `"head" \| "torso" \| "arms" \| "legs" \| "core"` | 装着先スロット |
| `name` | ○ | 文字列（1〜32文字） | UI表示名 |
| `note` | ○ | 文字列（1〜140文字） | パーツ説明 |
| `cost` | ○ | 整数 `0..40` | 積載コスト |
| `mass` | ○ | 数値 `-20..40` | 重量増減 (kg) |
| `tags` | - | タグ文字列配列（最大6個、`1..24`文字） | シナジーや前提条件判定用タグ |
| `compatibleBodies` | - | `Body[]`（1〜4個） | 省略時は全4機体対応 |
| `requiresTags` | - | `string[]`（最大4個） | いずれかのスロットに必須なタグ |
| `conflictsWith` | - | `string[]`（最大8個） | パーツID、または `"tag:<タグ名>"` で併用禁止を指定 |
| `stats` | - | `StatModifiers` | 機体性能への乗算・加算補正 |
| `behavior` | - | `BehaviorModifiers` | 標準制御（非学習時）の行動パラメータ補正 |

### 2.2 性能補正 (`stats` / `bonuses`) の値域

| キー | 値域 | 作用 |
| --- | --- | --- |
| `driveMul` | `0.5 .. 2.0` | 駆動力倍率 |
| `speedMul` | `0.5 .. 1.8` | 最高速度倍率 |
| `powerMul` | `0.5 .. 2.2` | 駆動消費電力倍率 |
| `liftMul` | `0.5 .. 1.8` | 上昇速度倍率 |
| `dragMul` | `0.5 .. 1.8` | 走行抵抗倍率 |
| `lagMul` | `0.5 .. 2.0` | 応答時定数倍率（小さいほど鋭敏） |
| `areaMul` | `0.5 .. 2.0` | 受風面積倍率（小さいほど風に強い） |
| `coolMul` | `0.4 .. 2.5` | 冷却効率倍率 |
| `capacityMul` | `0.4 .. 2.0` | 競技用電力枠倍率 |
| `delayAdd` | 整数 `-2 .. 4` | 観測遅れステップ加算（1ステップ = 50 ms） |
| `noiseAdd` | `-0.04 .. 0.15` | 観測ノイズ加算 |
| `idleAdd` | `-30 .. 120` | 待機消費電力加算 (W) |
| `boostPowerMul` | `0.7 .. 1.6` | 加速時の出力倍率補正 |
| `brakeMul` | `0.6 .. 1.8` | 制動減衰率の倍率 |
| `chargeMul` | `0.6 .. 1.8` | ゲージ回復速度倍率 |
| `stabilityMul` | `0.6 .. 1.8` | 接触時の押し合い実効質量倍率 |

### 2.3 行動ルール補正 (`behavior`) の値域

| キー | 値域 | 説明 |
| --- | --- | --- |
| `factoryGain` | `0.6 .. 1.6` | 標準制御の追従ゲイン倍率 |
| `factoryCap` | `0.4 .. 1.0` | 標準制御の最大出力上限 |
| `windComp` | `0 .. 1` | 観測した風加速度の打ち消し補償率 |
| `brakeMargin` | `0.6 .. 1.6` | 目標手前での減速余裕倍率 |

### 2.4 シナジー (`synergies[]`)

- `requireTags`: 指定タグがすべてビルド内に1つ以上含まれると発動
- `tagCount`: `{ "tag": "aero", "min": 2 }` のように特定タグが `min`（`2..5`）個以上で発動（`requireTags` とどちらか一方以上が必須）

---

## 3. ビルド共有形式 (`brainrobots-build`)

「ビルド保存・共有」から書き出される JSON 形式です。自作パーツ・自作シナジーを使っている場合は `embeddedModules` に自動で同梱されるため、受け取った側の環境でも検証のうえそのまま復元・対戦できます。

```json
{
  "format": "brainrobots-build",
  "schemaVersion": 1,
  "name": "ハコ・強風対策仕様",
  "note": "風車の丘向け",
  "kit": {
    "body": "hako",
    "paint": "vermilion",
    "slots": {
      "head": "vane-array",
      "torso": "shroud-cell",
      "arms": "gyro-fin",
      "legs": "coast",
      "core": "wind-core"
    }
  }
}
```
