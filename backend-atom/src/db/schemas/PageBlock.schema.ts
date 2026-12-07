import { Column, Default, ForeignKey, Json, Table, Unique } from '@cubs/rqlite-client/schema';
import { BaseSchema } from './Base.schema.js';

@Table('page_blocks')
@ForeignKey({ columns: ['page_id'], table: 'pages', references: ['id'] })
@Unique(['page_id'])
export class PageBlockSchema extends BaseSchema {
  @Column()
  page_id!: string;

  @Column() @Json()
  content!: Record<string, unknown>;

  @Column() @Default(1)
  revision!: number;

  /** Estado Yjs (base64) do documento colaborativo; `null` até a 1ª sessão. */
  @Column() @Default(null)
  collaboration_state!: string | null;
}
