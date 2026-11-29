export interface LoopHandlers {
  /** One fixed simulation tick. */
  tick(dt: number): void;
  /** One rendered frame. `time` is seconds since page load, `dt` seconds since the last frame. */
  frame(time: number, dt: number): void;
  /** The page was hidden or stalled for `seconds`; simulate it in one go. */
  catchUp(seconds: number): void;
}

/** Fixed-timestep simulation with decoupled rendering. Returns a function that stops the loop. */
export function startLoop(handlers: LoopHandlers, tickSeconds: number): () => void {
  let last = performance.now();
  let accumulator = 0;
  let handle = 0;

  const frame = (now: number): void => {
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 1) {
      handlers.catchUp(elapsed);
      elapsed = 0;
      accumulator = 0;
    }
    accumulator += elapsed;
    while (accumulator >= tickSeconds) {
      handlers.tick(tickSeconds);
      accumulator -= tickSeconds;
    }
    handlers.frame(now / 1000, elapsed);
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(handle);
}
