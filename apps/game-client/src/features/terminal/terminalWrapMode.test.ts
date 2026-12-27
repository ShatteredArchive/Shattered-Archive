import { ListenEvent } from "../event-emitter/event-dispatcher";

type Module = typeof import("./terminalWrapMode");

// The module reads storage once, so each case loads its own copy.
function load(): Module {
  let mod!: Module;
  jest.isolateModules(() => {
    mod = jest.requireActual<Module>("./terminalWrapMode");
  });
  return mod;
}

const KEY = "shatteredArchive.terminal.wrap.v1";

describe("terminalWrapMode", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it("is word wrapping when nothing is stored", () => {
    expect(load().getTerminalWrapMode()).toBe("word");
  });

  it("stores only the choice that is not the default, and remembers it for the next page load", () => {
    load().setTerminalWrapMode("anywhere");
    expect(window.localStorage.getItem(KEY)).toBe("anywhere");
    expect(load().getTerminalWrapMode()).toBe("anywhere");
  });

  it("removes the stored value when the default is chosen again, so it follows the default from then on", () => {
    const mod = load();
    mod.setTerminalWrapMode("anywhere");
    mod.setTerminalWrapMode("word");

    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(load().getTerminalWrapMode()).toBe("word");
  });

  it("reads anything that is not exactly an offered mode as the default", () => {
    const { parseTerminalWrapMode } = load();

    expect([parseTerminalWrapMode("anywhere"), parseTerminalWrapMode("word")]).toEqual(["anywhere", "word"]);
    expect([parseTerminalWrapMode("Anywhere"), parseTerminalWrapMode(" word"), parseTerminalWrapMode("1"), parseTerminalWrapMode(null), parseTerminalWrapMode(undefined)]).toEqual([
      "word",
      "word",
      "word",
      "word",
      "word",
    ]);
  });

  it("treats a stored value that is not offered as the default", () => {
    window.localStorage.setItem(KEY, "Anywhere");
    expect(load().getTerminalWrapMode()).toBe("word");
  });

  it("gives the running page the new mode at once, with no reload", () => {
    const mod = load();
    expect(mod.getTerminalWrapMode()).toBe("word");
    mod.setTerminalWrapMode("anywhere");
    expect(mod.getTerminalWrapMode()).toBe("anywhere");
  });

  it("announces a change once, with the new mode, and stays quiet for the same value", () => {
    const mod = load();
    const heard = jest.fn();
    const off = ListenEvent(mod.TERMINAL_WRAP_CHANGED_EVENT, heard);

    mod.setTerminalWrapMode("anywhere");
    mod.setTerminalWrapMode("anywhere");

    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({ mode: "anywhere" });
    off();
  });

  it("still works for this page when storage is blocked", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const mod = load();

    expect(mod.getTerminalWrapMode()).toBe("word");
    mod.setTerminalWrapMode("anywhere");
    expect(mod.getTerminalWrapMode()).toBe("anywhere");
    mod.setTerminalWrapMode("word");
    expect(mod.getTerminalWrapMode()).toBe("word");
  });
});
