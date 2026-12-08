import { MissingPage } from "../components/MissingPage.tsx";
import "./globals.css";

export default function GlobalNotFound() {
  return (
    <html lang="ja">
      <body>
        <main className="px-4 py-8">
          <MissingPage kind="page" />
        </main>
      </body>
    </html>
  );
}
