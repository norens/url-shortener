export {
  type CoreConfig,
  type CoreVariables,
  createCore,
} from "./create-core.js";
export type { CoreDeps, Deps } from "./deps.js";
export * from "./errors/index.js";
export type { CoreHooks } from "./hooks.js";
export { isBot } from "./lib/bot.js";
export { generateShortCode } from "./lib/codegen.js";
export { parseDeviceType } from "./lib/device.js";
export {
  httpUrlSchema,
  shortenSchema,
  updateLinkSchema,
} from "./lib/validation.js";
export { errorHandler } from "./middleware/error-handler.js";
export * as cacheRepository from "./repositories/cache.repository.js";
export * as clickTotalRepository from "./repositories/click-total.repository.js";
export * as scanRepository from "./repositories/scan.repository.js";
export * as urlRepository from "./repositories/url.repository.js";
export { clampPeriodToRetention } from "./services/analytics.service.js";
export type { CreateLinkInput } from "./services/link.service.js";
export * from "./types/index.js";
