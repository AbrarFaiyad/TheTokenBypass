// Preserve the latest nonempty snapshot, including during streaming.
// Completion is a heuristic: uninterrupted quiet with unchanged text.
export function createCompletionTracker(quietMs = 5000) {
  let last = "";
  let quietSince = null;
  return {
    get text() { return last; },
    observe(text, streaming, now) {
      const changed = text !== last;
      if (text) last = text;
      if (!text || streaming) {
        quietSince = null;
        return false;
      }
      if (changed || quietSince === null) quietSince = now;
      return now - quietSince >= quietMs;
    },
  };
}
