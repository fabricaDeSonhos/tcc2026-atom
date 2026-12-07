type ScalarFilterType = 'numeric' | 'text' | 'checkbox';

/** Pick the scalar comparison supported by the saved output, including nullable branches. */
export function formulaFilterType(resultType: unknown): ScalarFilterType | undefined {
  if (!resultType || typeof resultType !== 'object') return undefined;
  const type = resultType as { kind?: string; item?: unknown; options?: unknown[] };
  switch (type.kind) {
    case 'number': return 'numeric';
    case 'text': return 'text';
    case 'boolean': return 'checkbox';
    case 'chip': return formulaFilterType(type.item);
    case 'union': {
      const options = Array.isArray(type.options) ? type.options.map(formulaFilterType) : [];
      // A text fallback such as "" should still allow numeric comparisons.
      return (['numeric', 'text', 'checkbox'] as const).find(kind => options.includes(kind));
    }
  }
}

export function formulaFilterValue(value: unknown): unknown {
  while (value && typeof value === 'object' && !Array.isArray(value)) {
    const wrapped = value as { kind?: string; value?: unknown };
    if (wrapped.kind !== 'formatted-number' && wrapped.kind !== 'markup') return undefined;
    value = wrapped.value;
  }
  return value;
}
