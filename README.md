# BRAINROBOTS (Ver.0.7)

スマホ横持ち（ツインスティック）および PC（WASD＋マウス／Pointer Lock FPS照準）で直接操縦できる、**Material Design 3 × Apple HIG デザイン・世界各国の実在UAV着想16武装・8系統55種の細分化パーツカスタマイズ・高精細 PBR 3D グラフィックを備えた 3D リアルタイム無人機バトルゲーム**（Ver.0.7）です。

公開URL: https://saito1shuhei-star.github.io/Brainrobots/

## v0.7 の大型アップデート内容

1. **Material Design 3 × Apple HIG デザインシステム刷新**
   - **Material Design 3** のダーク・トーナルサーフェス階層、カラーロール、シェイプスケール（`8/14/18/24px/full`）、水平スクロール式フィルターチップ、スプリングイージングを採用。
   - **Apple Human Interface Guidelines** の Liquid Glass（3D 空間上のフローティング操作層のみに半透明すりガラス＋スペキュラ境界を適用）、明瞭さ・余白・`44pt+` タッチターゲット、等幅数値（`tabular-nums`）、シンプルな戦闘HUDを融合。
2. **8系統・全55種の細分化エンジニアリングパーツ（約252万通り）**
   - 従来の4系統を **8つの専門サブシステム** へ細分化し、すべてが物理計算・3Dモデル造形・性能差分チップに反映されます：
     - **武装（16種）** / **フレーム（6種）** / **モーター（7種：BLDC・高KV FPV・アキシャルフラックス・ハルバッハ精密・ターボシャフト・PDE爆轟・ホール効果イオン）** / **プロペラ・ノズル（6種：4基ダクト・CFRP3枚翼・同軸二重反転・インペラ＋RCS・3軸ベクターノズル・静電イオングリッド）** / **センサー・FCS（5種：EO/IR・広角FLIR・小型AESA・レーザー指示器・統合AI-FCS）** / **FC・ジャイロ（5種：MEMS・二重IMU+FOC・光ジャイロINS・小型CMG・ニューラルFBW）** / **バッテリー（5種）** / **冷却装置（5種）**
   - 旧 v0.1〜v0.6.1 セーブデータおよび3スロットプリセットは新8系統へ自動移行されます。
3. **各国UAV（`uavs.fyi/models` 参照）着想の16種武装レパートリー**
   - 既存の6武装に加え、米国（GAU-19系3砲身ガトリング・APKWS 70mm誘導ロケット）、トルコ（Bayraktar系 MAM-Lスマート滑空弾）、ウクライナ（R18/Vampire系連装炸薬ランチャー）、ドイツ・ウクライナ系（30mm近接信管空中炸裂砲）、ロシア・米国系（Lancet-3/Switchblade系 十字翼徘徊子機）、中国（Wing Loong II系 BA-7タンデム対戦車ミサイル）、英国（Protector系 ブリムストーン連装ミリ波誘導弾）、イスラエル（Heron/Hermes系 スパイクNLOS長距離誘導弾）、欧州・米国EW系（HPM指向性マイクロ波電子戦砲：姿勢・電力・過熱妨害）の10種を新規実装。
   - 装甲貫通（AP）、近接信管・広範囲爆風（AoE）、徘徊追尾誘導、電子戦EMP妨害、全16種の3D武装モデル＆固有プロシージャルWeb Audio効果音を備えます。

## 操作方法（直接操縦）

- **スマホ操作**：左下バーチャル移動スティック、右画面ドラッグ旋回、右下 **`FIRE`**（長押し連射＋指ドラッグ照準）・**`BOOST`**・**`OD`**（オーバードライブ）、上部 **`⏸`**（一時停止・設定）・視点切替（`FPV` / `TPS` / `俯瞰`）。
- **PC 操作**：`W/A/S/D` 移動、`Q/E` または右ドラッグ／一時停止内 **`🖱 FPS照準`（`L` キーで Pointer Lock）**、`Space`／左クリック射撃、`Shift`／右クリックブースト、`C` 冷却、`F` オーバードライブ、`Tab/R` ロック切替、`V` 視点切替、`P` 一時停止。

## ローカル開発・ビルド

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

## GitHub Pages 公開設定

- `vite.config.ts` で本番ビルド時のみ `base: '/Brainrobots/'` を適用し、Three.js を専用チャンクに分割しています。
- `.github/workflows/deploy.yml` により、`main` ブランチへの push 時に `npm ci && npm run build` を行い、GitHub Pages へ静的ビルド（`dist/`）をデプロイします。
