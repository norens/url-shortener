import { describe, expect, it } from "vitest";
import { anonymousShortenSchema } from "../lib/validation";

describe("anonymousShortenSchema", () => {
  it("accepts valid URL", () => {
    const result = anonymousShortenSchema.safeParse({
      url: "https://example.com",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty string", () => {
    const result = anonymousShortenSchema.safeParse({ url: "" });
    expect(result.success).toBe(false);
  });

  it("rejects non-http URL", () => {
    const result = anonymousShortenSchema.safeParse({
      url: "ftp://files.example.com/data.zip",
    });
    expect(result.success).toBe(false);
  });
});
