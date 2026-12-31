import type { CoreDeps, Deps } from "../deps.js";
import {
  ConflictError,
  ForbiddenError,
  GoneError,
  InternalError,
  NotFoundError,
} from "../errors/index.js";
import type { CoreHooks } from "../hooks.js";
import { generateShortCode } from "../lib/codegen.js";
import { throwIfReadFailed } from "../lib/database.js";
import * as cacheRepository from "../repositories/cache.repository.js";
import * as urlRepository from "../repositories/url.repository.js";
import {
  MAX_COLLISION_RETRIES,
  type UpdateLinkRequest,
  type Url,
} from "../types/index.js";

// --- Input types ---

export type CreateLinkInput = {
  userId: string | null;
  long_url: string;
  alias?: string;
  title?: string;
  expires_at?: string;
};

// --- Private helpers ---

async function generateUniqueCode(deps: Deps): Promise<string> {
  for (let i = 0; i < MAX_COLLISION_RETRIES; i++) {
    const candidate = generateShortCode();
    const exists = await urlRepository.codeExists(deps.supabase, candidate);
    if (!exists) return candidate;
  }
  throw new InternalError("Failed to generate unique code. Please try again.");
}

async function verifyOwnership(
  deps: Deps,
  userId: string,
  code: string,
): Promise<void> {
  const { data, error } = await urlRepository.findWithOwnership(
    deps.supabase,
    code,
  );
  throwIfReadFailed(error);
  if (!data) throw new NotFoundError("Link not found");
  if (data.user_id !== userId) throw new ForbiddenError();
}

type ClickTotalEmbed = { total_clicks: number };

function embeddedTotal(x: ClickTotalEmbed | ClickTotalEmbed[] | null) {
  return (Array.isArray(x) ? x[0]?.total_clicks : x?.total_clicks) ?? 0;
}

type LinkRow = Omit<Url, "user_id"> & {
  click_totals: ClickTotalEmbed | ClickTotalEmbed[] | null;
};

function toLink(deps: CoreDeps, row: LinkRow) {
  return {
    id: row.id,
    short_code: row.short_code,
    short_url: `${deps.shortUrlBase}/${row.short_code}`,
    long_url: row.long_url,
    title: row.title,
    is_active: row.is_active,
    expires_at: row.expires_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    total_clicks: embeddedTotal(row.click_totals),
  };
}

// --- Public service functions ---

export async function createLink(
  deps: CoreDeps,
  input: CreateLinkInput,
  hooks: CoreHooks,
) {
  const { userId, long_url, alias, title, expires_at } = input;

  await hooks.validateDestination?.({ url: long_url });
  await hooks.beforeCreate?.({ deps, userId, input });

  // Generate or validate short code
  let shortCode: string;

  if (alias) {
    const exists = await urlRepository.codeExists(deps.supabase, alias);
    if (exists) {
      throw new ConflictError("This alias is already taken");
    }
    shortCode = alias;
  } else {
    shortCode = await generateUniqueCode(deps);
  }

  // Insert URL
  const { data: url, error } = await urlRepository.insert(deps.supabase, {
    user_id: userId,
    short_code: shortCode,
    long_url,
    title: title ?? null,
    expires_at: expires_at ?? null,
  });

  if (error || !url) {
    throw new InternalError("Failed to create short link");
  }

  // Cache the new URL (caller handles waitUntil)
  const cachePromise = cacheRepository.setCachedUrl(
    deps.kv,
    shortCode,
    {
      long_url,
      expires_at: expires_at ?? null,
      is_active: true,
      user_id: userId,
    },
    expires_at ?? null,
  );

  return {
    short_code: shortCode,
    short_url: `${deps.shortUrlBase}/${shortCode}`,
    long_url,
    title: url.title,
    created_at: url.created_at,
    cachePromise,
  };
}

export async function resolveLink(deps: Deps, code: string) {
  // 1. Try cache first
  let cached = await cacheRepository.getCachedUrl(deps.kv, code);
  let cachePromise: Promise<void> | undefined;

  // 2. Cache miss — query database
  if (!cached) {
    const { data, error } = await urlRepository.findForRedirect(
      deps.supabase,
      code,
    );

    throwIfReadFailed(error);
    if (!data) {
      throw new NotFoundError("Not found");
    }

    cached = {
      long_url: data.long_url,
      expires_at: data.expires_at,
      is_active: data.is_active,
      user_id: data.user_id,
    };

    // Cache for next request
    cachePromise = cacheRepository.setCachedUrl(
      deps.kv,
      code,
      cached,
      data.expires_at,
    );
  }

  // 3. Check if link is active and not expired
  if (!cached.is_active) {
    throw new GoneError("Link has been deactivated");
  }

  if (cached.expires_at && new Date(cached.expires_at) < new Date()) {
    throw new GoneError("Link has expired");
  }

  return { cached, cachePromise };
}

export async function updateLink(
  deps: Deps,
  userId: string,
  code: string,
  updates: UpdateLinkRequest,
  hooks: CoreHooks = {},
) {
  await verifyOwnership(deps, userId, code);

  if (updates.long_url !== undefined) {
    await hooks.validateDestination?.({ url: updates.long_url });
  }

  const { alias, ...fields } = updates;
  const newCode = alias === code ? undefined : alias;

  if (newCode && (await urlRepository.codeExists(deps.supabase, newCode))) {
    throw new ConflictError("This alias is already taken");
  }

  const { data, error } = await urlRepository.update(
    deps.supabase,
    code,
    newCode ? { ...fields, short_code: newCode } : fields,
    userId,
  );

  if (error?.code === "23505") {
    throw new ConflictError("This alias is already taken");
  }

  if (error?.code === "PGRST116") {
    throw new NotFoundError("Link not found");
  }

  if (error || !data) {
    throw new InternalError("Failed to update link");
  }

  const cachePromise = Promise.all(
    [code, ...(newCode ? [newCode] : [])].map((c) =>
      cacheRepository.deleteCachedUrl(deps.kv, c),
    ),
  );

  return { data, cachePromise };
}

export async function deleteLink(deps: Deps, userId: string, code: string) {
  await verifyOwnership(deps, userId, code);

  const { error } = await urlRepository.deactivate(deps.supabase, code, userId);

  if (error?.code === "PGRST116") {
    throw new NotFoundError("Link not found");
  }

  if (error) {
    throw new InternalError("Failed to deactivate link");
  }

  const cachePromise = cacheRepository.deleteCachedUrl(deps.kv, code);

  return { cachePromise };
}

export async function getLink(deps: CoreDeps, userId: string, code: string) {
  const { data, error } = await urlRepository.findWithClicks(
    deps.supabase,
    code,
  );
  throwIfReadFailed(error);
  if (!data) throw new NotFoundError("Link not found");
  if (data.user_id !== userId) throw new ForbiddenError();
  return toLink(deps, data);
}

export async function listLinks(
  deps: CoreDeps,
  userId: string,
  opts: urlRepository.ListOptions,
) {
  const { data, error, count } = await urlRepository.listPaginated(
    deps.supabase,
    userId,
    opts,
  );

  if (error) {
    throw new InternalError("Failed to fetch links");
  }

  const total = count ?? 0;
  const links = (data ?? []).map((item) => toLink(deps, item));

  return {
    data: links,
    total,
    page: opts.page,
    per_page: opts.perPage,
    total_pages: Math.ceil(total / opts.perPage),
  };
}
