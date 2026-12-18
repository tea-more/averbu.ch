const PULL = 40;

export function watchChatBack(box, inChat, close) {
  const onCover = () => inChat() && box.scrollTop <= 1;

  function atStart(target) {
    const area = target.closest('textarea');
    if (area && (area.value || area.scrollHeight > area.clientHeight + 1)) return false;
    const log = target.closest('.transcript');
    // column-reverse puts zero at the newest message and negative offsets above it.
    return !log || log.scrollHeight - log.clientHeight + Math.min(0, log.scrollTop) <= 2;
  }

  let lastWheel = -Infinity, travel = 0, locked = false;
  let reading = false, previous = 0;
  function wheel(event) {
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || !event.deltaY) return;
    const gap = event.timeStamp - lastWheel;
    lastWheel = event.timeStamp;
    if (gap > 120) {
      travel = 0;
      locked = false;
      reading = false;
    }
    // Momentum from Projects must stop on the cover, even after scroll snap.
    if (!onCover()) locked = true;
    if (locked) return;

    if (event.deltaY > 0 || Math.abs(event.deltaX) > -event.deltaY) {
      travel = 0;
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.clientHeight : 1;
    const up = -event.deltaY * unit;
    // Ignore a fading flick that just reached the oldest message. A new
    // push or a sustained pull at the edge can dismiss chat immediately.
    const coasting = reading && gap < 60 && up < previous;
    previous = up;
    if (!atStart(event.target) || coasting) {
      reading = true;
      travel = 0;
      return;
    }
    reading = false;
    if (event.cancelable) event.preventDefault();
    travel += up;
    if (travel >= PULL) {
      locked = true;
      close();
    }
  }

  let start;
  function touchStart(event) {
    const point = event.touches[0];
    start = event.touches.length === 1 && onCover()
      ? { x: point.clientX, y: point.clientY, edge: atStart(event.target) } : null;
  }
  function touchMove(event) {
    if (!start) return;
    if (event.touches.length !== 1 || !onCover()) {
      start = null;
      return;
    }
    const point = event.touches[0];
    const dx = Math.abs(point.clientX - start.x), dy = point.clientY - start.y;
    if (dy < -8 || dx > Math.max(20, dy)) {
      start = null;
    } else if (!start.edge || !atStart(event.target)) {
      // Start counting at the edge, excluding the drag used to read older turns.
      touchStart(event);
    } else if (dy >= PULL) {
      start = null;
      close();
    }
  }

  // Inspect the edge before native scrolling. A passive wheel listener can
  // see the final scrollTop and mistake a trip to the first turn for a pull.
  box.addEventListener('wheel', wheel, { passive: false, capture: true });
  box.addEventListener('touchstart', touchStart, { passive: true, capture: true });
  box.addEventListener('touchmove', touchMove, { passive: true, capture: true });
  return () => {
    box.removeEventListener('wheel', wheel, true);
    box.removeEventListener('touchstart', touchStart, true);
    box.removeEventListener('touchmove', touchMove, true);
  };
}
