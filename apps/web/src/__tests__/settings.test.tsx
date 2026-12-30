import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/(dashboard)/settings/page";
import { AuthForm } from "@/components/auth/AuthForm";
import { apiGet } from "@/lib/api";
import { renderWithSWR } from "./support";

const { setTheme, signOut } = vi.hoisted(() => ({
  setTheme: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ apiGet: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ signOut }) }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { email: "me@example.com" } } }),
    },
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiGet).mockResolvedValue({ links_count: 3, links_limit: 20 });
});

describe("SettingsPage", () => {
  it("shows the account and how many links are used", async () => {
    renderWithSWR(<SettingsPage />);
    expect(await screen.findByText("me@example.com")).toBeInTheDocument();
    expect(await screen.findByText("3 of 20 links used")).toBeInTheDocument();
  });

  it("changes the theme", async () => {
    renderWithSWR(<SettingsPage />);
    const theme = await screen.findByLabelText("Theme");
    expect(theme).toHaveValue("system");
    for (const value of ["light", "dark"]) {
      fireEvent.change(theme, { target: { value } });
      expect(setTheme).toHaveBeenLastCalledWith(value);
    }
    await screen.findByText("3 of 20 links used");
  });

  it("signs out", async () => {
    renderWithSWR(<SettingsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    await screen.findByText("3 of 20 links used");
  });

  it("recovers from a failed load", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new Error("Failed to load"));
    renderWithSWR(<SettingsPage />);
    expect(await screen.findByText("Failed to load")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("3 of 20 links used")).toBeInTheDocument();
  });
});

describe("AuthForm", () => {
  it("announces an error", () => {
    render(
      <AuthForm
        title="Sign in"
        error="Invalid login credentials"
        loading={false}
        submitLabel="Sign in"
        loadingLabel="Signing in"
        onSubmit={vi.fn()}
        footer={null}
      >
        {null}
      </AuthForm>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Invalid login credentials",
    );
  });
});
