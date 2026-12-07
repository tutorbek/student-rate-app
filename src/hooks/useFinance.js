import { useCallback, useEffect, useRef, useState } from "react";
import { financeApi } from "../utils/finance";

export function useFinance(enabled) {
  const [snapshot, setSnapshot] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await financeApi("/billing");
      if (request === generation.current) setSnapshot(next);
      return next;
    } catch (e) {
      if (request === generation.current) setError(e.message);
      throw e;
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    setSnapshot(null);
    setError("");
    if (enabled) refresh().catch(() => {});
    return () => {
      // This is a request-generation counter, not a DOM ref. Invalidate all pending responses.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
  }, [enabled, refresh]);
  return { snapshot, error, loading, refresh };
}
