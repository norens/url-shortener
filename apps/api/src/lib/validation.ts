import { httpUrlSchema } from "@nazarf/qurl-core";
import { z } from "zod";

export const anonymousShortenSchema = z.object({
  url: httpUrlSchema,
});
