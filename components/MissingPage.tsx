import { CREATE_LABEL } from "../lib/copy/site.ts";
import { MISSING_TITLES } from "../lib/copy/errors.ts";
import { homePath } from "../lib/href.ts";
import { buttonClass } from "./field.ts";
import { Heading } from "./Heading.tsx";
import { Note } from "./Note.tsx";
import { SheetLayout } from "./sheets/SheetLayout.tsx";

export function MissingPage({ kind }: { kind: keyof typeof MISSING_TITLES }) {
  return (
    <SheetLayout>
      <title data-missing="">{MISSING_TITLES[kind]}</title>
      <Heading level={1} icon="failed">
        {MISSING_TITLES[kind]}
      </Heading>
      {kind === "sheet" && <Note why="誤操作防止">送ってくれた人に、リンクを確認してください。</Note>}
      <a className={buttonClass("secondary")} href={homePath()}>
        {CREATE_LABEL}
      </a>
    </SheetLayout>
  );
}
