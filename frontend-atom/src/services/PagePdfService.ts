import { apiService } from './ApiService';
import type { RecursiveColumn, RecursiveRelation } from '@/shared/recursive-template';
export interface PdfCatalog { children: { id: string; title: string | null }[]; columns: RecursiveColumn[]; relations: RecursiveRelation[] }
export const PDF_FONT_SIZES = ['small', 'medium', 'large'] as const;
interface PagePdfOptions {
  includePageTitle?: boolean;
  styleMentions?: boolean;
  marginMm?: number;
  fontSize?: typeof PDF_FONT_SIZES[number];
  mentionColor?: string;
}
export const pagePdfService = {
  catalog: (pageId: string) => apiService.get<PdfCatalog>(`/pages/${pageId}/pdf/catalog`),
  async generate(pageId: string, childIds?: string[], options: PagePdfOptions = {}, signal?: AbortSignal) {
    return apiService.postBinary(`/pages/${pageId}/pdf`, { ...(childIds && { childIds }), ...options }, signal);
  },
};
