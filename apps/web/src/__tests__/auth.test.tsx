import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { type Cache, SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/(auth)/callback/route";
import LoginPage from "@/app/(auth)/login/page";
import { useApiSWR } from "@/hooks/useApiSWR";
import { useAuth } from "@/hooks/useAuth";

const { auth, router } = vi.hoisted(() => ({
  auth: {
    signOut: vi.fn(),
    signInWithOAuth: vi.fn(),
    exchangeCodeForSession: vi.fn(),
  },
  router: { push: vi.fn(), refresh: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth }),
}));
vi.mock("@/lib/api", () => ({ apiGet: async () => "first account" }));

beforeEach(() => {
  vi.clearAllMocks();
  auth.signOut.mockResolvedValue({ error: null });
  auth.signInWithOAuth.mockResolvedValue({ error: null });
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  window.history.replaceState(null, "", "/login");
});

describe("callback", () => {
  it.each([
    "@evil.example",
    ".evil.example",
    "//evil.example",
  ])("stays on the site for next=%s", async (next) => {
    const res = await GET(
      new Request(`https://qurl.test/callback?code=c&next=${next}`),
    );
    expect(res.headers.get("location")).toBe("https://qurl.test/links");
  });
});

describe("signing out", () => {
  it("forgets the data of the account", async () => {
    const cache: Cache = new Map();
    const { result } = renderHook(
      () => ({ auth: useAuth(), me: useApiSWR<string>("/api/me") }),
      {
        wrapper: ({ children }) => (
          <SWRConfig value={{ provider: () => cache }}>{children}</SWRConfig>
        ),
      },
    );
    await waitFor(() => expect(result.current.me.data).toBe("first account"));
    await act(() => result.current.auth.signOut());
    expect(cache.get("/api/me")?.data).toBeUndefined();
    expect(router.push).toHaveBeenCalledWith("/login");
  });
});

describe("LoginPage", () => {
  it("shows why Google sign-in did not start", async () => {
    auth.signInWithOAuth.mockResolvedValue({
      error: new Error("Provider is not enabled"),
    });
    render(<LoginPage />);
    fireEvent.click(
      screen.getByRole("button", { name: "Continue with Google" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Provider is not enabled",
    );
  });

  it("says when the sign-in could not be finished", async () => {
    window.history.replaceState(null, "", "/login?error=auth");
    render(<LoginPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign-in did not finish. Try again.",
    );
  });

  it("shows no error on a normal visit", () => {
    render(<LoginPage />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
