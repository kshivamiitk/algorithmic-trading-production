ALTER TABLE `strategies` ADD `kill_switch` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `trade_orders` ADD `filled_quantity` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `trade_orders` ADD `status_message` text;