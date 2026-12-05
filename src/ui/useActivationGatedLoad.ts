import { useCallback, useEffect, useRef } from 'react';

/**
 * Defers running `load` while a mounted tab is hidden behind `[hidden]` (`isActive = false`)
 * so background tabs trigger zero IndexedDB or network refreshes while preserving unsaved DOM drafts.
 */
export function useActivationGatedLoad(
  isActive: boolean,
  deps: readonly unknown[],
  load: () => void,
): void {
  const prevDepsRef = useRef<readonly unknown[] | null>(null);
  const pendingReloadRef = useRef(true);

  useEffect(() => {
    const prev = prevDepsRef.current;
    const depsChanged =
      prev === null ||
      prev.length !== deps.length ||
      deps.some((val, index) => !Object.is(val, prev[index]));
    prevDepsRef.current = deps;
    if (depsChanged) {
      pendingReloadRef.current = true;
    }
    if (!isActive || !pendingReloadRef.current) {
      return;
    }
    pendingReloadRef.current = false;
    load();
  });
}

/**
 * Tracks mount status and monotonic request sequence so stale async loads
 * never overwrite newer state or update an unmounted component.
 */
export function useMountedLatestSeq() {
  const mountedRef = useRef(true);
  const seqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const nextSeq = useCallback(() => ++seqRef.current, []);
  const isCurrent = useCallback(
    (seq: number) => mountedRef.current && seq === seqRef.current,
    [],
  );

  return { nextSeq, isCurrent };
}
