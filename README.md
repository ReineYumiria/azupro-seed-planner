# Azupro Seed Planner
アズプロ農園作付計画ツール。Yumiria Family / Reine Mitsuki Yumiria。

Phase 1 / v0.1.0 開発版。初回正式公開目標v1.0.0。無料、ブラウザ実行、ランタイム依存・バックエンド・外部APIなし。公開予定はGitHub Pages。未公開。

理念: プレイヤーに計算させない。できる限り入力もさせない。

## 構成
- docs/data/: 12作物と104件の画像登録枠。名称とは独立した永続ID。
- docs/js/calculator.js: 小数秒の成熟時間計算と表示関数。
- docs/js/seed-warehouse.js: 共通入力検証・合流・手動順・品質順・容量変更。
- docs/js/simulator.js: 区画別等差数列を二分探索するバッチ処理。
- docs/js/storage.js: バージョン付きlocalStorageアダプター。破損時は例外としデータを上書きしない。
- docs/index.html, guide.html: Phase 2向けの案内のみ。本格UIは未実装。
- tests/: Node標準テスト、単純逐次処理との照合、ベンチマーク。
- research/: 提供された第一次成熟時間研究の要約。

## 検証
Node.js 22以上。依存追加不要。

```powershell
npm test
npm run benchmark
```

ES modulesはブラウザとNodeで共用。ブラウザUIが未実装のPhase 1ではPlaywrightは追加・実行しない。Phase 2で承認後に導入する。

## API
simulate({ warehouse: { capacity:12, slots:[] }, crops, plots:4, modifiers:{sowing:0,watering:0,growth:0}, highQuality:false, targetSeconds:3600 })

率は0〜1の割合。倉庫枠は {id,cropId,quality,quantity,priority}。addSeedsで同一作物・品質を合流し、画像認識による確認済み結果も同APIへ渡せる。永続IDは改名・並び替えで変更しない。

結果は総種数、作物別時間、総区画稼働時間、平均、全区画稼働維持、最後の播種時刻、全成熟完了、区画別時刻、稼働区画数時系列、目標判定を返す。区画番号は配列インデックス+1。容量超過でも計算を許可しデータを保持する。

目標維持は停止時刻≧目標時刻。到達時稼働数は停止時刻＞目標時刻。marginSecondsの正値は余裕、負値は不足。全停止が目標と一致した場合も「目標より前の全停止」には分類しない。

## 入力上限
数量は各枠1〜10億、区画1〜1000、容量1〜1000、最大52種別枠、優先順位0〜100万。品質なし2種＋品質あり10種×5。0個は枠を登録しない。数量変更・削除UIはPhase 2。
職種補正は実装上0〜99%に制限（ゲーム仕様上の上限ではない）。目標は0〜10^12秒。マイクロ秒の安全整数精度を超える計算は例外。数量上限内でも区画が少ない場合は精度上限に達し得る。
処理量は概ね O(枠数×区画数×log(数量×成熟時間))、最終停止時系列は O(区画数²)。種1個ごとの履歴は生成しない。

## 画像と権利
画像なしで全計算可能。未登録画像は名称表示。ゲーム画像はMIT対象外。private-assets/はGit対象外でdocs外。公式画像の取得、ホットリンク、外部送信は行わない。

仕様はSPECIFICATION.md、研究の限界はresearch/maturity-time-study.md、公開手順はRELEASE.mdを参照。
