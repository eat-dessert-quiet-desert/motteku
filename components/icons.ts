/**
 * 意味 → アイコンの対応表（仕様 ui-parts の UI19）。アイコンのライブラリ（lucide-react）を import してよいのはこのファイルだけ
 * （lint が落とす）。画面は意味の名前で指すので、同じ意味に別の絵を当てる揺れが出ない。
 */
import {
  CircleAlert,
  CircleCheck,
  Copy,
  KeyRound,
  ListChecks,
  LoaderCircle,
  Minus,
  Pencil,
  Plus,
  Send,
  Share2,
  Trash2,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

export const ICONS = {
  /** 表そのもの（表題・品目の一覧）。 */
  sheet: ListChecks,
  /** 行を足す・数を増やす。 */
  add: Plus,
  /** 数を減らす。 */
  decrease: Minus,
  /** 行を取り除く。 */
  remove: Trash2,
  /** 作る・送る。 */
  submit: Send,
  /** 配る（端末の共有）。 */
  share: Share2,
  /** 写す（クリップボード）。 */
  copy: Copy,
  /** 写し終えた・通った。 */
  done: CircleCheck,
  /** 変更した数をまだ送っていない。 */
  editing: Pencil,
  /** 送信中。 */
  pending: LoaderCircle,
  /** 通らなかった。 */
  failed: CircleAlert,
  /** 閉じる。 */
  close: X,
  /** 幹事用リンク（人に渡さない鍵）。 */
  organizerLink: KeyRound,
  /** 参加用リンク（配るもの）。 */
  participantLink: Users,
  /** 参加者（自分の表示名）。 */
  participant: User,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;
