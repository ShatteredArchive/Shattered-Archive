// What xterm 5 did by default and xterm 6 does not, named here so the upgrade does not change how the viewer looks or scrolls:
// the font (the default is now plain "monospace") and the wheel speed (one notch now moves 3 rows instead of 6).
export const TERMINAL_OPTIONS = { fontFamily: "courier-new, courier, monospace", scrollSensitivity: 2 };
