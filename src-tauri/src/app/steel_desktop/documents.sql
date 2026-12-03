CREATE TABLE IF NOT EXISTS steel_desktop_documents (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    message_id TEXT,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_bytes BLOB NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('processing', 'ready', 'failed')),
    error_message TEXT NOT NULL DEFAULT '',
    chunk_count INTEGER NOT NULL DEFAULT 0,
    token_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS steel_desktop_documents_session
    ON steel_desktop_documents(session_id, message_id, created_at);

CREATE TABLE IF NOT EXISTS steel_desktop_chunks (
    id INTEGER PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    text TEXT NOT NULL,
    location TEXT NOT NULL,
    UNIQUE(document_id, ordinal)
);

CREATE TRIGGER IF NOT EXISTS steel_desktop_document_delete AFTER DELETE ON steel_desktop_documents BEGIN
    DELETE FROM knowledge_chunks_fts
        WHERE workspace_id = 'steel-desktop-documents' AND document_id = old.id;
END;
