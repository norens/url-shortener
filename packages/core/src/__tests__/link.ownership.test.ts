import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Deps } from "../deps.js";
import { NotFoundError } from "../errors/index.js";
import { deactivate } from "../repositories/url.repository.js";
import { deleteLink, updateLink } from "../services/link.service.js";

function transferredLink() {
  const row: Record<string, unknown> = {
    short_code: "moved",
    user_id: "user-2",
    title: "theirs",
    is_active: true,
  };

  function query(values?: Record<string, unknown>) {
    const filters: [string, unknown][] = [];
    const run = () => {
      if (!filters.every(([column, value]) => row[column] === value)) return [];
      Object.assign(row, values);
      return [row];
    };
    const chain = {
      eq(column: string, value: unknown) {
        filters.push([column, value]);
        return chain;
      },
      select: () => chain,
      async single() {
        const [data] = run();
        return data
          ? { data, error: null }
          : { data: null, error: { code: "PGRST116" } };
      },
    };
    return chain;
  }

  const kv = { delete: vi.fn() };
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { user_id: "user-1" }, error: null }),
        }),
      }),
      update: (values: Record<string, unknown>) => query(values),
    }),
  };
  return { row, kv, deps: { supabase, kv } as unknown as Deps };
}

describe("a link that changes owner after the ownership check", () => {
  it.each([
    [
      "updateLink",
      (deps: Deps) => updateLink(deps, "user-1", "moved", { title: "mine" }),
    ],
    ["deleteLink", (deps: Deps) => deleteLink(deps, "user-1", "moved")],
  ])("%s writes nothing and reports not found", async (_name, write) => {
    const { row, kv, deps } = transferredLink();

    await expect(write(deps)).rejects.toThrow(NotFoundError);
    expect(row).toMatchObject({ title: "theirs", is_active: true });
    expect(kv.delete).not.toHaveBeenCalled();
  });
});

describe("deactivate without an owner", () => {
  it("does not ask for the row back", async () => {
    const requests: { url: string; prefer: string | null }[] = [];
    const supabase = createClient("https://db.example", "key", {
      global: {
        fetch: async (input, init) => {
          requests.push({
            url: String(input),
            prefer: new Headers(init?.headers).get("prefer"),
          });
          return new Response(null, { status: 204 });
        },
      },
    });

    const { data, error } = await deactivate(supabase, "missing");

    expect({ data, error }).toEqual({ data: null, error: null });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toMatch(/short_code=eq\.missing$/);
    expect(requests[0].prefer ?? "").not.toContain("return=representation");
  });
});
