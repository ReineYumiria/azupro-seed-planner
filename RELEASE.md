# v1.0.0 公開記録・再現手順
2026-12-06、オーナーの実画面最終承認と設計レビューGOによりPhase 2確定・Phase 3〜5・正式公開を一括承認。

1. Phase 2を独立コミットに確定し、全回帰を再実行。
2. 保存異常系とChrome/Edge/Firefox/WebKit、PC/モバイル幅を検証。
3. v1.0.0表記、MIT、非公式表示、公開用文書・資産/履歴監査を整備。
4. 元の開発履歴は非公開バックアップへ保全。公開禁止のローカルパス/非公開参照URLを含む文書だけを除去した履歴を公開し、コミット順・機能差分を維持する。公開版のハッシュは元のローカル版と異なる。
5. mainをPublicのReineYumiria/azupro-seed-plannerへpushし、Pagesをmainの/docsへ設定。
6. Pagesが対象mainをbuiltにした後、デプロイファイルとGitの一致・本番ブラウザ操作を確認。
7. 注釈付きv1.0.0タグをmainへ付与しpush、GitHub Releaseを作成。
8. 公開cloneの全Gitオブジェクトを監査し、HEAD/origin/main/タグ・クリーンな状態を確認。

公開: https://reineyumiria.github.io/azupro-seed-planner/
リポジトリ: https://github.com/ReineYumiria/azupro-seed-planner
Release: https://github.com/ReineYumiria/azupro-seed-planner/releases/tag/v1.0.0

監査: python tests/audit_publication.py --history。新規公開cloneでは--all-objectsも実行。PUBLIC-FILES.jsonは配布対象ファイルの許可リスト。ゲーム画像・生研究・DB・認証情報・テスト出力・テストランタイム・私的バックアップは非同梱。
最終結果はQA-REPORT.mdとGitHub Releaseノートへ記録する。本番確認前にリリース済みとは扱わない。
