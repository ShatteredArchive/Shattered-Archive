import { ListenEvent } from "../event-emitter/event-dispatcher";

type Module = typeof import("./terminalWidth");

// The module reads storage once, so each case loads its own copy.
function load(): Module {
  let mod!: Module;
  jest.isolateModules(() => {
    mod = jest.requireActual<Module>("./terminalWidth");
  });
  return mod;
}

const KEY = "shatteredArchive.terminal.width.v1";

describe("terminalWidth", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it("accepts each offered width as a string or a number, and nothing else", () => {
    const { parseTerminalWidth } = load();

    expect([parseTerminalWidth("80"), parseTerminalWidth(120), parseTerminalWidth("full")]).toEqual([80, 120, "full"]);
    expect([parseTerminalWidth(null), parseTerminalWidth(""), parseTerminalWidth("80px")]).toEqual(["full", "full", "full"]);
  });

  it("is full when nothing is stored", () => {
    expect(load().getTerminalWidth()).toBe("full");
  });

  it("remembers the choice for the next page load", () => {
    load().setTerminalWidth(120);
    expect(window.localStorage.getItem(KEY)).toBe("120");
    expect(load().getTerminalWidth()).toBe(120);
  });

  it("treats a stored value that is not offered as full", () => {
    window.localStorage.setItem(KEY, "100");
    expect(load().getTerminalWidth()).toBe("full");
  });

  it("announces a change once and stays quiet for the same value", () => {
    const mod = load();
    const heard = jest.fn();
    const off = ListenEvent(mod.TERMINAL_WIDTH_CHANGED_EVENT, heard);

    mod.setTerminalWidth(80);
    mod.setTerminalWidth(80);

    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });

  it("still works for this page when storage is blocked", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const mod = load();

    expect(mod.getTerminalWidth()).toBe("full");
    mod.setTerminalWidth(80);
    expect(mod.getTerminalWidth()).toBe(80);
  });
});
