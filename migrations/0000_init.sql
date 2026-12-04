CREATE TABLE `claims` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`participant_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "claims_quantity_positive" CHECK("claims"."quantity" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `claims_item_participant` ON `claims` (`item_id`,`participant_id`);--> statement-breakpoint
CREATE INDEX `claims_participant_id` ON `claims` (`participant_id`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`sheet_id` text NOT NULL,
	`name` text NOT NULL,
	`required` integer NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`sheet_id`) REFERENCES `sheets`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "items_required_positive" CHECK("items"."required" > 0)
);
--> statement-breakpoint
CREATE INDEX `items_sheet_id` ON `items` (`sheet_id`,`position`);--> statement-breakpoint
CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`sheet_id` text NOT NULL,
	`display_name` text NOT NULL,
	`key_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`sheet_id`) REFERENCES `sheets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participants_key_hash_unique` ON `participants` (`key_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `participants_sheet_display_name` ON `participants` (`sheet_id`,`display_name`);--> statement-breakpoint
CREATE TABLE `sheets` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`organizer_token_hash` text NOT NULL,
	`participant_token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sheets_organizer_token_hash_unique` ON `sheets` (`organizer_token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `sheets_participant_token_unique` ON `sheets` (`participant_token`);