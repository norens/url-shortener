import { describe, expect, it, vi } from "vitest";

// Mock the repositories
vi.mock("../repositories/cache.repository.js", () => ({
  getCachedUrl: vi.fn(),
  setCachedUrl: vi.fn().mockResolvedValue(undefined),
  deleteCachedUrl: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../repositories/url.repository.js", () => ({
  findForRedirect: vi.fn(),
  findWithOwnership: vi.fn(),
  codeExists: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  deactivate: vi.fn(),
  countByUser: vi.fn(),
  listPaginated: vi.fn(),
}));

vi.mock("../lib/codegen.js", () => ({
  generateShortCode: () => "abc1234",
}));

import type { CoreDeps, Deps } from "../deps.js";
import { ConflictError, GoneError, NotFoundError } from "../errors/index.js";
import * as cacheRepo from "../repositories/cache.repository.js";
import * as urlRepo from "../repositories/url.repository.js";
import {
  listLinks,
  resolveLink,
  updateLink,
} from "../services/link.service.js";

const mockDeps = {
  supabase: {},
  kv: {},
} as unknown as Deps;

describe("resolveLink", () => {
  it("returns cached URL when found in KV", async () => {
    const cached = {
      long_url: "https://example.com",
      expires_at: null,
      is_active: true,
      user_id: "user-1",
    };
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue(cached);

    const result = await resolveLink(mockDeps, "abc123");

    expect(result.cached).toEqual(cached);
    expect(result.cachePromise).toBeUndefined();
    expect(cacheRepo.getCachedUrl).toHaveBeenCalledWith(mockDeps.kv, "abc123");
    // Should not have called the DB
    expect(urlRepo.findForRedirect).not.toHaveBeenCalled();
  });

  it("falls back to DB when cache misses, caches result", async () => {
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue(null);
    vi.mocked(urlRepo.findForRedirect).mockResolvedValue({
      data: {
        long_url: "https://example.com/db",
        expires_at: null,
        is_active: true,
        user_id: "user-2",
      },
      error: null,
    } as unknown as Awaited<ReturnType<typeof urlRepo.findForRedirect>>);

    const result = await resolveLink(mockDeps, "dbcode");

    expect(result.cached.long_url).toBe("https://example.com/db");
    expect(urlRepo.findForRedirect).toHaveBeenCalledWith(
      mockDeps.supabase,
      "dbcode",
    );
    expect(cacheRepo.setCachedUrl).toHaveBeenCalledWith(
      mockDeps.kv,
      "dbcode",
      {
        long_url: "https://example.com/db",
        expires_at: null,
        is_active: true,
        user_id: "user-2",
      },
      null,
    );
  });

  it("throws NotFoundError when not found in DB", async () => {
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue(null);
    vi.mocked(urlRepo.findForRedirect).mockResolvedValue({
      data: null,
      error: { code: "PGRST116" },
    } as unknown as Awaited<ReturnType<typeof urlRepo.findForRedirect>>);

    await expect(resolveLink(mockDeps, "missing")).rejects.toThrow(
      NotFoundError,
    );
  });

  it("throws GoneError when link is deactivated", async () => {
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue({
      long_url: "https://example.com",
      expires_at: null,
      is_active: false,
      user_id: null,
    });

    await expect(resolveLink(mockDeps, "inactive")).rejects.toThrow(GoneError);
    await expect(resolveLink(mockDeps, "inactive")).rejects.toThrow(
      "deactivated",
    );
  });

  it("throws GoneError when link is expired", async () => {
    const pastDate = new Date(Date.now() - 86400000).toISOString();
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue({
      long_url: "https://example.com",
      expires_at: pastDate,
      is_active: true,
      user_id: null,
    });

    await expect(resolveLink(mockDeps, "expired")).rejects.toThrow(GoneError);
    await expect(resolveLink(mockDeps, "expired")).rejects.toThrow("expired");
  });
});

describe("listLinks", () => {
  it("listLinks reads total_clicks from an embedded object and from an embedded array", async () => {
    const row = {
      id: "id-1",
      long_url: "https://example.com",
      title: null,
      is_active: true,
      expires_at: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(urlRepo.listPaginated).mockResolvedValue({
      data: [
        { ...row, short_code: "obj1234", click_totals: { total_clicks: 7 } },
        { ...row, short_code: "arr1234", click_totals: [{ total_clicks: 3 }] },
        { ...row, short_code: "nul1234", click_totals: null },
      ],
      error: null,
      count: 3,
    } as never);

    const res = await listLinks(
      { ...mockDeps, shortUrlBase: "https://s.example" } as CoreDeps,
      "u1",
      {
        page: 1,
        perPage: 10,
        search: "",
        sort: "created_at",
        ascending: false,
      },
    );

    expect(res.data.map((l) => l.total_clicks)).toEqual([7, 3, 0]);
  });
});

describe("updateLink", () => {
  it("reports a unique violation on rename as a taken alias", async () => {
    vi.mocked(urlRepo.findWithOwnership).mockResolvedValue({
      data: { user_id: "user-1" },
    } as unknown as Awaited<ReturnType<typeof urlRepo.findWithOwnership>>);
    vi.mocked(urlRepo.codeExists).mockResolvedValue(false);
    vi.mocked(urlRepo.update).mockResolvedValue({
      data: null,
      error: { code: "23505" },
    } as unknown as Awaited<ReturnType<typeof urlRepo.update>>);

    await expect(
      updateLink(mockDeps, "user-1", "old", { alias: "raced" }),
    ).rejects.toThrow(new ConflictError("This alias is already taken"));
    expect(cacheRepo.deleteCachedUrl).not.toHaveBeenCalled();
  });
});
