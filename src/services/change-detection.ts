/**
 * Helpers for event-based / change-detection list polls against FreeAgent.
 */

/** Prefer explicit updated_since; otherwise derive ISO from days_back. */
export function resolveUpdatedSince(params: {
  updated_since?: string;
  days_back?: number;
}): string | undefined {
  if (params.updated_since) return params.updated_since;
  if (params.days_back == null) return undefined;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - params.days_back);
  return d.toISOString();
}

export type ListSortOption = "updated_at" | "-updated_at" | "dated_on" | "-dated_on";

/**
 * Resolve sort for a list page. Change-detection polls default to newest-first
 * by updated_at so recent rows are not buried behind historical pages.
 */
export function resolveListSort(
  sort: string | undefined,
  changeDetection: boolean
): string | undefined {
  if (sort) return sort;
  if (changeDetection) return "-updated_at";
  return undefined;
}

function sortKeyValue(
  item: { updated_at?: string; dated_on?: string },
  field: "updated_at" | "dated_on"
): string {
  if (field === "updated_at") {
    return item.updated_at || item.dated_on || "";
  }
  return item.dated_on || item.updated_at || "";
}

/** Stable client-side sort for FreeAgent list pages that lack a sort param. */
export function sortByListOption<T extends { updated_at?: string; dated_on?: string }>(
  items: T[],
  sort: string | undefined
): T[] {
  if (!sort) return items;
  const descending = sort.startsWith("-");
  const rawField = descending ? sort.slice(1) : sort;
  if (rawField !== "updated_at" && rawField !== "dated_on") {
    // Unknown / FreeAgent-native sort key — leave order as returned.
    return items;
  }
  const field = rawField;
  return [...items].sort((a, b) => {
    const av = sortKeyValue(a, field);
    const bv = sortKeyValue(b, field);
    if (av === bv) return 0;
    if (av < bv) return descending ? 1 : -1;
    return descending ? -1 : 1;
  });
}

/** Cursor + count helpers for MCP event watches. */
export function buildWatchMeta(
  items: Array<{ updated_at?: string }>,
  resolvedUpdatedSince?: string
): {
  suggested_next_updated_since: string | null;
  row_count: number;
} {
  const maxUpdatedAt = items
    .map((i) => i.updated_at)
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .sort()
    .at(-1);
  return {
    suggested_next_updated_since: maxUpdatedAt ?? resolvedUpdatedSince ?? null,
    row_count: items.length
  };
}

/** Apply updated_since / default newest-first sort onto FreeAgent query params. */
export function applyChangeDetectionQuery(
  queryParams: Record<string, string | number>,
  params: {
    updated_since?: string;
    days_back?: number;
    sort?: string;
  },
  options?: {
    /** When true, also set sort=-updated_at for FreeAgent endpoints that support it. */
    passSortToApi?: boolean;
  }
): { resolvedUpdatedSince?: string; resolvedSort?: string } {
  const resolvedUpdatedSince = resolveUpdatedSince(params);
  const changeDetection = Boolean(resolvedUpdatedSince);
  const resolvedSort = resolveListSort(params.sort, changeDetection);
  if (resolvedUpdatedSince) {
    queryParams.updated_since = resolvedUpdatedSince;
  }
  if (options?.passSortToApi && resolvedSort) {
    queryParams.sort = resolvedSort;
  }
  return { resolvedUpdatedSince, resolvedSort };
}

/** Run async work over items with a fixed concurrency limit. */
export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, concurrency);
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function run(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]!);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}
