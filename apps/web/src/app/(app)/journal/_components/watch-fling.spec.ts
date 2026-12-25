// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchFling } from "./watch-fling";

describe("watchFling", () => {
  let scroller: HTMLElement;
  let stopWatching: () => void;
  const onChange = vi.fn();
  const onMoving = vi.fn();
  const send = (type: string) => scroller.dispatchEvent(new Event(type));
  /** Glide for some time without a scroll event. */
  const glide = (ms: number) => {
    for (let at = 0; at < ms; at += 50) {
      scroller.scrollTop += 1;
      vi.advanceTimersByTime(50);
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("onscrollend", null);
    scroller = document.createElement("div");
    stopWatching = watchFling(scroller, { onChange, onMoving });
  });
  afterEach(() => {
    stopWatching();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("moves until the browser says the page stopped", () => {
    send("touchstart");
    send("touchend");
    glide(3000);
    expect(onMoving).toHaveBeenCalledTimes(60);
    expect(onChange.mock.calls).toEqual([[true]]);
    send("scrollend");
    glide(200);
    expect(onMoving).toHaveBeenCalledTimes(60);
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it("follows a finger that caught a fling, which sends no touch events", () => {
    send("touchstart");
    send("scrollend");
    send("scroll");
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("stops when the page stands still and no end was reported", () => {
    send("touchstart");
    vi.advanceTimersByTime(2000);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("leaves a mouse wheel alone", () => {
    send("scroll");
    vi.advanceTimersByTime(200);
    expect(onChange).not.toHaveBeenCalled();
  });
});
