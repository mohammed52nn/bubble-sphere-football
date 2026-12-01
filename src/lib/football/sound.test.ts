/// <reference types="bun" />
import { beforeEach, expect, spyOn, test } from "bun:test";
import { isSoundOn, playSound, setSoundOn } from "./sound";

let oscillators = 0;
let clock = 1_000_000;
const store = new Map<string, string>();

class FakeParam {
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  resume() {
    return Promise.resolve();
  }
  createOscillator() {
    oscillators++;
    return {
      type: "sine",
      frequency: new FakeParam(),
      connect: () => {},
      start: () => {},
      stop: () => {},
    };
  }
  createGain() {
    return { gain: new FakeParam(), connect: () => {} };
  }
}

Object.assign(globalThis, {
  window: {
    AudioContext: FakeAudioContext,
    addEventListener: () => {},
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  },
});
spyOn(Date, "now").mockImplementation(() => clock);

beforeEach(() => {
  oscillators = 0;
  clock += 1000; // clear the anti-spam gap between tests
});

test("each sound plays its notes (open = 2, tap = 1)", () => {
  setSoundOn(true);
  oscillators = 0;
  clock += 1000;
  playSound("open");
  expect(oscillators).toBe(2);
  clock += 1000;
  playSound("tap");
  expect(oscillators).toBe(3);
});

test("muting silences everything and is remembered", () => {
  setSoundOn(false);
  expect(isSoundOn()).toBe(false);
  expect(store.get("fb:sound")).toBe("off");
  playSound("open");
  expect(oscillators).toBe(0);
});

test("turning sound back on plays a confirmation tap and clears the flag", () => {
  setSoundOn(true);
  expect(isSoundOn()).toBe(true);
  expect(store.has("fb:sound")).toBe(false);
  expect(oscillators).toBe(1);
});

test("rapid repeats are dropped", () => {
  playSound("tap");
  playSound("tap");
  expect(oscillators).toBe(1);
});
