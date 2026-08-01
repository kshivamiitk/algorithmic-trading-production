CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`action` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text,
	`outcome` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`ip_hash` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `audit_user_created_idx` ON `audit_events` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `broker_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`broker` text DEFAULT 'zerodha' NOT NULL,
	`broker_user_id` text,
	`encrypted_access_token` text,
	`token_iv` text,
	`access_token_expires_at` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`last_synced_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `broker_user_unique` ON `broker_connections` (`user_id`,`broker`);--> statement-breakpoint
CREATE INDEX `broker_status_idx` ON `broker_connections` (`status`);--> statement-breakpoint
CREATE TABLE `strategies` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`symbol` text NOT NULL,
	`mode` text DEFAULT 'paper' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`allocated_capital` real DEFAULT 0 NOT NULL,
	`max_daily_loss_pct` real DEFAULT 2 NOT NULL,
	`max_position_pct` real DEFAULT 20 NOT NULL,
	`max_orders_per_minute` integer DEFAULT 5 NOT NULL,
	`paper_trades` integer DEFAULT 0 NOT NULL,
	`paper_win_rate` real DEFAULT 0 NOT NULL,
	`paper_pnl` real DEFAULT 0 NOT NULL,
	`approved_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategies_user_idx` ON `strategies` (`user_id`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text DEFAULT 'razorpay' NOT NULL,
	`provider_subscription_id` text NOT NULL,
	`plan` text NOT NULL,
	`status` text NOT NULL,
	`current_period_end` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_subscription_unique` ON `subscriptions` (`provider_subscription_id`);--> statement-breakpoint
CREATE INDEX `subscriptions_user_idx` ON `subscriptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `trade_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`strategy_id` text NOT NULL,
	`client_order_id` text NOT NULL,
	`broker_order_id` text,
	`symbol` text NOT NULL,
	`exchange` text DEFAULT 'NSE' NOT NULL,
	`side` text NOT NULL,
	`quantity` integer NOT NULL,
	`order_type` text NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`average_price` real,
	`realised_pnl` real,
	`error_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `client_order_unique` ON `trade_orders` (`client_order_id`);--> statement-breakpoint
CREATE INDEX `orders_user_created_idx` ON `trade_orders` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`theme` text DEFAULT 'terminal' NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`order_notifications` integer DEFAULT true NOT NULL,
	`risk_notifications` integer DEFAULT true NOT NULL,
	`weekly_digest` integer DEFAULT true NOT NULL,
	`paper_mode_default` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`event_type` text NOT NULL,
	`payload_hash` text NOT NULL,
	`processed_at` integer NOT NULL
);
