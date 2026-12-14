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


# v1.2.0 正式公開手順
2026-12-12、オーナーがPhase 7.1～7.3-Aの実装・UIと実機確認を承認し、Phase 7.4の正式公開工程を明示承認。既存v1.0.0・v1.1.0のタグ/Release/公開履歴を保全し、履歴改変・force pushを行わない。

正式版表記・資料とPUBLIC-CANDIDATES-v1.2.jsonを確定し、全差分・資産23枚の同一性・機微情報・到達可能履歴を監査する。適切な単位でcommitし、最終commitのNode/4ブラウザ回帰・通信/配置を検証。mainへfast-forward統合してorigin/mainへpushする。Pagesの公開commitと配信内容を確認し、本番4ブラウザを検証してから注釈付きv1.2.0タグを作成・push、GitHub Releaseを作成する。HEAD/origin/main/タグ/Pagesを照合し、clean状態を確認する。

重大な問題があれば公開を停止する。本番の重大問題はタグ・Release作成前に停止し復旧方針を報告する。正式公開のオーナー承認は権利者の許諾や法的確定を意味しない。認識専用23枚と既存権利記録を維持する。Ⅱは未検証の暫定乗算モデル（実効9.75%短縮）であり、将来研究で変更され得る。画像認識精度の改善を今回の変更として記載しない。

監査: `python tests/audit_candidate.py`、`python tests/audit_publication.py --history`。現行の公開対象はPUBLIC-CANDIDATES-v1.2.jsonを優先し、以前のマニフェストは各版の履歴記録として維持する。対象外のローカル到達不能Gitオブジェクトと、pushされる到達可能履歴を区別する。


# v1.3.0 正式公開手順
2026-12-15、Phase8.5の明示承認により実施。画像認識・第三報/保存互換・UUID・リリース整備を独立commitに分け、最終候補を回帰/資産監査する。PUBLIC-CANDIDATES-v1.3.jsonを現行許可リストとし旧manifestは履歴として保全。実commit後・push前にHEAD/予定タグの全到達可能履歴と旧27blobの到達不能を再監査する。承認されたmainと注釈付きv1.3.0タグのみ通常pushし、Release/Pages commit/配信bytes/本番回帰/公開履歴の一致を確認してから完了とする。force/all/mirror push・旧blob削除・履歴書換はしない。

Android限定追加確認はオーナー操作チェックリストと自動QAを証拠とする条件付き完了。追加診断JSON照合は未実施。診断ヘルパーは非公開で正式配布へ含めず、製品の保存/復元とは分離する。最終証跡はローカルのリリース検証資料に保全。


# v1.3.1 正式公開手順
2026-12-15、Phase9.0のGOとPhase9.1公開を明示承認。実装と正式版整備を独立commitに分け、PUBLIC-CANDIDATES-v1.3.1.jsonと版表記、Node347、Phase9.0の588ブラウザチェック基準と保全hashを確認する。実commit後・push前にHEADと実注釈tagの公開履歴/資産を監査し、mainとv1.3.1だけを通常pushする。Pages/HEAD/tag/配信57ファイル一致、PCの移行・保存復元・画像/undoと公開clone全object監査を確認してから完了とする。画像研究・全数理独立再検証・モバイル実機は繰り返さない。旧ローカルobjectは保全し履歴書換/削除は行わない。
