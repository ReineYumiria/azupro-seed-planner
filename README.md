# Azupro Seed Planner
アズプロ農園作付計画ツール。Yumiria Family / Reine Mitsuki Yumiria。
Phase 1.1品質改善版、パッケージv0.1.0、初回正式公開目標v1.0.0。無料、未公開。

理念: プレイヤーに計算させない。できる限り入力もさせない。

## 構成
- docs/js/limits.js: 固定12枠、入力安全上限、1µs変換、職種入力精度。
- docs/js/master.js: 作物スキーマとアイコンマニフェストの対応検証。
- docs/js/calculator.js: 成熟時間を整数比で計算・1µsへ正規化。表示は別関数。
- docs/js/seed-warehouse.js: 検証・スキーマ正規化・合流・明示削除・品質順。
- docs/js/simulator.js: 区画別等差数列と二分探索による高速計算。
- docs/js/storage.js: 同じ正規化とサイズ制限による保存・復元。
- docs/data/: 12作物と104画像登録枠。DB管理IDとは異なる永続内部ID。
- docs/index.html, guide.html: 案内のみ。本格UIはPhase 2。
- tests/: 標準Nodeテスト、逐次実装との比較、固定シード、性能計測。
- research/: 提供研究要約と精度の制約。

## 実行・検証
Node.js 22以上、依存追加不要。ブラウザランタイムの外部ライブラリ・API・CDNなし。

```powershell
npm test
npm run benchmark
node tests/benchmark.js --compare-base
```

比較オプションはGitで基準コミット1dcb114のソースを読み、メモリー内で実行する。チェックアウトやファイル書き込みは行わない。ウォームアップ3回後21回の統計を出す。旧52枠条件は現行で拒否し、両版共通の1枠・12枠条件を比較する。

## 計算API
simulate({warehouse:{slots:[]}, crops, plots:4, modifiers:{sowing:0,watering:0,growth:0}, highQuality:false, targetSeconds:3600})

才能は0/.03/.05/.10、職種率growthは割合0.0001刻み（例: 7.31% → .0731）、範囲0〜.99。calculateMaturityは正規化済み秒、calculateMaturityTicksは整数µsを返す。
成熟時間・目標を最寄りµsへ正規化（半分は切り上げ）。区画の累積・比較は整数。target.secondsも正規化後の秒。表示の秒丸めは計算に使わない。

全区画維持は最初の停止、枯渇は最後の播種、完了は最後の成熟。維持達成は停止時刻≧目標、到達時稼働数は停止時刻＞目標。marginSecondsの正値は余裕、負値は不足。
4区画・30分種5個では総150分、平均37分30秒、維持30分、枯渇30分、完了60分。目標30分を達成し到達時稼働1区画。

## 倉庫・保存
倉庫は{slots:[{id,cropId,quality,quantity,priority}]}。容量のユーザー設定はない。WAREHOUSE_CAPACITYが唯一の固定容量定義。13枠目は拒否し、満杯でも既存ペアへの合流は許可する。自動削除・切捨ては禁止。removeSeedsで明示削除できる。resizeWarehouseは廃止。
normalizeWarehouseを入力・計算・保存・復元で共用し、未知項目は保存しない。認識メタデータは別領域で管理する。旧version:1かつcapacity:12は移行して容量項目を除く。非12容量や超過データは拒否し、黙って修復しない。読み込み時に保存値を書き換えない。
保存上限は10万UTF-16コード単位。保存前に検証・サイズ確認を終え、Storage.setItemを一度だけ呼ぶ。正常データの復元は同じ対応マスターと標準Storageの原子性を前提とする。

## 上限と権利
数量・区画・補正率・ID長・マスター・時刻の安全上限と理由はSPECIFICATION.mdの16節に記載。ゲーム仕様上限ではない。種の個数に比例するループは使わない。
ゲーム画像なしで計算可能。画像代替UIはPhase 2。private-assets/はGit除外かつdocs外。画像・ゲーム名称はMIT対象外。自動取得、ホットリンク、外部画像送信なし。

現行報告はPHASE1-REPORT.md、権利方針はRIGHTS-REVIEW.md。Playwright・本格UI・実ブラウザ検証は未実施。
