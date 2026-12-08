# docs の索引

決定は `CLAUDE.md` と `.claude/rules/`、手順は `.claude/skills/` にある。ここには理由・実測・人が読む手順を置く。
必要になったときに、次の「いつ読むか」に当たる1文書だけを開く。

- [github-settings.md](github-settings.md): GitHub の画面や API でしか持てない設定（ブランチの保護・マージ方式・ラベル・セキュリティ）を変えるとき、読み直すとき
- [agents.md](agents.md): エージェントの歯止め（フック・権限）を足す・直すとき、Codex で動かすとき、人がやることを確かめるとき
- [design-memo.md](design-memo.md): 設計メモを書くか迷うとき、書くとき、PR 前の点検をするとき、重い判断の線（フック）を変えるとき
- [selection.md](selection.md): 汎用の処理を自作する・ライブラリを足す前に引くとき、調べた結論を足すとき
- [architecture.md](architecture.md): ファイルの置き場や層を足す・変えるとき、寄せ先を作るとき、入れないと決めた機能や vinext の未対応を確かめるとき
- [db.md](db.md): スキーマを変えるとき（旧いコードを壊す変更を段に割るときも）、DB へ書く処理を足すとき、手元の D1 を作り直す・見本を入れるとき
- [testing.md](testing.md): テストを書くとき、テストの層や品質ゲートの工程・型と lint で落とす書き方を足す・変えるとき
- [browser.md](browser.md): ブラウザ（Playwright MCP）で画面を確かめる仕組みを直すとき、道具の癖（サイズ・自動操作で再現しないもの・プロファイル）を確かめるとき
- [worktree.md](worktree.md): worktree を作る・消す・片づかないとき、重い工程の順番待ちを確かめるとき
- [deploy.md](deploy.md): 本番へデプロイするとき、環境を足すとき、本番の CPU 時間・例外の記録・秘密を確かめるとき
