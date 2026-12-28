import type { CoreDeps, Deps } from "../deps.js";
import type { CoreHooks } from "../hooks.js";
import { parseDeviceType } from "../lib/device.js";
import * as clickTotalRepository from "../repositories/click-total.repository.js";
import * as scanRepository from "../repositories/scan.repository.js";

interface ClickMeta {
  country: string | null;
  city: string | null;
  userAgent: string | null;
  referer: string | null;
}

export function trackClickIfAllowed(
  deps: CoreDeps,
  code: string,
  userId: string | null,
  meta: ClickMeta,
  hooks: CoreHooks,
): Promise<void> {
  return Promise.resolve()
    .then(() => hooks.shouldTrackClick?.({ deps, userId }) ?? true)
    .then((shouldTrack) => {
      if (shouldTrack) {
        return trackClick(deps.supabase, code, meta);
      }
    })
    .catch(() => {
      // Enforcement check failed — track anyway to avoid losing data
      return trackClick(deps.supabase, code, meta);
    })
    .catch((err) =>
      console.error("click_track_failed", { code, error: String(err) }),
    );
}

async function trackClick(
  supabase: Deps["supabase"],
  code: string,
  meta: ClickMeta,
): Promise<void> {
  const { country, city, userAgent, referer } = meta;
  const deviceType = parseDeviceType(userAgent);

  const results = await Promise.all([
    clickTotalRepository.increment(supabase, code),
    scanRepository.insertScan(supabase, {
      short_code: code,
      country,
      city,
      user_agent: userAgent,
      referer,
      device_type: deviceType,
    }),
  ]);
  for (const { error } of results) {
    if (error) {
      console.error("click_track_failed", {
        code,
        error: String(error.message ?? error),
      });
    }
  }
}
