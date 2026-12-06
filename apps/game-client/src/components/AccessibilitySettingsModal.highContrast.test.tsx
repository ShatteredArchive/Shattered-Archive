import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AccessibilitySettingsModal } from "./AccessibilitySettingsModal";

beforeEach(() => window.localStorage.clear());

describe("AccessibilitySettingsModal and high contrast", () => {
  it("has no Prefer high contrast checkbox any more and points to the High Contrast theme", () => {
    render(<AccessibilitySettingsModal isOpen onClose={jest.fn()} />);
    expect(screen.queryByRole("checkbox", { name: /high contrast/i })).not.toBeInTheDocument();
    expect(screen.getByText("For a high contrast look, choose the High Contrast theme: Game, Settings, Graphics, Layout.")).toBeInTheDocument();
  });

  it("saving writes no high contrast flag and no injected CSS block", () => {
    render(<AccessibilitySettingsModal isOpen onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(window.localStorage.getItem("shatteredarchive.accessibility.settings.v1") ?? "").not.toMatch(/preferHighContrast/);
    expect(window.localStorage.getItem("shatteredarchive.userStyleOverrides.appliedCss.v1") ?? "").not.toMatch(/HIGH_CONTRAST/);
  });
});
