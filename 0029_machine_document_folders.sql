CREATE TABLE machine_document_folders (
 id TEXT PRIMARY KEY NOT NULL,
 machine TEXT NOT NULL,
 name TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX machine_document_folders_name ON machine_document_folders(machine, name COLLATE NOCASE);
--> statement-breakpoint
ALTER TABLE machine_documents ADD folder TEXT REFERENCES machine_document_folders(id);
--> statement-breakpoint
ALTER TABLE machine_documents ADD content_type TEXT NOT NULL DEFAULT 'application/pdf';
