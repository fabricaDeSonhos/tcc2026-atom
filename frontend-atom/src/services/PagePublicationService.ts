import type { JSONContent } from '@tiptap/core'
import type { RelationTarget } from 'cubs-database'
import { apiService } from './ApiService'
import type { DocumentFormDefinition, FormSubmissionResult } from './FormService'

export interface PagePublicationStatus {
  id: string
  keyHint: string
  version: number
  published: boolean
  updatedAt: string
  key?: string
}

export type PagePublicationAction = 'publish' | 'update' | 'rotate'

export interface PublishedPage {
  title: string | null
  content: JSONContent | null
  version: number
  forms: Record<string, DocumentFormDefinition | null>
}

const headers = (key: string) => ({ 'X-Cubs-Page-Capability': key })

export const pagePublicationService = {
  status: (pageId: string) => apiService.get<PagePublicationStatus | null>(`/pages/${pageId}/publication`),
  publish: (pageId: string, mode: PagePublicationAction) =>
    apiService.post<PagePublicationStatus>(`/pages/${pageId}/publication`, { mode }),
  revoke: (pageId: string) => apiService.delete<void>(`/pages/${pageId}/publication`),
  read: (id: string, key: string) => apiService.getPublic<PublishedPage>(`/public-pages/${id}`, { headers: headers(key) }),
  submit: (id: string, key: string, viewId: string, version: number, requestId: string,
    fields: Array<{ key: string; value: unknown }>) =>
    apiService.postPublic<FormSubmissionResult>(`/public-pages/${id}/forms/${viewId}/submissions`,
      { version, fields }, { headers: { ...headers(key), 'Idempotency-Key': requestId } }),
  relationOptions: (id: string, key: string, viewId: string, fieldKey: string,
    options: { search?: string; cursor?: string; limit?: number }) => {
    const params = new URLSearchParams()
    if (options.search) params.set('search', options.search)
    if (options.cursor) params.set('cursor', options.cursor)
    if (options.limit !== undefined) params.set('limit', String(options.limit))
    return apiService.getPublic<{ items: RelationTarget[]; nextCursor: string | null }>(
      `/public-pages/${id}/forms/${viewId}/fields/${encodeURIComponent(fieldKey)}/relation-options?${params}`,
      { headers: headers(key) },
    )
  },
}
