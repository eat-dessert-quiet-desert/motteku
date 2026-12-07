CREATE TABLE `csp_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`directive` text NOT NULL,
	`blocked` text NOT NULL,
	`page` text NOT NULL,
	`source` text NOT NULL,
	`hits` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "csp_reports_hits_positive" CHECK("csp_reports"."hits" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `csp_reports_key` ON `csp_reports` (`day`,`directive`,`blocked`,`page`,`source`);