import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PreviewPage, { metadata } from "@/app/p/[code]/page";

const fetchMock = vi.fn();

async function open(code = "cv") {
  render(await PreviewPage({ params: Promise.resolve({ code }) }));
}

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe("PreviewPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXT_PUBLIC_SHORT_URL", "https://q.nazarf.dev");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("shows the full destination and continues through the short link", async () => {
    respond(200, { long_url: "https://www.example.com/a/?q=1" });
    await open();
    expect(
      screen.getByRole("heading", { name: "q.nazarf.dev/cv" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("https://www.example.com/a/?q=1"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute(
      "href",
      "https://q.nazarf.dev/cv",
    );
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/resolve\/cv$/);
    expect(fetchMock.mock.calls[0][1]).toEqual({ cache: "no-store" });
  });

  it("offers no way on to a destination that is not a web page", async () => {
    respond(200, { long_url: "javascript:alert(1)" });
    await open();
    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue" })).toBeNull();
  });

  it.each([
    [404, "Not found", "This link does not exist."],
    [410, "Link has been deactivated", "This link is turned off."],
    [410, "Link has expired", "This link has expired."],
  ])("explains %s %s", async (status, error, message) => {
    respond(status, { error });
    await open();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue" })).toBeNull();
  });

  it.each([
    ["a network failure", () => fetchMock.mockRejectedValue(new TypeError())],
    ["a server error", () => respond(500, { error: "Internal" })],
  ])("offers another try after %s", async (_, fail) => {
    fail();
    await open();
    expect(screen.getByText("Could not check this link.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      "/p/cv",
    );
  });

  it("does not ask the server about an impossible code", async () => {
    await open("..%2Fme");
    expect(screen.getByText("This link does not exist.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stays out of search results", () => {
    expect(metadata.robots).toEqual({ index: false });
  });
});
