# motteku

持ち寄りのある集まりで「何をいくつ持っていくか」を分け合う表。

幹事が「飲み物 6 本・紙皿 20 枚・氷 2 袋」のように品目と必要数を書いたリンクをグループに送る。
参加者が「飲み物を 2 本持っていく」を押すと、次に開いた人には「あと 4 本」と見える。

## 開発

Node の版は `.nvmrc`、パッケージマネージャは pnpm（版は `package.json` の `packageManager`）で決まる。

```sh
pnpm install
pnpm dev      # 開発サーバー
pnpm build    # Cloudflare Workers 向けの出力
```

## 構成

- [vinext](https://github.com/cloudflare/vinext)（Vite 上の Next.js 互換）＋ React 19 ＋ Tailwind CSS
- Cloudflare Workers ＋ D1
