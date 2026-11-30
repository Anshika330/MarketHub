import { useCallback, useEffect, useState } from 'react';

function useAsyncData(loadData, initialData = null) {
  const [state, setState] = useState({
    data: initialData,
    isLoading: true,
    error: null,
  });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((currentState) => ({
      ...currentState,
      isLoading: true,
      error: null,
    }));

    Promise.resolve()
      .then(() => loadData(controller.signal))
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ data, isLoading: false, error: null });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState((currentState) => ({
            ...currentState,
            isLoading: false,
            error: error instanceof Error ? error : new Error('The request could not be completed.'),
          }));
        }
      });

    return () => controller.abort();
  }, [loadData, retryCount]);

  const retry = useCallback(() => {
    setRetryCount((currentCount) => currentCount + 1);
  }, []);

  return { ...state, retry };
}

export { useAsyncData };
