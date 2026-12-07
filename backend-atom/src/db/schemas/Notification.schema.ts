import {Table,Column,Default,Integer,Json,ForeignKey,Check,Index} from '@cubs/rqlite-client/schema';
import {BaseSchema} from './Base.schema.js';

/**
 * Fato visível para um usuário, separado em Caixa de entrada (`inbox`) e
 * Alertas (`alerts`). O conteúdo versionado vive em `payload`; a entrega por
 * e-mail fica isolada na outbox (`notification_deliveries`).
 */
@Table('notifications')
@Check("category IN ('inbox', 'alerts')")
@Check("json_valid(payload) AND json_type(payload) = 'object' AND payload_version > 0")
@ForeignKey({"columns":["workspace_id"],"table":"workspaces","references":["id"]})
@ForeignKey({"columns":["recipient_user_id"],"table":"users","references":["id"]})
@ForeignKey({"columns":["actor_user_id"],"table":"users","references":["id"]})
@Index("idx_notifications_dedupe_key", ["dedupe_key"], {"unique":true})
@Index("idx_notifications_recipient_category_created", ["recipient_user_id","workspace_id","category","created_at","id"])
@Index("idx_notifications_recipient_unread", ["recipient_user_id","workspace_id","read_at","category"])
export class NotificationSchema extends BaseSchema {
  @Column()
  workspace_id!: string;

  @Column()
  recipient_user_id!: string;

  @Column() @Default(null)
  actor_user_id!: string | null;

  @Column()
  category!: string;

  @Column()
  source!: string;

  @Column()
  type!: string;

  @Column()
  resource_type!: string;

  @Column()
  resource_id!: string;

  @Column() @Json()
  payload!: Record<string, unknown>;

  @Column() @Integer() @Default(1)
  payload_version!: number;

  @Column()
  dedupe_key!: string;

  @Column() @Default(null)
  read_at!: string | null;
}
