# Azupro Seed Planner（AzSP）
**アズプロ農園作付計画ツール / v1.0.0 / No.002**

種倉庫の作物・品質・数量から、農園がいつまで動くかを見積もる無料の非公式ファンメイドツールです。
開発元: **Yumiria Family** / 著作権者: **Reine Mitsuki Yumiria** / ライセンス: **MIT**。

[ツールを開く](https://reineyumiria.github.io/azupro-seed-planner/) · [操作説明](https://reineyumiria.github.io/azupro-seed-planner/guide.html) · [リリース](https://github.com/ReineYumiria/azupro-seed-planner/releases)

## 使い方
1. 通常区画・沃土区画、両パイオニア、職種補正率、目標時間を設定。
2. 作物・品質・数量を追加。同じ作物・品質は合流します。
3. 全区画稼働維持と全成熟完了、稼働区画数の推移を確認。入力変更で即時計算します。

12枠固定。上下ボタン/PCドラッグで手動順を変更でき、高品質優先にも対応します。PC・スマートフォン幅に対応。画像がなくても名称と品質だけで操作できます。
目標維持達成は緑、未達は赤。部分的に長く稼働しても全区画維持が目標未満なら未達です。種不足時は開始稼働数・空き・不足個数も表示します。

## 計算の前提
T = T0 × (1−S) × (1−W) × (1−V)。才能0/3/5/10%、職種はゲーム内の%表示を小数第2位まで直接入力。実測に基づく近似で、ゲーム内部の確定仕様ではありません。
内部時刻は1µs、表示は秒単位。全区画が空の状態から、種1個につき1回栽培し作業時間を0と仮定します。品質による成熟時間差は考慮しません。心得・確率効果・水不足・満腹度・オンライン差・作付済み区画・果樹園・収益は対象外。
通常/沃土で成熟時間差がないというオーナー知見を用い、合計区画数をエンジンへ渡します。実ゲームの長時間稼働との照合は公開後の継続検証です。

## 保存・プライバシー
倉庫全データと手動順、区画内訳、両パイオニア、職種率、目標、高品質優先をlocalStorageへ保存します。確認付き全削除は倉庫だけを消し、農園設定を残します。
保存不可でも画面内の計算を継続できます。破損値は自動上書きせず保護します。3キーの一括トランザクション・複数タブ競合の包括保証はありません。
保存はブラウザー/URLオリジンごとで、同期やローカル試用からの自動移行はありません。以前保存されていなかった設定は一度再入力が必要です。
実行時の外部API・CDN・解析・広告・画像送信・バックエンド・アカウント登録はありません。静的ファイルの配信とホスティング側のアクセスログは別です。

## 開発・検証
Node.js 22以上。製品ランタイム依存なし。HTTP経由で開いてください（file://直開きには非対応）。

```powershell
npm run dev
# http://127.0.0.1:4173
npm test
npm run benchmark
python tests/audit_publication.py --history
```

ブラウザ試験は既存のPlaywright Coreと対応ブラウザを指定します。製品依存や自動インストールは追加しません。

```powershell
npm run test:browser -- --playwright-path="<playwright-core>" --executable="<browser-executable>" --name=chrome --base-path=/azupro-seed-planner/
```

--engine=firefox/webkit、--urlで本番URL、--outputでGit除外の結果フォルダーを指定できます。Firefoxのスマートフォン試験は画面幅/タッチ相当、WebKitはSafari相当エンジンで、実機Safariではありません。[品質確認](QA-REPORT.md)を参照。

## 構成と権利
- docs/: Pages公開元。HTML/CSS/ES modules/JSON/SVG。
- docs/js/: 計算、倉庫、区画、設定保存、UIを分離。
- docs/data/: 12作物と104画像登録枠。bagOrderは表示用、保存ID/手動順位とは独立。
- tests/: 単体・ブラウザ・公開監査。結果とテスト用ランタイムはGit除外。
- research/: 計算の前提を説明する公開用概要のみ。観測生データや非公開DBは含みません。

ゲーム画像は同梱せず、独自の植物SVGと文字で代替します。ゲーム画像・名称・第三者著作物はMITの対象外です。公式画像の自動取得・ホットリンクは行いません。
[仕様](SPECIFICATION.md) · [公開手順](RELEASE.md) · [権利確認](RIGHTS-REVIEW.md) · [履歴](CHANGELOG.md)
