CREATE INDEX `sheets_updated_at` ON `sheets` (`updated_at`);
--> statement-breakpoint
-- 既存の表には、更新日の記録を始める日から保存期間を丸ごと確保する。
UPDATE sheets SET updated_at = max(updated_at, CAST(unixepoch('subsec') * 1000 AS INTEGER));
--> statement-breakpoint
-- 同じ作成意図の再送は既存の一意制約で照合する。
CREATE TRIGGER sheets_capacity BEFORE INSERT ON sheets
WHEN NOT EXISTS (SELECT 1 FROM sheets WHERE organizer_token_hash = NEW.organizer_token_hash)
 AND EXISTS (SELECT 1 FROM sheets LIMIT 1 OFFSET 1999)
BEGIN
  SELECT RAISE(ABORT, 'MOTTEKU_CAPACITY');
END;
--> statement-breakpoint
CREATE TRIGGER participants_capacity BEFORE INSERT ON participants
WHEN NOT EXISTS (SELECT 1 FROM participants WHERE key_hash = NEW.key_hash)
 AND EXISTS (SELECT 1 FROM participants WHERE sheet_id = NEW.sheet_id LIMIT 1 OFFSET 199)
BEGIN
  SELECT RAISE(ABORT, 'MOTTEKU_CAPACITY');
END;
--> statement-breakpoint
CREATE TRIGGER items_activity_insert AFTER INSERT ON items
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = NEW.sheet_id;
END;
--> statement-breakpoint
CREATE TRIGGER items_activity_update AFTER UPDATE ON items
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = NEW.sheet_id;
END;
--> statement-breakpoint
CREATE TRIGGER items_activity_delete AFTER DELETE ON items
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = OLD.sheet_id;
END;
--> statement-breakpoint
CREATE TRIGGER claims_activity_insert AFTER INSERT ON claims
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = (SELECT sheet_id FROM items WHERE id = NEW.item_id);
END;
--> statement-breakpoint
CREATE TRIGGER claims_activity_update AFTER UPDATE ON claims
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = (SELECT sheet_id FROM items WHERE id = NEW.item_id);
END;
--> statement-breakpoint
CREATE TRIGGER claims_activity_delete AFTER DELETE ON claims
BEGIN
  UPDATE sheets SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = (SELECT sheet_id FROM items WHERE id = OLD.item_id);
END;
