import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Page } from "@/components/Page";
import { Button, StatusLine, TextField } from "@/components/ui";

describe("TextField", () => {
  it("ties the label and the hint to the input", () => {
    render(<TextField label="Name" hint="Letters only" />);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
      "Letters only",
    );
  });

  it("keeps a hidden label available to assistive technology", () => {
    render(<TextField label="Long link" hideLabel />);
    expect(screen.getByLabelText("Long link")).toBeInTheDocument();
    expect(screen.getByText("Long link")).toHaveClass("sr-only");
  });
});

describe("Button", () => {
  it("does not submit a form unless asked to", () => {
    render(
      <>
        <Button>Copy</Button>
        <Button type="submit">Save</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Copy" })).toHaveAttribute(
      "type",
      "button",
    );
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
      "type",
      "submit",
    );
  });
});

describe("StatusLine", () => {
  it("is in the page before it has anything to say", () => {
    const { rerender } = render(<StatusLine />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    rerender(<StatusLine>Copied</StatusLine>);
    expect(status).toHaveTextContent("Copied");
  });
});

describe("Page", () => {
  it("links home and to the given action", () => {
    render(
      <Page action={{ href: "/settings", label: "Settings" }}>content</Page>,
    );
    expect(screen.getByRole("link", { name: "Qurl" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(screen.getByRole("main")).toHaveTextContent("content");
  });
});
