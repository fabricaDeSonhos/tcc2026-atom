export interface ColumnLockEditorDto {
  id: string;
  name: string | null;
  email: string;
}

export interface ColumnLockConfigurationDto {
  locks: Record<string, { userIds: string[] }>;
  canManage: boolean;
  editors: ColumnLockEditorDto[];
  /** Pessoas com leitura na database; elegíveis para "Quem pode ver?". */
  viewers: ColumnLockEditorDto[];
}

export interface ViewViewersResultDto {
  viewId: string;
  viewers: { userIds: string[] } | null;
  /** Snapshot pós-commit, publicado no realtime como `view-updated`. */
  data: Record<string, unknown>;
}
