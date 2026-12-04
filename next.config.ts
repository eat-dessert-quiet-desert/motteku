import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // vinext では PageProps / LayoutProps の型（`vinext typegen`）だけが効き、Link の href の型は作られない。
  // href は lib/href.ts の関数だけで作る（docs/architecture.md「vinext が対応していないもの」）。
  typedRoutes: true,
};

export default nextConfig;
