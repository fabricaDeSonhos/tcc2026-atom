import {Table, Column, PrimaryKey, ForeignKey, Integer} from '@cubs/rqlite-client/schema';

/** Recibo idempotente de cada operação Yjs confirmada no documento. */
@Table('page_document_operations')
@PrimaryKey(['page_id', 'operation_id'])
@ForeignKey({columns: ['page_id'], table: 'page_blocks', references: ['page_id'], onDelete: 'CASCADE'})
export class PageDocumentOperationSchema {
  @Column()
  page_id!: string;

  @Column()
  operation_id!: string;

  @Column()
  actor_id!: string;

  @Column()
  fingerprint!: string;

  @Column() @Integer()
  revision!: number;
}
