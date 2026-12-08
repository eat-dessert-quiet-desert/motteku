import type { ReactNode } from "react";
import { screenMetadata } from "../../../lib/copy/site.ts";

export const metadata = screenMetadata("participate");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
