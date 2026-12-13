CREATE TABLE `conversations` (
	`id` varchar(24) NOT NULL,
	`sessionKey` varchar(64) NOT NULL,
	`title` varchar(160) NOT NULL DEFAULT 'Untitled',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` varchar(24) NOT NULL,
	`messageId` varchar(24) NOT NULL,
	`filename` varchar(190) NOT NULL,
	`mime` varchar(100) NOT NULL,
	`size` int NOT NULL DEFAULT 0,
	`content` mediumtext NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` varchar(24) NOT NULL,
	`conversationId` varchar(24) NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` mediumtext,
	`status` enum('running','done','error') NOT NULL DEFAULT 'done',
	`depth` enum('instant','extended'),
	`verifierEnabled` boolean NOT NULL DEFAULT true,
	`verificationStatus` enum('passed','revised','flagged','skipped'),
	`verificationIssues` text,
	`durationMs` int,
	`model` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`messageId` varchar(24) NOT NULL,
	`idx` int NOT NULL,
	`title` text,
	`url` varchar(1024) NOT NULL,
	`domain` varchar(190),
	`snippet` text,
	`cited` boolean NOT NULL DEFAULT false,
	`reachable` boolean,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `toolEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`messageId` varchar(24) NOT NULL,
	`seq` int NOT NULL DEFAULT 0,
	`name` varchar(32) NOT NULL,
	`argsSummary` text,
	`resultSummary` text,
	`status` enum('running','done','error') NOT NULL DEFAULT 'running',
	`durationMs` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `toolEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `conversations_session_idx` ON `conversations` (`sessionKey`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `files_message_idx` ON `files` (`messageId`);--> statement-breakpoint
CREATE INDEX `messages_conversation_idx` ON `messages` (`conversationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `sources_message_idx` ON `sources` (`messageId`,`idx`);--> statement-breakpoint
CREATE INDEX `tool_events_message_idx` ON `toolEvents` (`messageId`,`seq`);