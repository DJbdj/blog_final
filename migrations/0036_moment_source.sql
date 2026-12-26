-- Optional external source metadata on Moments so imported entries (such as X
-- posts) carry their origin, original link, and an idempotency key without
-- changing native Moments (where all three columns remain NULL).
ALTER TABLE `moments` ADD `source` text;
--> statement-breakpoint
ALTER TABLE `moments` ADD `external_id` text;
--> statement-breakpoint
ALTER TABLE `moments` ADD `external_url` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `moments_source_external_id_idx`
	ON `moments` (`source`, `external_id`)
	WHERE `source` IS NOT NULL AND `external_id` IS NOT NULL;
