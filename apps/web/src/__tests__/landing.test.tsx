import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LandingPage from "@/app/page";

const fetchMock = vi.fn();

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

function submit(text: string) {
  const field = screen.getByLabelText("Long link");
  fireEvent.change(field, { target: { value: text } });
  fireEvent.submit(field.closest("form")!);
  return field;
}

describe("LandingPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("says what it does and offers no paid plans", () => {
    render(<LandingPage />);
    expect(
      screen.getByRole("heading", { name: "Make a long link short" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Works without an account for 7 days. Sign up to keep links and count clicks.",
    );
    expect(screen.queryByText(/\b(pro|business)\b/i)).not.toBeInTheDocument();
  });

  it("shows the short link with a copy button", async () => {
    respond(201, {
      short_code: "abc1234",
      short_url: "https://q.nazarf.dev/abc1234",
    });
    render(<LandingPage />);
    submit("https://example.com/long");

    const link = await screen.findByRole("link", {
      name: "q.nazarf.dev/abc1234",
    });
    expect(link).toHaveAttribute("href", "https://q.nazarf.dev/abc1234");
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/shorten\/anonymous$/);
    expect(JSON.parse(init.body)).toEqual({ url: "https://example.com/long" });
  });

  it.each([
    [" github.com ", "https://github.com"],
    ["http://a.co", "http://a.co"],
    ["ftp://a.co/x", "ftp://a.co/x"],
  ])("sends %j as %j", async (text, url) => {
    respond(400, {});
    render(<LandingPage />);
    submit(text);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ url });
    await screen.findByText("Something went wrong (400)");
  });

  it("shows a validation message and keeps the text", async () => {
    respond(400, { error: { issues: [{ message: "Invalid url" }] } });
    render(<LandingPage />);
    const field = submit("nonsense");
    expect(await screen.findByText("Invalid url")).toBeInTheDocument();
    expect(field).toHaveValue("nonsense");
  });

  it("explains a network failure", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<LandingPage />);
    submit("https://example.com");
    expect(
      await screen.findByText(
        "Could not reach the server. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("sends one request for two quick submits", async () => {
    respond(201, { short_url: "https://q.nazarf.dev/abc1234" });
    render(<LandingPage />);
    const field = submit("https://example.com");
    fireEvent.submit(field.closest("form")!);
    await screen.findByRole("link", { name: "q.nazarf.dev/abc1234" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does nothing for an empty field", () => {
    render(<LandingPage />);
    submit("   ");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
