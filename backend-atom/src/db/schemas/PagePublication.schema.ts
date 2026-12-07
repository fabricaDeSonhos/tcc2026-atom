import {Table, Column, UpdatedAt, Default, Integer, Json, ForeignKey, Unique} from '@cubs/rqlite-client/schema';
import {IdentitySchema} from './Base.schema.js';

/** Snapshot público de uma página, acessado por chave (só o hash é persistido). */
@Table('page_publications')
@ForeignKey({columns: ['page_id'], table: 'pages', references: ['id'], onDelete: 'CASCADE'})
@Unique(['page_id'])
@Unique(['token_hash'])
export class PagePublicationSchema extends IdentitySchema {
  @Column()
  page_id!: string;

  @Column()
  token_hash!: string;

  @Column()
  key_hint!: string;

  @Column() @Default(null)
  encrypted_key!: string | null;

  @Column() @Integer() @Default(1)
  version!: number;

  @Column() @Json()
  snapshot!: Record<string, unknown>;

  @UpdatedAt()
  updated_at!: string;

  @Column() @Default(null)
  revoked_at!: string | null;
}
