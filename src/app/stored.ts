/** Something kept on this phone that several parts of the page show. `read` makes sense of what was saved, even when damaged. */
export function stored<T>(key: string, read: (saved: unknown) => T) {
  let value: T | undefined;
  const watchers = new Set<() => void>();
  const get = (): T => {
    if (value === undefined) {
      let saved: unknown = null;
      try { saved = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* Start again. */ }
      value = read(saved);
    }
    return value;
  };
  return {
    get,
    set(next: T) {
      value = next;
      localStorage.setItem(key, JSON.stringify(next));
      for (const changed of watchers) changed();
    },
    watch(changed: () => void) {
      watchers.add(changed);
      return () => watchers.delete(changed);
    },
  };
}
