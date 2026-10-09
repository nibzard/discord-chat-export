import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFullHistory } from '../../src/history.js';

let scroller;
let list;
let collected;
function message(id) {
  return `<li id="chat-messages-1-${id}"><div id="message-content-${id}">${id}</div></li>`;
}
function start() {
  list.insertAdjacentHTML('afterbegin', '<div>This is the beginning of your direct message history with Alice.</div>');
}
function run() {
  return loadFullHistory({
    collect: () => {
      for (const el of list.querySelectorAll('li')) collected.add(el.id);
    },
    assertChannel: () => {},
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div style="overflow-y: auto"><ol data-list-id="chat-messages">${message(1000)}</ol></div>`;
  list = document.querySelector('ol');
  scroller = list.parentElement;
  Object.defineProperty(scroller, 'clientHeight', { value: 100 });
  scroller.scrollTop = 0;
  collected = new Set();
});
afterEach(() => vi.useRealTimers());

describe('full history loading', () => {
  it('waits through slow pages and captures messages removed between scroll polls', async () => {
    const done = run();
    await vi.advanceTimersByTimeAsync(5000);
    list.innerHTML = message(900);
    await Promise.resolve();
    list.innerHTML = message(800);
    await Promise.resolve();
    start();
    await vi.advanceTimersByTimeAsync(700);
    await done;
    expect([...collected]).toEqual(['chat-messages-1-1000', 'chat-messages-1-900', 'chat-messages-1-800']);
  });

  it('scrolls overlapping viewports and continues past 500 iterations', async () => {
    scroller.scrollTop = 50000;
    const done = run();
    expect(scroller.scrollTop).toBe(49950);
    await vi.advanceTimersByTimeAsync(700 * 510);
    expect(scroller.scrollTop).toBe(50000 - 50 * 511);
    start();
    await vi.advanceTimersByTimeAsync(700);
    await done;
  });

  it('reports a stall instead of declaring an incomplete conversation complete', async () => {
    // Text inside a real message must not impersonate the beginning marker.
    list.querySelector('div').textContent = 'This is the beginning of your direct message history with Alice.';
    const result = run().catch((error) => error);
    await vi.advanceTimersByTimeAsync(121000);
    expect((await result).message).toContain('History loading stalled');
  });

  it('retries the top boundary and does not count retry nudges as progress', async () => {
    const positions = [];
    let top = 0;
    Object.defineProperty(scroller, 'scrollTop', {
      get: () => top,
      set: (value) => { top = value; positions.push(value); },
    });
    const result = run().catch((error) => error);
    await vi.advanceTimersByTimeAsync(121000);
    expect(positions).toContain(200);
    expect(positions).toContain(0);
    expect((await result).message).toContain('History loading stalled');
  });

  it('finds a replacement scroller while loading', async () => {
    const done = run();
    const replacement = scroller.cloneNode(true);
    Object.defineProperty(replacement, 'clientHeight', { value: 100 });
    replacement.scrollTop = 200;
    scroller.replaceWith(replacement);
    list = replacement.querySelector('ol');
    await vi.advanceTimersByTimeAsync(700);
    expect(replacement.scrollTop).toBe(150);
    start();
    await vi.advanceTimersByTimeAsync(700);
    await done;
  });

  it('recovers an unmounted message list using its retained scroll container', async () => {
    const done = run();
    list.remove();
    await vi.advanceTimersByTimeAsync(5600);
    expect(scroller.scrollTop).toBe(200);
    await vi.advanceTimersByTimeAsync(700);
    expect(scroller.scrollTop).toBe(0);
    // A slow request can outlast the previous 30-second deadline.
    await vi.advanceTimersByTimeAsync(40000);
    list.innerHTML = message(900);
    scroller.append(list);
    start();
    await vi.advanceTimersByTimeAsync(700);
    await done;
    expect([...collected]).toEqual(['chat-messages-1-1000', 'chat-messages-1-900']);
  });

  it('does not keep moving upward while the message list is empty', async () => {
    scroller.scrollTop = 1000;
    const done = run();
    expect(scroller.scrollTop).toBe(950);
    list.innerHTML = '';
    await vi.advanceTimersByTimeAsync(4200);
    expect(scroller.scrollTop).toBe(950);
    await vi.advanceTimersByTimeAsync(1400);
    expect(scroller.scrollTop).toBe(1150);
    await vi.advanceTimersByTimeAsync(700);
    expect(scroller.scrollTop).toBe(950);
    list.innerHTML = message(900);
    start();
    await vi.advanceTimersByTimeAsync(700);
    await done;
  });

  it('does not mistake repeated disappearance and return of the same messages for progress', async () => {
    const result = run().catch((error) => error);
    for (let i = 0; i < 12; i++) {
      list.innerHTML = '';
      await vi.advanceTimersByTimeAsync(5000);
      list.innerHTML = message(1000);
      await vi.advanceTimersByTimeAsync(5000);
    }
    await vi.advanceTimersByTimeAsync(1400);
    expect((await result).message).toContain('History loading stalled');
  });

  it('times out even when scroll anchoring bounces every return to the top', async () => {
    let top = 0;
    Object.defineProperty(scroller, 'scrollTop', {
      get: () => top,
      set: (value) => { top = value === 0 ? 100 : value; },
    });
    const result = run().catch((error) => error);
    await vi.advanceTimersByTimeAsync(125000);
    expect((await result).message).toContain('History loading stalled');
  });

  it('recognizes introduction text alongside the message list', async () => {
    scroller.insertAdjacentHTML('afterbegin', '<h3>Welcome to #general!</h3>');
    await run();
    expect(collected.size).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops immediately on cancellation and cleans up timers and observation', async () => {
    const controller = new AbortController();
    const collect = vi.fn();
    const result = loadFullHistory({ collect, assertChannel: () => {}, signal: controller.signal })
      .catch((error) => error);
    controller.abort(new Error('Stopped'));
    expect((await result).message).toBe('Stopped');
    const calls = collect.mock.calls.length;
    list.innerHTML = message(123);
    await Promise.resolve();
    expect(collect).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aborts on navigation and disconnects its message observer', async () => {
    let changed = false;
    const collect = vi.fn();
    const result = loadFullHistory({ collect, assertChannel: () => {
      if (changed) throw new Error('channel changed');
    } }).catch((error) => error);
    changed = true;
    await vi.advanceTimersByTimeAsync(700);
    expect((await result).message).toBe('channel changed');
    const count = collect.mock.calls.length;
    list.innerHTML = message(42);
    await Promise.resolve();
    expect(collect).toHaveBeenCalledTimes(count);
  });
});
