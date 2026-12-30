import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("loads the page again from the server", () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<ErrorPage error={new Error("Failed to load chunk")} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reload).toHaveBeenCalled();
});
