// Loaded only by `npm run try`. Reports how fast this TV answers a button and how evenly it animates.
const ANIMATION_MS = 400;
const QUIET_MS = 1500;
const LATE_MS = 25; // a frame on a 60 Hz screen takes 16.7

export function measure(report) {
  let lags = [];
  let frames = [];
  let last = null;
  let end = 0;
  let timer;

  const onFrame = (now) => {
    if (last !== null) frames.push(now - last);
    last = now < end ? now : null;
    if (last !== null) requestAnimationFrame(onFrame);
  };
  const send = () => {
    if (!lags.length || !frames.length) return;
    lags.sort((a, b) => a - b);
    const late = frames.filter((ms) => ms > LATE_MS).length;
    const speed = { presses: lags.length, medianMs: lags[lags.length >> 1], worstMs: lags[lags.length - 1], frames: frames.length, late };
    lags = [];
    frames = [];
    Promise.resolve(report(speed)).catch(() => {});
  };

  addEventListener('keydown', ({ timeStamp }) => {
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel(); // answers just after the frame is drawn
      port1.onmessage = () => lags.push(performance.now() - timeStamp);
      port2.postMessage(null);
    });
    end = performance.now() + ANIMATION_MS;
    if (last === null) requestAnimationFrame(onFrame);
    clearTimeout(timer);
    timer = setTimeout(send, QUIET_MS);
  });
}
