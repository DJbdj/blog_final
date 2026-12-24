-- Aggregated first-party view counters populated by `/api/send` alongside Umami
-- forwarding. Only daily and cumulative integer counts are stored (no visitor
-- identifiers or raw events), allowing Umami Cloud Hobby sites without REST API
-- access to derive 30-day popularity, daily traffic trends, and all-time Post
-- views locally.
CREATE TABLE `site_daily_views` (
	`day_utc` integer PRIMARY KEY NOT NULL,
	`views` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `post_daily_views` (
	`post_id` integer NOT NULL,
	`day_utc` integer NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`post_id`, `day_utc`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `post_daily_views_day_utc_idx` ON `post_daily_views` (`day_utc`);
--> statement-breakpoint
CREATE TABLE `post_total_views` (
	`post_id` integer PRIMARY KEY NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade
);
