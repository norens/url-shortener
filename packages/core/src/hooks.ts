import type { CoreDeps } from "./deps.js";
import type { CreateLinkInput } from "./services/link.service.js";

export type CoreHooks = {
  validateDestination?(ctx: { url: string }): void | Promise<void>;
  beforeCreate?(ctx: {
    deps: CoreDeps;
    userId: string | null;
    input: CreateLinkInput;
  }): Promise<void>;
  shouldTrackClick?(ctx: {
    deps: CoreDeps;
    userId: string | null;
  }): Promise<boolean>;
  analyticsRetentionDays?(ctx: {
    deps: CoreDeps;
    userId: string;
  }): Promise<number>;
};
