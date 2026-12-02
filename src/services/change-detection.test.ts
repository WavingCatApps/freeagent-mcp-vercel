import { describe, it, expect, vi, afterEach } from "vitest";
import {
  applyChangeDetectionQuery,
  buildWatchMeta,
  mapPool,
  resolveListSort,
  resolveUpdatedSince,
  sortByListOption
} from "./change-detection.js";

describe("resolveUpdatedSince", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes updated_since through unchanged", () => {
    expect(
      resolveUpdatedSince({ updated_since: "2026-12-02T06:00:00Z", days_back: 14 })
    ).toBe("2026-12-02T06:00:00Z");
  });

  it("derives ISO from days_back when updated_since is omitted", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
    expect(resolveUpdatedSince({ days_back: 14 })).toBe("2026-12-02T12:00:00.000Z");
  });

  it("returns undefined when neither is set", () => {
    expect(resolveUpdatedSince({})).toBeUndefined();
  });
});

describe("resolveListSort", () => {
  it("defaults to -updated_at for change-detection polls", () => {
    expect(resolveListSort(undefined, true)).toBe("-updated_at");
  });

  it("keeps FreeAgent order when not change-detecting", () => {
    expect(resolveListSort(undefined, false)).toBeUndefined();
  });

  it("honours an explicit sort", () => {
    expect(resolveListSort("dated_on", true)).toBe("dated_on");
  });
});

describe("sortByListOption", () => {
  const rows = [
    { url: "a", updated_at: "2020-01-01T00:00:00.000Z", dated_on: "2020-01-01" },
    { url: "b", updated_at: "2026-12-01T00:00:00.000Z", dated_on: "2026-11-01" },
    { url: "c", updated_at: "2024-06-01T00:00:00.000Z", dated_on: "2024-06-01" }
  ];

  it("sorts newest updated_at first", () => {
    expect(sortByListOption(rows, "-updated_at").map((r) => r.url)).toEqual(["b", "c", "a"]);
  });

  it("sorts dated_on ascending", () => {
    expect(sortByListOption(rows, "dated_on").map((r) => r.url)).toEqual(["a", "c", "b"]);
  });

  it("returns the same array reference intent (copy) when sort is undefined", () => {
    const sorted = sortByListOption(rows, undefined);
    expect(sorted).toBe(rows);
  });
});

describe("mapPool", () => {
  it("preserves order with limited concurrency", async () => {
    const seen: number[] = [];
    const results = await mapPool([1, 2, 3, 4], 2, async (n) => {
      seen.push(n);
      await new Promise((r) => setTimeout(r, 5));
      return n * 10;
    });
    expect(results).toEqual([10, 20, 30, 40]);
    expect(seen).toHaveLength(4);
  });
});

describe("buildWatchMeta", () => {
  it("uses the max updated_at as the next cursor", () => {
    expect(
      buildWatchMeta(
        [
          { updated_at: "2026-12-01T00:00:00.000Z" },
          { updated_at: "2026-12-02T05:00:00.000Z" }
        ],
        "2026-12-01T00:00:00Z"
      )
    ).toEqual({
      suggested_next_updated_since: "2026-12-02T05:00:00.000Z",
      row_count: 2
    });
  });
});

describe("applyChangeDetectionQuery", () => {
  it("writes updated_since and optional API sort onto query params", () => {
    const q: Record<string, string | number> = { page: 1 };
    const result = applyChangeDetectionQuery(
      q,
      { updated_since: "2026-12-02T06:00:00Z" },
      { passSortToApi: true }
    );
    expect(q.updated_since).toBe("2026-12-02T06:00:00Z");
    expect(q.sort).toBe("-updated_at");
    expect(result.resolvedSort).toBe("-updated_at");
  });
});
