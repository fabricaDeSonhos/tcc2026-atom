import {Table, Column, CreatedAt, Default, PrimaryKey, ForeignKey, Index} from '@cubs/rqlite-client/schema';

/** Atalho da barra do workspace para criar uma página a partir de uma view. */
@Table('workspace_toolbar_shortcuts')
@PrimaryKey(['workspace_id', 'page_id', 'view_id'])
@ForeignKey({columns: ['workspace_id'], table: 'workspaces', references: ['id'], onDelete: 'CASCADE'})
@ForeignKey({columns: ['page_id'], table: 'pages', references: ['id'], onDelete: 'CASCADE'})
@ForeignKey({columns: ['template_page_id'], table: 'pages', references: ['id'], onDelete: 'SET NULL'})
@Index('idx_workspace_toolbar_shortcuts_page', ['page_id'])
@Index('idx_workspace_toolbar_shortcuts_template', ['template_page_id'])
export class WorkspaceToolbarShortcutSchema {
  @Column()
  workspace_id!: string;

  @Column()
  page_id!: string;

  @Column()
  view_id!: string;

  @Column() @Default(null)
  template_page_id!: string | null;

  @Column()
  revision!: string;

  @Column()
  label!: string;

  @Column()
  icon!: string;

  @CreatedAt()
  created_at!: string;
}
