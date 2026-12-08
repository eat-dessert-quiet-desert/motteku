# エージェントの歯止めと Codex への渡し方

Claude Code と Codex の両方で、同じ指示・skill・歯止めが効くようにしてある。決定は `CLAUDE.md`、手順は skill、ここは仕組みと理由。

## 歯止めの一覧

取り消せない操作と、全 worktree に効く操作を、2段で止める。

1. **`.claude/settings.json` の deny / ask**: 先頭一致で止める。Codex には `.codex/rules/claude-permissions.rules` に写してある。
2. **PreToolUse のフック（`.claude/hooks/`）**: コマンドを `unbash` で構文解析し、`&&` の後ろ・`$(…)` の中・`bash -c` の本文・`sudo` などの包みの中まで見て止める。先頭一致で書けない形はここが受け持つ。

| 止めるもの                                                                            | 理由                                                                                         | 置き場                                        |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------- |
| PR のマージ（`gh pr merge`・`gh api` のマージ系）と `main` への push                  | 入れてよいかの判断はエージェントから見えない                                                 | settings の deny・`checks/merge.ts`           |
| `.env*`・`.dev.vars*` の読み書き（雛形の `*.example` は通す）                         | 秘密の値をエージェントの文脈に入れない                                                       | settings の deny・`checks/secret-files.ts`    |
| `git stash`・`git config` の書き込み・本体のクローンでのブランチ切り替え              | 全 worktree で共有している                                                                   | `checks/shared-git.ts`                        |
| 名前一致の `pkill` / `killall`（自分の worktree に絞れていないもの）                  | 別の worktree や人の dev サーバーまで落とす                                                  | `checks/local-cleanup.ts`                     |
| 重い判断（新しい依存・テーブル・層）を含むのに設計メモへのリンクが無い `gh pr create` | 設計メモを書かずに入れた跡になる（`docs/design-memo.md`）                                    | `checks/design-memo.ts`                       |
| 本文に `Closes #<番号>`（閉じない PR は `Refs #<番号>`）が無い `gh pr create`         | マージしても issue が閉じない。警告を挟まず最初から止める（直し方が1行で済む）               | `checks/closes-issue.ts`                      |
| 本文が 1,500 字（HTML コメントを除く）を超える `gh pr create`                         | 本文は squash で `main` の履歴になり、後で読むのはエージェント。削れば済むので警告を挟まない | `checks/pr-body-length.ts`                    |
| issue・リポジトリ・リリースの削除、コメントの `--delete-last`                         | 取り消せない                                                                                 | settings の deny                              |
| Playwright で本番のホスト（`motteku.<…>.workers.dev`）を開く・叩く                    | ログイン無しで実在の集まりの表を書き換えられる                                               | `checks/prod-browser.ts`（`docs/browser.md`） |
| デプロイと `wrangler secret`                                                          | 本番に効く。人がその場で判断する                                                             | settings の ask                               |

フックは判定できないとき（入力が壊れている・構文が解析できない）は何もせず通す。フックの故障で日常の作業が止まる方が害が大きく、最後の砦は settings の deny にある。
網羅はしていない（変数で名前を組み立てれば通る）。塞ぐのはうっかりの操作で、意図的な回避は指示書で禁じている。

### 警告の段（止めずに回数を数える）

新しく止めたい操作は、まず警告で回して回数を見てから deny にする。警告は `checks/index.ts` の `WARNINGS` に登録し、当たるとコマンドは通したまま、文をエージェントの文脈に載せて1行残す。

| 警告するもの                                                                                                      | 理由                                                                                                                | 置き場                       |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| リポジトリ全体を見る `tsc` の直叩き（`pnpm exec tsc --noEmit` など。ファイル指定・`--version`・`--watch` は除く） | 重い工程の順番待ちを通らない（`docs/worktree.md`）。代わりは `pnpm typecheck`                                       | `checks/direct-tsc.ts`       |
| 画面（`app/`・`components/`）を触っていて、本文の「押した操作:」が空の `gh pr create`                             | `--body` で本文を渡すと、PR テンプレートの「画面を変えたとき」を見ずに作れる。節を読んで見せる（`docs/browser.md`） | `checks/verify-before-pr.ts` |

記録は本体のクローンの `.git/hook-warnings.log`（全 worktree で1本。コミットに入らない）で、1行が `日時<TAB>判定の名前<TAB>作業場所の名前`。コマンドの本文は残さない。回数は次で見る。

```bash
cut -f2 "$(git rev-parse --git-common-dir)/hook-warnings.log" | sort | uniq -c
```

deny に切り替えるときは、その判定を `WARNINGS` から `CHECKS` へ移し、例を `tests/agent/warnings.test.ts` から `hooks.test.ts` の MUST_DENY / MUST_ALLOW へ移す。

もう1つ、フックは `.claude/rules/*.md` を、その `paths:` に当たるファイルを Write や Bash で触ったときにも載せる（Claude Code は Read したときにしか載せないため）。

フックは1つの Node のプロセス（`pre-tool-use.ts`）にまとめてある。Bash を呼ぶたびに判定の数だけ Node を起こさないため。
Stop のフックは `stop.ts`（保存まで押していない画面確認・dev サーバーの立てっぱなし・Playwright のブラウザの閉じ忘れ。`docs/browser.md`）。
動かす Node は `devEngines.runtime` で入る `node_modules/.bin/node`（`.claude/hooks/run.sh`）。

## Codex への渡し方

| Claude Code                        | Codex                                   | 渡し方                                                        |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| `CLAUDE.md`                        | `AGENTS.md`                             | シンボリックリンク                                            |
| `.claude/skills/`                  | `.agents/skills/`                       | シンボリックリンク                                            |
| settings の Bash の deny / ask     | `.codex/rules/claude-permissions.rules` | 手で写す（漏れはテストが落とす）                              |
| settings の hooks                  | `.codex/hooks.json`                     | `.codex/hooks/claude-hooks.sh` が毎回 settings を読んで流す   |
| 道具の名前（`EnterWorktree` など） | —                                       | `.codex/config.toml` の `developer_instructions` で読み替える |

`.codex/hooks.json` は変えない。Codex は hook の宣言が変わるたびに、人の信頼（`/hooks`）をやり直させるため。

## 出し先（Claude か Codex か）

`node scripts/delegate-target.ts` が、Codex の CLI があって使用率が 80% 未満なら `codex`、それ以外は `claude` を返す。
使用率は Codex が手元に残すセッションの記録（`~/.codex/sessions/`）の、いちばん新しい `rate_limits` から読む。

## 人がやること

- Codex で、このリポジトリの hook を信頼する（Codex の `/hooks`）。`.codex/hooks.json` を変えない限り1回でよい。
- PR のレビューとマージ（いまは人が Squash and merge を押す）。
- デプロイと、本番の秘密の値の登録。デプロイの前に、`.env.example` を写した `.env` にデプロイ先のアカウント ID を書く（無いと `pnpm run deploy` が止まる。手元のログインでそのアカウントを使えなければ `cf` が止まる）。
