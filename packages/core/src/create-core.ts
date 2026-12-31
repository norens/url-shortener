import type { CoreDeps, Deps } from "./deps.js";
import type { CoreHooks } from "./hooks.js";
import { errorHandler } from "./middleware/error-handler.js";
import { analyticsRoutes } from "./routes/analytics.js";
import { linksRoutes } from "./routes/links.js";
import { redirectRoutes } from "./routes/redirect.js";
import {
  type CreateLinkInput,
  createLink,
  resolveLink,
} from "./services/link.service.js";

export type CoreConfig<E> = {
  shortUrlBase: (env: E) => string;
  deps: (env: E) => Deps;
  hooks?: CoreHooks;
  previewUrl?: (env: E, code: string) => string;
  forwardQuery?: boolean;
};

export type CoreVariables = { userId: string };

export function createCore<E>(config: CoreConfig<E>) {
  const hooks = config.hooks ?? {};
  const depsFor = (env: E): CoreDeps => ({
    ...config.deps(env),
    shortUrlBase: config.shortUrlBase(env),
  });

  const depsForBindings = depsFor as (env: unknown) => CoreDeps;

  const previewUrlForBindings = config.previewUrl as
    | ((env: unknown, code: string) => string)
    | undefined;

  return {
    routes: {
      links: linksRoutes(depsForBindings, hooks),
      analytics: analyticsRoutes(depsForBindings, hooks),
      redirect: redirectRoutes(
        depsForBindings,
        hooks,
        previewUrlForBindings,
        config.forwardQuery,
      ),
    },
    depsFor,
    services: {
      createLink: (deps: CoreDeps, input: CreateLinkInput) =>
        createLink(deps, input, hooks),
      resolveLink,
    },
    errorHandler,
  };
}
