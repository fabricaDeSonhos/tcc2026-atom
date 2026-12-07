import {Table,Column,Default,Integer,Json,Check,Index} from '@cubs/rqlite-client/schema';
import {BaseSchema} from './Base.schema.js';

/**
 * Outbox durável. Persistir a notificação não depende da disponibilidade SMTP.
 * A identidade é a mesma `dedupe_key` da notificação (ou do e-mail avulso de um
 * Flow), então reenviar o mesmo fato não duplica a entrega.
 */
@Table('notification_deliveries')
@Check("channel IN ('email')")
@Check("status IN ('pending','processing','sent','failed')")
@Check("attempts >= 0")
@Index("idx_notification_deliveries_dedupe_channel", ["dedupe_key","channel"], {"unique":true})
@Index("idx_notification_deliveries_due", ["status","next_attempt_at"])
export class NotificationDeliverySchema extends BaseSchema {
  @Column()
  dedupe_key!: string;

  @Column() @Default('email')
  channel!: string;

  @Column() @Default('pending')
  status!: string;

  @Column() @Integer() @Default(0)
  attempts!: number;

  @Column() @Json() @Default("{}")
  payload!: Record<string, unknown>;

  @Column() @Default(null)
  next_attempt_at!: string | null;

  @Column() @Default(null)
  locked_at!: string | null;

  @Column() @Default(null)
  sent_at!: string | null;

  @Column() @Default(null)
  provider_message_id!: string | null;

  @Column() @Default(null)
  last_error!: string | null;
}
