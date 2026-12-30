import type { AnalyticsResponse, LinkWithClicks } from "@qurl/shared";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LinkPage from "@/app/(dashboard)/links/[code]/page";
import { apiDelete, apiGet, apiPatch } from "@/lib/api";
import { link, renderWithSWR } from "./support";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/api", () => ({
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));

let current: LinkWithClicks | Error;
let analytics: AnalyticsResponse | Error;

function stats(over: Partial<AnalyticsResponse> = {}): AnalyticsResponse {
  return {
    short_code: "cv",
    total_clicks: 9,
    clicks_today: 2,
    period: "7d",
    period_clicks: 5,
    daily_clicks: [
      { date: "2026-12-29", clicks: 3 },
      { date: "2026-12-30", clicks: 2 },
    ],
    top_countries: [
      { country: "UA", clicks: 3 },
      { country: "T1", clicks: 1 },
    ],
    top_cities: [],
    top_referers: [
      { referer: "linkedin.com", clicks: 3 },
      { referer: null, clicks: 2 },
    ],
    devices: { mobile: 4, desktop: 1, tablet: 0, unknown: 0 },
    recent_scans: [],
    ...over,
  };
}

async function open() {
  const params = Promise.resolve({ code: "cv" });
  await act(async () => {
    renderWithSWR(
      <Suspense>
        <LinkPage params={params} />
      </Suspense>,
    );
  });
}

async function edit() {
  await open();
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  vi.clearAllMocks();
  current = link("cv");
  analytics = stats();
  vi.mocked(apiGet).mockImplementation(async (path) => {
    const result = path.startsWith("/api/links/") ? current : analytics;
    if (result instanceof Error) throw result;
    return result;
  });
  vi.mocked(apiPatch).mockResolvedValue({});
  vi.mocked(apiDelete).mockResolvedValue(undefined);
});

describe("editing", () => {
  it("sends only the changed name and moves to the new address", async () => {
    await edit();
    fill("Name", "resume");
    save();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/links/resume"));
    expect(apiPatch).toHaveBeenCalledWith("/api/links/cv", { alias: "resume" });
  });

  it("sends only the changed destination and stays", async () => {
    await edit();
    fill("Destination", "example.com/new");
    save();
    await waitFor(() =>
      expect(screen.queryByLabelText("Destination")).toBeNull(),
    );
    expect(apiPatch).toHaveBeenCalledWith("/api/links/cv", {
      long_url: "https://example.com/new",
    });
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus();
  });

  it("sends nothing when nothing changed", async () => {
    await edit();
    save();
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
    expect(apiPatch).not.toHaveBeenCalled();
  });

  it.each([
    "This alias is already taken",
    "This alias is reserved",
  ])("keeps the form open on: %s", async (message) => {
    vi.mocked(apiPatch).mockRejectedValue(new Error(message));
    await edit();
    fill("Name", "api");
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("api");
  });

  it("warns about the old name and limits its length", async () => {
    await edit();
    const name = screen.getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("maxLength", "50");
    expect(name).toHaveAccessibleDescription(
      "If you change the name, the old short link stops working.",
    );
  });

  it("turns a link off", async () => {
    await edit();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() =>
      expect(apiDelete).toHaveBeenCalledWith("/api/links/cv"),
    );
  });

  it("turns a link on", async () => {
    current = link("cv", { is_active: false });
    await edit();
    expect(screen.getByText("Turned off")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() =>
      expect(apiPatch).toHaveBeenCalledWith("/api/links/cv", {
        is_active: true,
      }),
    );
  });
});

describe("the QR code", () => {
  it("opens on request and offers both files", async () => {
    await open();
    const toggle = await screen.findByRole("button", { name: "QR code" });
    expect(screen.queryByRole("img", { name: /QR code/ })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(
      await screen.findByRole("img", { name: "QR code for q.nazarf.dev/cv" }),
    ).toHaveAttribute("src", expect.stringMatching(/^data:image\/svg\+xml/));
    expect(screen.getByRole("link", { name: "Download SVG" })).toHaveAttribute(
      "download",
      "cv-qr.svg",
    );
    expect(
      screen.getByRole("button", { name: "Download PNG" }),
    ).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByRole("img", { name: /QR code/ })).toBeNull();
  });
});

describe("clicks", () => {
  it("counts the period and describes the chart", async () => {
    await open();
    expect(
      await screen.findByRole("heading", { name: "5 clicks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Clicks: 29 Dec 3, 30 Dec 2" }),
    ).toBeInTheDocument();
  });

  it("describes hours in UTC", async () => {
    analytics = stats({
      period: "24h",
      daily_clicks: [
        { date: "2026-12-30T08", clicks: 1 },
        { date: "2026-12-30T09", clicks: 4 },
      ],
    });
    await open();
    expect(
      await screen.findByRole("img", { name: "Clicks: 08:00 1, 09:00 4" }),
    ).toBeInTheDocument();
  });

  it("asks for the chosen period", async () => {
    await open();
    fireEvent.change(await screen.findByLabelText("Period"), {
      target: { value: "30d" },
    });
    await waitFor(() =>
      expect(apiGet).toHaveBeenCalledWith("/api/analytics/cv?period=30d"),
    );
  });

  it("switches between sources, countries and devices", async () => {
    await open();
    const row = (name: string) => screen.getByText(name).closest("li");
    await screen.findByText("Opened directly");
    expect(row("Opened directly")).toHaveTextContent("40%");
    expect(row("linkedin.com")).toHaveTextContent("60%");
    const countries = screen.getByRole("button", { name: "Countries" });
    expect(countries).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(countries);
    expect(countries).toHaveAttribute("aria-pressed", "true");
    expect(row("Ukraine")).toHaveTextContent("60%");
    expect(row("T1")).toHaveTextContent("20%");
    fireEvent.click(screen.getByRole("button", { name: "Devices" }));
    expect(row("Mobile")).toHaveTextContent("80%");
    expect(screen.queryByText("Tablet")).toBeNull();
  });

  it("shows at most five entries", async () => {
    analytics = stats({
      top_referers: Array.from({ length: 7 }, (_, i) => ({
        referer: `s${i}.com`,
        clicks: 1,
      })),
    });
    await open();
    await screen.findByText("s0.com");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("says when there are no clicks", async () => {
    analytics = stats({ period_clicks: 0, top_referers: [] });
    await open();
    expect(
      await screen.findByText("No clicks in this period."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });
});

describe("failures", () => {
  it("says when the link is missing", async () => {
    current = new Error("Link not found");
    analytics = new Error("Link not found");
    await open();
    expect(await screen.findByText("Link not found")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("stops showing a cached link once it is gone", async () => {
    await edit();
    current = new Error("Link not found");
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(await screen.findByText("Link not found")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
  });

  it("recovers from a failed load of the link", async () => {
    current = new Error("Failed to fetch link");
    await open();
    await screen.findByText("Failed to fetch link");
    current = link("cv");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "q.nazarf.dev/cv" }),
    ).toBeInTheDocument();
  });

  it("recovers from a failed load of the analytics", async () => {
    analytics = new Error("Failed to fetch analytics");
    await open();
    await screen.findByText("Failed to fetch analytics");
    analytics = stats();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "5 clicks" }),
    ).toBeInTheDocument();
  });
});
