import { httpUrlSchema } from "@qurl/core";
import { z } from "zod";

export const anonymousShortenSchema = z.object({
  url: httpUrlSchema,
});
