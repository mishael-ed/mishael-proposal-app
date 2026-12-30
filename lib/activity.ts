/** Counts requests in flight, so one bar at the top of the page can show that the app is working. */
let count = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export function startActivity() {
  count++;
  tell();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    count--;
    tell();
  };
}
export const subscribeActivity = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const isActive = () => count > 0;
