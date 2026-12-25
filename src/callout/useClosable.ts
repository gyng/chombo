import { useEffect, useState } from "react";

/** True a moment after the show is done, so that a tap meant to skip it cannot close the result unseen. */
export function useClosable(done: boolean): boolean {
  const [closable, setClosable] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setClosable(true), 400);
    return () => clearTimeout(timer);
  }, [done]);
  return closable;
}
