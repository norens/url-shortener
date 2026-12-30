import type { LinkWithClicks } from "@qurl/shared";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LinksPage from "@/app/(dashboard)/links/page";
import { apiGet, apiPost } from "@/lib/api";
import { link, renderWithSWR } from "./support";

vi.mock("@/lib/api", () => ({ apiGet: vi.fn(), apiPost: vi.fn() }));

const LABEL = "Paste a link to shorten, or type to search";
const writeText = vi.fn();
let links: LinkWithClicks[];

function lastQuery() {
  const path = vi.mocked(apiGet).mock.lastCall?.[0] ?? "";
  return Object.fromEntries(new URL(path, "http://x").searchParams);
}

async function open() {
  renderWithSWR(<LinksPage />);
  await waitFor(() => expect(apiGet).toHaveBeenCalled());
  return screen.getByLabelText(LABEL);
}

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

function enter(field: HTMLElement) {
  fireEvent.submit(field.closest("form")!);
}

beforeEach(() => {
  vi.clearAllMocks();
  links = [
    link("cv", { total_clicks: 1284 }),
    link("talk", { total_clicks: 1 }),
  ];
  writeText.mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.mocked(apiGet).mockImplementation(async (path) => {
    const params = new URL(path, "http://x").searchParams;
    const found = links.filter((l) =>
      l.short_code.includes(params.get("search") ?? ""),
    );
    const perPage = Number(params.get("per_page"));
    return { data: found.slice(0, perPage), total: found.length };
  });
  vi.mocked(apiPost).mockImplementation(async (_path, body) => {
    const created = link("abc1234", body as Partial<LinkWithClicks>);
    links = [created, ...links];
    return created;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("searching", () => {
  it("searches as you type and creates nothing on Enter", async () => {
    const field = await open();
    await screen.findByRole("link", { name: "talk" });
    type(field, "cv");
    enter(field);

    await waitFor(() => expect(lastQuery().search).toBe("cv"));
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "talk" })).toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Shorten" })).toBeNull();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("says when nothing matches", async () => {
    type(await open(), "zzz");
    expect(
      await screen.findByText(
        "Nothing found. Try part of the name or address.",
      ),
    ).toBeInTheDocument();
  });
});

describe("creating", () => {
  it("creates, copies and shows the link first", async () => {
    const field = await open();
    await screen.findByRole("link", { name: "cv" });
    type(field, "https://example.com/x");
    expect(screen.getByRole("button", { name: "Shorten" })).toBeVisible();
    expect(screen.getByRole("link", { name: "talk" })).toBeInTheDocument();
    enter(field);

    expect(
      await screen.findByText("Copied q.nazarf.dev/abc1234"),
    ).toBeInTheDocument();
    expect(apiPost).toHaveBeenCalledWith("/api/shorten", {
      long_url: "https://example.com/x",
    });
    expect(writeText).toHaveBeenCalledWith("https://q.nazarf.dev/abc1234");
    expect(field).toHaveValue("");
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("abc1234"),
    );
  });

  it("does not claim a copy the browser refused", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const field = await open();
    type(field, "https://example.com/x");
    enter(field);
    expect(
      await screen.findByText("Created q.nazarf.dev/abc1234"),
    ).toBeInTheDocument();
  });

  it("ignores a second Enter while the first is running", async () => {
    let finish = (_: LinkWithClicks) => {};
    vi.mocked(apiPost).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const field = await open();
    type(field, "https://example.com/x");
    enter(field);
    enter(field);
    await act(async () => finish(link("abc1234")));
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it("keeps text entered while the link is being created", async () => {
    let finish = (_: LinkWithClicks) => {};
    vi.mocked(apiPost).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const field = await open();
    type(field, "https://example.com/a");
    enter(field);
    type(field, "https://example.com/b");
    await act(async () => finish(link("abc1234")));
    expect(field).toHaveValue("https://example.com/b");
  });

  it("shows why a link was not created and keeps the text", async () => {
    vi.mocked(apiPost).mockRejectedValue(
      new Error("You have reached the limit of 20 links."),
    );
    const field = await open();
    type(field, "https://example.com/x");
    enter(field);
    expect(
      await screen.findByText("You have reached the limit of 20 links."),
    ).toBeInTheDocument();
    expect(field).toHaveValue("https://example.com/x");
  });
});

describe("pasting", () => {
  const clipboardData = { getData: () => " https://example.com/p\n" };

  it("puts text pasted on the page into the field", async () => {
    const field = await open();
    fireEvent.paste(document.body, { clipboardData });
    expect(field).toHaveValue("https://example.com/p");
    expect(field).toHaveFocus();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("leaves a paste into another field alone", async () => {
    const field = await open();
    const other = document.body.appendChild(document.createElement("input"));
    fireEvent.paste(other, { clipboardData });
    expect(field).toHaveValue("");
    other.remove();
  });
});

it("keeps signed-in people in their account when they click the logo", async () => {
  await open();
  expect(screen.getByRole("link", { name: "Qurl" })).toHaveAttribute(
    "href",
    "/links",
  );
  await screen.findByRole("link", { name: "cv" });
});

describe("the list", () => {
  it("shows counts, and states in their place", async () => {
    links.push(
      link("gone", { is_active: false, total_clicks: 7 }),
      link("late", { expires_at: "2020-01-01T00:00:00Z", total_clicks: 7 }),
    );
    await open();
    const row = async (name: string) =>
      (await screen.findByRole("link", { name })).closest("li")!;
    expect(await row("cv")).toHaveTextContent("1,284 clicks");
    expect(await row("cv")).toHaveTextContent("example.com/cv");
    expect(within(await row("talk")).getByText("1 click")).toBeVisible();
    expect(await row("gone")).toHaveTextContent("Turned off");
    expect(await row("late")).toHaveTextContent("Expired");
    expect(await row("gone")).not.toHaveTextContent("7 clicks");
  });

  it("copies from a row", async () => {
    await open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Copy q.nazarf.dev/cv" }),
    );
    expect(
      await screen.findByRole("button", { name: "Copied q.nazarf.dev/cv" }),
    ).toBeInTheDocument();
  });

  it("gives the address when a row copy is refused", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    await open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Copy q.nazarf.dev/cv" }),
    );
    expect(
      await screen.findByText(
        "Your browser blocked copying. The link is https://q.nazarf.dev/cv",
      ),
    ).toBeInTheDocument();
  });

  it("loads more than twenty on request", async () => {
    links = Array.from({ length: 21 }, (_, i) => link(`n${i}`));
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await waitFor(() => expect(lastQuery().per_page).toBe("40"));
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(21),
    );
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("invites the first link", async () => {
    links = [];
    await open();
    expect(
      await screen.findByText("Paste your first link above."),
    ).toBeInTheDocument();
  });

  it("recovers from a failed load", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new Error("Failed to fetch links"));
    await open();
    expect(await screen.findByText("Failed to fetch links")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "cv" })).toBeVisible();
  });
});
