import {Table, Column, CreatedAt, UpdatedAt, Default, Integer, PrimaryKey, ForeignKey, Check, Index, Unique} from '@cubs/rqlite-client/schema';
import {IdentitySchema} from './Base.schema.js';

/** Conversa direta (dois membros de um workspace) ou de página. */
@Table('chat_conversations')
@Check("(kind = 'direct' AND workspace_id IS NOT NULL AND page_id IS NULL AND direct_user_a_id IS NOT NULL AND direct_user_b_id IS NOT NULL AND direct_user_a_id < direct_user_b_id) OR (kind = 'page' AND page_id IS NOT NULL AND workspace_id IS NULL AND direct_user_a_id IS NULL AND direct_user_b_id IS NULL)")
@Check('last_position >= 0')
@ForeignKey({columns: ['workspace_id'], table: 'workspaces', references: ['id']})
@ForeignKey({columns: ['page_id'], table: 'pages', references: ['id']})
@ForeignKey({columns: ['direct_user_a_id'], table: 'users', references: ['id']})
@ForeignKey({columns: ['direct_user_b_id'], table: 'users', references: ['id']})
@Index('idx_chat_conversations_page', ['page_id'], {unique: true})
@Index('idx_chat_conversations_direct', ['workspace_id', 'direct_user_a_id', 'direct_user_b_id'], {unique: true})
@Index('idx_chat_conversations_direct_peer', ['workspace_id', 'direct_user_b_id'])
export class ChatConversationSchema extends IdentitySchema {
  @Column()
  kind!: string;

  @Column() @Default(null)
  workspace_id!: string | null;

  @Column() @Default(null)
  page_id!: string | null;

  @Column() @Default(null)
  direct_user_a_id!: string | null;

  @Column() @Default(null)
  direct_user_b_id!: string | null;

  @Column() @Integer() @Default(0)
  last_position!: number;

  @CreatedAt()
  created_at!: string;
}

/** Thread principal (`block_id` nulo) ou de comentário em um bloco do documento. */
@Table('chat_threads')
@Check('block_id IS NULL OR length(block_id) BETWEEN 1 AND 128')
@ForeignKey({columns: ['conversation_id'], table: 'chat_conversations', references: ['id'], onDelete: 'CASCADE'})
@Unique(['id', 'conversation_id'])
@Index('idx_chat_threads_block', ['conversation_id', 'block_id'], {unique: true})
@Index('idx_chat_threads_main', ['conversation_id'], {unique: true, where: 'block_id IS NULL'})
export class ChatThreadSchema extends IdentitySchema {
  @Column()
  conversation_id!: string;

  @Column() @Default(null)
  block_id!: string | null;

  @CreatedAt()
  created_at!: string;
}

@Table('chat_messages')
@Check('position > 0')
@Check('length(body) BETWEEN 1 AND 4000')
@ForeignKey({columns: ['thread_id', 'conversation_id'], table: 'chat_threads', references: ['id', 'conversation_id'], onDelete: 'CASCADE'})
@ForeignKey({columns: ['author_user_id'], table: 'users', references: ['id']})
@Index('idx_chat_messages_client', ['author_user_id', 'client_message_id'], {unique: true})
@Index('idx_chat_messages_position', ['conversation_id', 'position'], {unique: true})
@Index('idx_chat_messages_thread_position', ['thread_id', 'position'])
export class ChatMessageSchema extends IdentitySchema {
  @Column()
  conversation_id!: string;

  @Column()
  thread_id!: string;

  @Column()
  author_user_id!: string;

  @Column()
  client_message_id!: string;

  @Column() @Integer()
  position!: number;

  @Column()
  body!: string;

  @CreatedAt()
  created_at!: string;
}

@Table('chat_read_states')
@PrimaryKey(['thread_id', 'user_id'])
@Check('last_read_position > 0')
@ForeignKey({columns: ['thread_id'], table: 'chat_threads', references: ['id'], onDelete: 'CASCADE'})
@ForeignKey({columns: ['user_id'], table: 'users', references: ['id'], onDelete: 'CASCADE'})
export class ChatReadStateSchema {
  @Column()
  thread_id!: string;

  @Column()
  user_id!: string;

  @Column() @Integer()
  last_read_position!: number;

  @UpdatedAt()
  updated_at!: string;
}
