
import { useCallback, useEffect, useRef, useState } from 'react';

interface Options<A extends unknown[]> {
    /**
     * Query mode: arguments to call the function with automatically.
     * Re-runs whenever their values change. `null` skips the call.
     * Leave it out for mutation mode (call `run(...)` yourself).
     */
    auto?: NoInfer<A> | null;
}

/**
 * One hook for API functions (GET, POST, PUT, PATCH, DELETE).
 *
 * Query:
 *   const q = useAsync(fetchOrderById, { auto: id ? [id] : null });
 *
 * Mutation:
 *   const m = useAsync(createShipment);
 *   const created = await m.run({ ... });
 */
export function useAsync<T, A extends unknown[]>(
    fn: (...args: A) => Promise<T>,
    options: Options<A> = {}
) {
    const { auto } = options;

    const [data, setData] = useState<T>();
    const [loading, setLoading] = useState(auto != null);
    const [error, setError] = useState<Error | null>(null);
    const [tick, setTick] = useState(0);

    const fnRef = useRef(fn);
    const autoRef = useRef(auto);

    const latest = useRef(0);
    const mounted = useRef(true);

    // Synchronize refs after render, not during render.
    useEffect(() => {
        fnRef.current = fn;
    }, [fn]);

    useEffect(() => {
        autoRef.current = auto;
    }, [auto]);

    // Track component lifecycle.
    useEffect(() => {
        mounted.current = true;

        return () => {
            mounted.current = false;
        };
    }, []);

    /**
     * Runs the function.
     * Resolves to the result, or undefined if it failed.
     */
    const run = useCallback(async (...args: A): Promise<T | undefined> => {
        const id = ++latest.current;

        const isLatest = () =>
            id === latest.current && mounted.current;

        setLoading(true);
        setError(null);

        try {
            const result = await fnRef.current(...args);

            if (isLatest()) {
                setData(result);
            }

            return result;
        } catch (err) {
            if (isLatest()) {
                setError(
                    err instanceof Error
                        ? err
                        : new Error('Request failed')
                );
            }

            return undefined;
        } finally {
            if (isLatest()) {
                setLoading(false);
            }
        }
    }, []);

    // Query mode: rerun when argument values change.
    const key = auto == null ? null : JSON.stringify(auto);

    useEffect(() => {
        const args = autoRef.current;

        if (key === null || args == null) {
            setLoading(false);
            return;
        }

        void run(...args);

        return () => {
            // Ignore the in-flight response if arguments change.
            latest.current++;
        };
    }, [key, tick, run]);

    const refetch = useCallback(() => {
        setTick((current) => current + 1);
    }, []);

    return {
        data,
        loading,
        error,
        run,
        refetch,
    };
}
