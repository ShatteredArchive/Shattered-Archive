import type { CSSProperties } from "react";

// One look for the toolbar buttons and options of both tabs (Paste / Text Log and JSONL Playback). The buttons set only what
// differs from the template defaults in src/index.css (colours, padding, font size); the corner radius and font come from there,
// so a new toolbar button in either tab uses btnStyle and looks the same as the rest.

/** A compact dark toolbar button. */
export const btnStyle: CSSProperties = {
  background: "#2e2e2e", color: "#ddd", border: "1px solid #444",
  padding: "2px 8px", cursor: "pointer", fontSize: 12,
};

/** One checkbox option of the toolbar ("Skip damage summaries" and the like). */
export const optionLabelStyle: CSSProperties = {
  display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#bbb", cursor: "pointer", userSelect: "none",
};

/** The group that holds the options, set off from the buttons by a divider. */
export const optionGroupStyle: CSSProperties = {
  marginLeft: 4, borderLeft: "1px solid #444", paddingLeft: 8, display: "flex", gap: 12, alignItems: "center",
};
