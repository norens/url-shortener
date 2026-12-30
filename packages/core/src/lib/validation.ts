import { z } from "zod";
import {
  ALIAS_REGEX,
  MAX_ALIAS_LENGTH,
  RESERVED_CODES,
} from "../types/index.js";

export const httpUrlSchema = z
  .string()
  .url("Invalid URL format")
  .refine(
    (url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Only http and https URLs are allowed" },
  );

const aliasSchema = z
  .string()
  .max(MAX_ALIAS_LENGTH, `Alias must be at most ${MAX_ALIAS_LENGTH} characters`)
  .regex(
    ALIAS_REGEX,
    "Alias can only contain letters, numbers, hyphens, and underscores",
  )
  .refine((alias) => !RESERVED_CODES.includes(alias), {
    message: "This alias is reserved",
  });

export const shortenSchema = z.object({
  long_url: httpUrlSchema,
  alias: aliasSchema.optional(),
  title: z.string().max(255).optional(),
  expires_at: z
    .string()
    .datetime({ offset: true })
    .refine((date) => new Date(date) > new Date(), {
      message: "Expiration date must be in the future",
    })
    .optional(),
});

export const updateLinkSchema = z.object({
  long_url: httpUrlSchema.optional(),
  title: z.string().max(255).optional(),
  is_active: z.boolean().optional(),
  alias: aliasSchema.optional(),
});
