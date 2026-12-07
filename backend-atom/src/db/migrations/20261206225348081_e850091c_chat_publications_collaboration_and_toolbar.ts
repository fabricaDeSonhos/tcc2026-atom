// Frozen migration payload. Manual drafts require rqlite finalize migration.
export const migration = {
  "formatVersion": 1,
  "id": "20261206225348081_e850091c_chat_publications_collaboration_and_toolbar",
  "description": "chat publications collaboration and toolbar",
  "parentId": "20261025024712094_68ff1f26_add_page_favorites",
  "beforeSchemaHash": "ab976c81509f9b5d9913505883dd03a530df3a6b61b92c36d2951393c3a88aa8",
  "afterSchemaHash": "4ab4ff4cdbb78e36ef0d967f78612df6db38ab4ec0e1073d7ffcc54b7ca5066c",
  "checksum": "5468a8010b873afdcd7e3219df405161a8a5ca0553ca53124411f7b9da25349a",
  "requiredCapabilities": [
    "transactional-ddl"
  ],
  "risk": "safe",
  "state": "ready",
  "up": [
    "CREATE TABLE \"chat_conversations\" (\"id\" TEXT PRIMARY KEY NOT NULL, \"kind\" TEXT NOT NULL, \"workspace_id\" TEXT DEFAULT NULL, \"page_id\" TEXT DEFAULT NULL, \"direct_user_a_id\" TEXT DEFAULT NULL, \"direct_user_b_id\" TEXT DEFAULT NULL, \"last_position\" INTEGER NOT NULL DEFAULT 0, \"created_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK (length(id) = 26), CHECK ((kind = 'direct' AND workspace_id IS NOT NULL AND page_id IS NULL AND direct_user_a_id IS NOT NULL AND direct_user_b_id IS NOT NULL AND direct_user_a_id < direct_user_b_id) OR (kind = 'page' AND page_id IS NOT NULL AND workspace_id IS NULL AND direct_user_a_id IS NULL AND direct_user_b_id IS NULL)), CHECK (last_position >= 0), FOREIGN KEY (\"workspace_id\") REFERENCES \"workspaces\" (\"id\"), FOREIGN KEY (\"page_id\") REFERENCES \"pages\" (\"id\"), FOREIGN KEY (\"direct_user_a_id\") REFERENCES \"users\" (\"id\"), FOREIGN KEY (\"direct_user_b_id\") REFERENCES \"users\" (\"id\"))",
    "CREATE TABLE \"chat_threads\" (\"id\" TEXT PRIMARY KEY NOT NULL, \"conversation_id\" TEXT NOT NULL, \"block_id\" TEXT DEFAULT NULL, \"created_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (\"id\", \"conversation_id\"), CHECK (length(id) = 26), CHECK (block_id IS NULL OR length(block_id) BETWEEN 1 AND 128), FOREIGN KEY (\"conversation_id\") REFERENCES \"chat_conversations\" (\"id\") ON DELETE CASCADE)",
    "CREATE TABLE \"chat_messages\" (\"id\" TEXT PRIMARY KEY NOT NULL, \"conversation_id\" TEXT NOT NULL, \"thread_id\" TEXT NOT NULL, \"author_user_id\" TEXT NOT NULL, \"client_message_id\" TEXT NOT NULL, \"position\" INTEGER NOT NULL, \"body\" TEXT NOT NULL, \"created_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK (length(id) = 26), CHECK (position > 0), CHECK (length(body) BETWEEN 1 AND 4000), FOREIGN KEY (\"thread_id\", \"conversation_id\") REFERENCES \"chat_threads\" (\"id\", \"conversation_id\") ON DELETE CASCADE, FOREIGN KEY (\"author_user_id\") REFERENCES \"users\" (\"id\"))",
    "CREATE TABLE \"chat_read_states\" (\"thread_id\" TEXT NOT NULL, \"user_id\" TEXT NOT NULL, \"last_read_position\" INTEGER NOT NULL, \"updated_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (\"thread_id\", \"user_id\"), CHECK (last_read_position > 0), FOREIGN KEY (\"thread_id\") REFERENCES \"chat_threads\" (\"id\") ON DELETE CASCADE, FOREIGN KEY (\"user_id\") REFERENCES \"users\" (\"id\") ON DELETE CASCADE)",
    "CREATE TABLE \"page_document_operations\" (\"page_id\" TEXT NOT NULL, \"operation_id\" TEXT NOT NULL, \"actor_id\" TEXT NOT NULL, \"fingerprint\" TEXT NOT NULL, \"revision\" INTEGER NOT NULL, PRIMARY KEY (\"page_id\", \"operation_id\"), FOREIGN KEY (\"page_id\") REFERENCES \"page_blocks\" (\"page_id\") ON DELETE CASCADE)",
    "CREATE TABLE \"page_publications\" (\"id\" TEXT PRIMARY KEY NOT NULL, \"page_id\" TEXT NOT NULL, \"token_hash\" TEXT NOT NULL, \"key_hint\" TEXT NOT NULL, \"encrypted_key\" TEXT DEFAULT NULL, \"version\" INTEGER NOT NULL DEFAULT 1, \"snapshot\" TEXT NOT NULL, \"updated_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"revoked_at\" TEXT DEFAULT NULL, UNIQUE (\"page_id\"), UNIQUE (\"token_hash\"), CHECK (length(id) = 26), FOREIGN KEY (\"page_id\") REFERENCES \"pages\" (\"id\") ON DELETE CASCADE)",
    "CREATE TABLE \"workspace_toolbar_shortcuts\" (\"workspace_id\" TEXT NOT NULL, \"page_id\" TEXT NOT NULL, \"view_id\" TEXT NOT NULL, \"template_page_id\" TEXT DEFAULT NULL, \"revision\" TEXT NOT NULL, \"label\" TEXT NOT NULL, \"icon\" TEXT NOT NULL, \"created_at\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (\"workspace_id\", \"page_id\", \"view_id\"), FOREIGN KEY (\"workspace_id\") REFERENCES \"workspaces\" (\"id\") ON DELETE CASCADE, FOREIGN KEY (\"page_id\") REFERENCES \"pages\" (\"id\") ON DELETE CASCADE, FOREIGN KEY (\"template_page_id\") REFERENCES \"pages\" (\"id\") ON DELETE SET NULL)",
    "CREATE UNIQUE INDEX \"idx_chat_conversations_page\" ON \"chat_conversations\" (\"page_id\")",
    "CREATE UNIQUE INDEX \"idx_chat_conversations_direct\" ON \"chat_conversations\" (\"workspace_id\", \"direct_user_a_id\", \"direct_user_b_id\")",
    "CREATE INDEX \"idx_chat_conversations_direct_peer\" ON \"chat_conversations\" (\"workspace_id\", \"direct_user_b_id\")",
    "CREATE UNIQUE INDEX \"idx_chat_messages_client\" ON \"chat_messages\" (\"author_user_id\", \"client_message_id\")",
    "CREATE UNIQUE INDEX \"idx_chat_messages_position\" ON \"chat_messages\" (\"conversation_id\", \"position\")",
    "CREATE INDEX \"idx_chat_messages_thread_position\" ON \"chat_messages\" (\"thread_id\", \"position\")",
    "CREATE UNIQUE INDEX \"idx_chat_threads_block\" ON \"chat_threads\" (\"conversation_id\", \"block_id\")",
    "CREATE UNIQUE INDEX \"idx_chat_threads_main\" ON \"chat_threads\" (\"conversation_id\") WHERE block_id IS NULL",
    "ALTER TABLE \"organizations\" ADD COLUMN \"template\" TEXT DEFAULT NULL",
    "ALTER TABLE \"page_blocks\" ADD COLUMN \"collaboration_state\" TEXT DEFAULT NULL",
    "CREATE INDEX \"idx_workspace_toolbar_shortcuts_page\" ON \"workspace_toolbar_shortcuts\" (\"page_id\")",
    "CREATE INDEX \"idx_workspace_toolbar_shortcuts_template\" ON \"workspace_toolbar_shortcuts\" (\"template_page_id\")"
  ]
} as const;
