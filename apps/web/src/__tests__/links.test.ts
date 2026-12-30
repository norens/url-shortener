import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { errorMessage } from "@/lib/api";
import { httpHref, linkState, parseLongUrl, withoutScheme } from "@/lib/links";

describe("parseLongUrl", () => {
  it.each([
    ["https://example.com", "https://example.com"],
    ["  http://a.co/x  ", "http://a.co/x"],
    ["HTTPS://Example.com/A", "HTTPS://Example.com/A"],
    ["notion.so/notes", "https://notion.so/notes"],
    ["github.com", null],
    ["my cv", null],
    ["cv", null],
    ["", null],
    ["https://", null],
    ["ftp://a.co/x", null],
    ["javascript:alert(1)", null],
    ["and/or", null],
    ["see example.com/x now", null],
  ])("parses %j", (text, url) => expect(parseLongUrl(text)).toBe(url));
});

describe("withoutScheme", () => {
  it.each([
    ["https://www.example.com/", "example.com"],
    ["http://example.com/a/?q=1", "example.com/a/?q=1"],
    ["https://q.nazarf.dev/cv", "q.nazarf.dev/cv"],
  ])("shortens %j", (url, text) => expect(withoutScheme(url)).toBe(text));
});

describe("linkState", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const past = "2026-12-31T00:00:00Z";
  const future = "2027-01-02T00:00:00Z";

  it.each([
    [true, null, "active"],
    [true, future, "active"],
    [true, past, "expired"],
    [false, past, "off"],
    [false, null, "off"],
  ])("is_active %s, expires_at %s is %s", (is_active, expires_at, state) =>
    expect(linkState({ is_active, expires_at }, now)).toBe(state));
});

describe("httpHref", () => {
  it.each([
    ["https://example.com/x", "https://example.com/x"],
    ["http://example.com", "http://example.com"],
    ["javascript:alert(1)", undefined],
    ["data:text/html,x", undefined],
    ["nonsense", undefined],
  ])("maps %j", (url, href) => expect(httpHref(url)).toBe(href));
});

describe("errorMessage", () => {
  it.each([
    [{ error: "This alias is already taken" }, "This alias is already taken"],
    [
      { error: { issues: [{ message: "This alias is reserved" }] } },
      "This alias is reserved",
    ],
    [{ error: { issues: [] } }, "Something went wrong (400)"],
    [{}, "Something went wrong (400)"],
    [null, "Something went wrong (400)"],
  ])("reads %j", (body, message) =>
    expect(errorMessage(body, 400)).toBe(message));
});

describe("useCopyToClipboard", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports a copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      expect(await result.current.copy("text")).toBe(true);
    });
    expect(writeText).toHaveBeenCalledWith("text");
    expect(result.current.copied).toBe("text");
  });

  it("reports a refusal without claiming a copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      expect(await result.current.copy("text")).toBe(false);
    });
    expect(result.current.copied).toBeNull();
  });
});
