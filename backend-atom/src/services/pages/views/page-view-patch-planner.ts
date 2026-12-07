import type { Schema } from "@/db/schemas/index";
import type { JsonRecord } from "@/services/types/json.types";
import type { PageViewPatchPlan } from "@/services/pages/views/types/page-view.types";
import { PageViewSnapshot } from "@/services/pages/views/page-view-snapshot";
import {
  isJsonRecord,
  isUlid,
  isSupportedViewKind,
  assertFormFlowColumn,
  assertHeatmapColumns,
  parseColumnWidths,
  parsePageViewFormConfig,
  parsePageViewHeatmapConfig,
  parsePageViewTitle,
  parseStringList,
  toColumnKeyEntities,
  valuesEqual,
} from "@/services/pages/views/page-view-parsers";
import { ViewFiltersValidationError } from "@/services/view-filters-v2";
import { collectReservedPublicKeys, reconcilePublicKeyMetadata } from "@/services/public-key";
import { readDeletedColumnKeys } from "@/services/filter-key-registry";
import { parseBoardPatch } from '@/services/pages/views/page-board-config';
import { emptyDashboard } from '@/contracts/dashboard';
import { parseDashboardConfig } from '@/services/pages/views/page-dashboard-config';

export class PageViewPatchPlanner {
  public plan(
    snapshot: PageViewSnapshot,
    columns: readonly Schema.PageColumn[],
    viewId: string,
    current: JsonRecord,
    raw: JsonRecord,
  ): PageViewPatchPlan {
    const patches: PageViewPatchPlan["patches"] = [];
    const set = (field: string, value: unknown) => {
      if (!valuesEqual(current[field], value)) {
        patches.push({ path: [viewId, field], value });
      }
    };

    if (raw.view !== undefined) {
      if (!isSupportedViewKind(raw.view)) {
        throw new ViewFiltersValidationError("Tipo de view inválido");
      }
      set("view", raw.view);
    }

    const targetKind = raw.view ?? current.view;
    if (raw.dashboard !== undefined) {
      if (targetKind !== 'dashboard') throw new ViewFiltersValidationError('Configuração incompatível com a visualização');
      const dashboard = parseDashboardConfig(raw.dashboard);
      set('dashboard', { ...dashboard, revision: dashboard.revision + 1 });
    } else if (targetKind === 'dashboard' && current.dashboard === undefined) set('dashboard', emptyDashboard());
    if (raw.board !== undefined) {
      const board = parseBoardPatch(raw.board, current.board, columns);
      const previous = isJsonRecord(current.board) ? current.board : {};
      for (const [field, value] of Object.entries(board)) {
        if (!valuesEqual(previous[field], value)) patches.push({ path: [viewId, 'board', field], value });
      }
    }
    const requestedForm = raw.form === undefined
      ? current.form
      : parsePageViewFormConfig(raw.form);
    if (targetKind === "form") {
      if (requestedForm === undefined) {
        throw new ViewFiltersValidationError("Configuração do formulário obrigatória");
      }
      const form = parsePageViewFormConfig(requestedForm);
      assertFormFlowColumn(form, columns);
      if (raw.form !== undefined) set("form", form);
    } else if (raw.form !== undefined) {
      throw new ViewFiltersValidationError("Configuração de formulário incompatível com a view");
    }
    const requestedHeatmap = raw.heatmap === undefined ? current.heatmap : parsePageViewHeatmapConfig(raw.heatmap);
    if (targetKind === 'heatmap') {
      if (requestedHeatmap === undefined) throw new ViewFiltersValidationError('Configuração do Mapa de calor obrigatória');
      const heatmap = parsePageViewHeatmapConfig(requestedHeatmap);
      assertHeatmapColumns(heatmap, columns);
      if (raw.heatmap !== undefined) set('heatmap', heatmap);
    } else if (raw.heatmap !== undefined) {
      throw new ViewFiltersValidationError('Configuração de Mapa de calor incompatível com a view');
    }

    if (raw.name !== undefined) {
      if (
        typeof raw.name !== "string" ||
        !raw.name.trim() ||
        raw.name.trim().length > 120
      ) {
        throw new ViewFiltersValidationError("Nome inválido");
      }
      const name = raw.name.trim();
      set("name", name);
      set(
        "urlKey",
        reconcilePublicKeyMetadata(
          name,
          "view",
          current.urlKey,
          collectReservedPublicKeys(snapshot.keyEntities(viewId), "view"),
          { forceRename: name !== current.name },
        ),
      );
    }

    if (raw.title !== undefined) {
      const title = parsePageViewTitle(raw.title);
      const reserved = collectReservedPublicKeys(
        toColumnKeyEntities(columns),
        "coluna",
      );
      readDeletedColumnKeys(snapshot.data).forEach((key) => reserved.add(key));
      const previousTitle = isJsonRecord(current.title) ? current.title : undefined;
      const publicKey = reconcilePublicKeyMetadata(
        title.column_name,
        "coluna",
        previousTitle?.publicKey,
        reserved,
        { forceRename: title.column_name !== previousTitle?.column_name },
      );
      set("title", { ...title, publicKey });
    }

    if (raw.createPageButtonLabel !== undefined) {
      const label = raw.createPageButtonLabel;
      if (typeof label !== "string" || label.trim().length > 80) {
        throw new ViewFiltersValidationError("Texto do botão de criar página inválido");
      }
      set("createPageButtonLabel", label.trim());
    }

    if (raw.defaultPageTemplateId !== undefined) {
      if (targetKind !== 'table' && targetKind !== 'grid') {
        throw new ViewFiltersValidationError('Modelo de página disponível para Tabela e Grid');
      }
      if (raw.defaultPageTemplateId !== null && !isUlid(raw.defaultPageTemplateId)) {
        throw new ViewFiltersValidationError('Modelo de página inválido');
      }
      set('defaultPageTemplateId', raw.defaultPageTemplateId);
    }

    if (raw.orderedHeaderCols !== undefined) {
      set(
        "orderedHeaderCols",
        parseStringList(raw.orderedHeaderCols, "Ordem de colunas"),
      );
    }
    if (raw.orderedRows !== undefined) {
      if (isJsonRecord(current.rowOrder) && current.rowOrder.version === 2) {
        throw new ViewFiltersValidationError('A ordem desta view usa movimentos por âncoras; recarregue a página');
      }
      set("orderedRows", parseStringList(raw.orderedRows, "Ordem de linhas"));
    }
    if (raw.columnWidths !== undefined) {
      set("columnWidths", parseColumnWidths(raw.columnWidths));
    }
    if (raw.tileSize !== undefined) {
      if (!["small", "medium", "large"].includes(raw.tileSize as string)) {
        throw new ViewFiltersValidationError("Tamanho dos cards inválido");
      }
      set("tileSize", raw.tileSize);
    }
    if (raw.gridShowPropertyLabels !== undefined) {
      if (typeof raw.gridShowPropertyLabels !== "boolean") {
        throw new ViewFiltersValidationError("Visibilidade dos nomes das propriedades da Grid inválida");
      }
      set("gridShowPropertyLabels", raw.gridShowPropertyLabels);
    }
    if (raw.dateColumnId !== undefined) {
      const column = isUlid(raw.dateColumnId)
        ? columns.find((candidate) => candidate.id === raw.dateColumnId)
        : undefined;
      if (!column || column.type !== "date") {
        throw new ViewFiltersValidationError("Coluna de data inválida");
      }
      set("dateColumnId", raw.dateColumnId);
    }
    if (raw.colorColumnId !== undefined) {
      if (raw.colorColumnId === null) {
        set("colorColumnId", null);
      } else {
        const column = isUlid(raw.colorColumnId)
          ? columns.find((candidate) => candidate.id === raw.colorColumnId)
          : undefined;
        if (!column || column.type !== "select") {
          throw new ViewFiltersValidationError("Coluna de cor inválida");
        }
        set("colorColumnId", raw.colorColumnId);
      }
    }
    for (const field of ['gridPropertyIds', 'calendarPropertyIds'] as const) {
      if (raw[field] === undefined) continue;
      const propertyIds = parseStringList(
        raw[field],
        "Propriedades visíveis",
      );
      if (
        propertyIds.some(
          (id) => !isUlid(id) || !columns.some((column) => column.id === id),
        )
      ) {
        throw new ViewFiltersValidationError(
          "Propriedades visíveis inválidas",
        );
      }
      set(field, propertyIds);
    }
    if (raw.calendarShowPropertyLabels !== undefined) {
      if (typeof raw.calendarShowPropertyLabels !== "boolean") {
        throw new ViewFiltersValidationError(
          "Visibilidade dos nomes das propriedades do calendário inválida",
        );
      }
      set("calendarShowPropertyLabels", raw.calendarShowPropertyLabels);
    }

    return { patches };
  }
}
