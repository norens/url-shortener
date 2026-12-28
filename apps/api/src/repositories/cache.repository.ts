// === User Clicks Enforcement ===

export async function getUserClicksCheck(
  kv: KVNamespace,
  userId: string,
): Promise<"skip" | "track" | null> {
  return kv.get(`clicks_check:user:${userId}`, "text") as Promise<
    "skip" | "track" | null
  >;
}

export async function setUserClicksCheck(
  kv: KVNamespace,
  userId: string,
  decision: "skip" | "track",
): Promise<void> {
  await kv.put(`clicks_check:user:${userId}`, decision, {
    expirationTtl: 300,
  });
}

// === Rate Limiting ===

interface RateLimitEntry {
  count: number;
  expiresAt: number;
}

export async function checkRateLimit(
  kv: KVNamespace,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter?: number }> {
  const key = `rl:shorten:${identifier}`;
  const now = Date.now();
  const entry = await kv.get<RateLimitEntry>(key, "json");

  if (!entry || now >= entry.expiresAt) {
    const newEntry: RateLimitEntry = {
      count: 1,
      expiresAt: now + windowSeconds * 1000,
    };
    await kv.put(key, JSON.stringify(newEntry), {
      expirationTtl: windowSeconds,
    });
    return { allowed: true };
  }

  entry.count++;

  if (entry.count > limit) {
    const retryAfter = Math.ceil((entry.expiresAt - now) / 1000);
    return { allowed: false, retryAfter };
  }

  const remainingTtl = Math.ceil((entry.expiresAt - now) / 1000);
  await kv.put(key, JSON.stringify(entry), {
    expirationTtl: Math.max(remainingTtl, 60),
  });

  return { allowed: true };
}
