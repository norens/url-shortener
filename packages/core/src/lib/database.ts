import type { PostgrestError } from "@supabase/supabase-js";
import { InternalError } from "../errors/index.js";

const NO_ROWS = "PGRST116";

export function throwIfReadFailed(error: PostgrestError | null) {
  if (error && error.code !== NO_ROWS) {
    throw new InternalError("Could not load the link. Try again.");
  }
}
