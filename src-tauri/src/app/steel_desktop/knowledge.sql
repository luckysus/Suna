CREATE TABLE IF NOT EXISTS steel_desktop_libraries (
    id TEXT PRIMARY KEY REFERENCES knowledge_bases(id) ON DELETE CASCADE,
    description TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    last_visited TEXT,
    archived_at TEXT
);

CREATE TABLE IF NOT EXISTS steel_desktop_folders (
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    PRIMARY KEY(library_id, path)
);

CREATE TABLE IF NOT EXISTS steel_desktop_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    UNIQUE(library_id, name)
);

CREATE TABLE IF NOT EXISTS steel_desktop_document_tags (
    document_id TEXT NOT NULL REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES steel_desktop_tags(id) ON DELETE CASCADE,
    PRIMARY KEY(document_id, tag_id)
);

CREATE INDEX IF NOT EXISTS steel_desktop_document_tags_tag ON steel_desktop_document_tags(tag_id);

CREATE TABLE IF NOT EXISTS steel_desktop_document_metadata (
    document_id TEXT PRIMARY KEY REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    content TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_library_options (
    library_id TEXT PRIMARY KEY REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    options TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_faq (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    entry TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS steel_desktop_faq_library ON steel_desktop_faq(library_id, updated_at, id);

CREATE VIRTUAL TABLE IF NOT EXISTS steel_desktop_faq_fts USING fts5(
    id UNINDEXED, library_id UNINDEXED, text, tokenize = 'unicode61'
);

CREATE TABLE IF NOT EXISTS steel_desktop_faq_vectors (
    faq_id TEXT NOT NULL REFERENCES steel_desktop_faq(id) ON DELETE CASCADE,
    input_hash TEXT NOT NULL,
    profile TEXT NOT NULL,
    vector BLOB NOT NULL,
    PRIMARY KEY(faq_id, input_hash)
);

CREATE TABLE IF NOT EXISTS steel_desktop_faq_imports (
    library_id TEXT PRIMARY KEY REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    result TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_knowledge_jobs (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    status TEXT NOT NULL,
    total INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_knowledge_job_inputs (
    job_id TEXT PRIMARY KEY REFERENCES steel_desktop_knowledge_jobs(id) ON DELETE CASCADE,
    body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_knowledge_job_completed (
    job_id TEXT NOT NULL REFERENCES steel_desktop_knowledge_jobs(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL,
    PRIMARY KEY(job_id, document_id)
);

CREATE TABLE IF NOT EXISTS steel_desktop_chunk_vectors (
    chunk_id INTEGER PRIMARY KEY REFERENCES steel_desktop_chunks(id) ON DELETE CASCADE,
    profile TEXT NOT NULL,
    vector BLOB NOT NULL
);

CREATE TRIGGER IF NOT EXISTS steel_desktop_chunk_vector_invalidate AFTER UPDATE OF text ON steel_desktop_chunks
    WHEN old.text <> new.text BEGIN
    DELETE FROM steel_desktop_chunk_vectors WHERE chunk_id = old.id;
END;

CREATE TABLE IF NOT EXISTS steel_desktop_wiki_pages (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    status TEXT NOT NULL,
    body TEXT NOT NULL,
    UNIQUE(library_id, slug)
);

CREATE TABLE IF NOT EXISTS steel_desktop_wiki_revisions (
    page_id TEXT NOT NULL REFERENCES steel_desktop_wiki_pages(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY(page_id, revision)
);

CREATE TABLE IF NOT EXISTS steel_desktop_wiki_folders (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    UNIQUE(library_id, path)
);

CREATE TABLE IF NOT EXISTS steel_desktop_wiki_issues (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES steel_desktop_wiki_pages(id) ON DELETE CASCADE,
    issue_type TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_wiki_drafts (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES steel_desktop_wiki_pages(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_entity_graph (
    document_id TEXT PRIMARY KEY REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    content_hash TEXT NOT NULL,
    body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_library_visibility (
    library_id TEXT PRIMARY KEY REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK(mode IN ('private', 'public'))
);

CREATE TABLE IF NOT EXISTS steel_desktop_document_visibility (
    document_id TEXT PRIMARY KEY REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    private INTEGER NOT NULL CHECK(private IN (0, 1))
);

CREATE TABLE IF NOT EXISTS steel_desktop_share_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    token_hash TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS steel_desktop_library_members (
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES steel_desktop_share_users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('viewer', 'editor', 'manager')),
    PRIMARY KEY(library_id, user_id)
);

CREATE TABLE IF NOT EXISTS steel_desktop_share_spaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE
);

CREATE TABLE IF NOT EXISTS steel_desktop_share_space_members (
    space_id TEXT NOT NULL REFERENCES steel_desktop_share_spaces(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES steel_desktop_share_users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('viewer', 'editor', 'admin')),
    PRIMARY KEY(space_id, user_id)
);

CREATE TABLE IF NOT EXISTS steel_desktop_share_space_libraries (
    space_id TEXT NOT NULL REFERENCES steel_desktop_share_spaces(id) ON DELETE CASCADE,
    library_id TEXT NOT NULL REFERENCES steel_desktop_libraries(id) ON DELETE CASCADE,
    permission TEXT NOT NULL CHECK(permission IN ('viewer', 'editor')),
    PRIMARY KEY(space_id, library_id)
);

CREATE TABLE IF NOT EXISTS steel_desktop_manual_sources (
    document_id TEXT PRIMARY KEY REFERENCES steel_desktop_documents(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    revision INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_mcp_publications (
    id TEXT PRIMARY KEY,
    settings TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_used_at TEXT,
    minute_bucket INTEGER NOT NULL DEFAULT 0,
    minute_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS steel_desktop_knowledge_agents (
    id TEXT PRIMARY KEY,
    revision INTEGER NOT NULL,
    settings TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steel_desktop_knowledge_api_keys (
    id TEXT PRIMARY KEY,
    revision INTEGER NOT NULL,
    settings TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    minute_bucket INTEGER NOT NULL DEFAULT 0,
    minute_count INTEGER NOT NULL DEFAULT 0
);
