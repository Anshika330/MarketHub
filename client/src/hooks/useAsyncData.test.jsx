import { act, renderHook, waitFor } from '@testing-library/react';
import { useCallback } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useAsyncData } from './useAsyncData';

describe('useAsyncData', () => {
  it('reports loading and success, and reruns the loader for changed dependencies', async () => {
    const { result, rerender } = renderHook(
      ({ productId }) => {
        const loadData = useCallback(async () => `product:${productId}`, [productId]);
        return useAsyncData(loadData);
      },
      { initialProps: { productId: 'first' } },
    );

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe('product:first'));
    expect(result.current.error).toBeNull();

    rerender({ productId: 'second' });
    await waitFor(() => expect(result.current.data).toBe('product:second'));
  });

  it('ignores a stale response and aborts the previous request', async () => {
    const pending = [];
    const { result, rerender } = renderHook(
      ({ requestId }) => {
        const loadData = useCallback((signal) => new Promise((resolve) => {
          pending.push({ resolve, signal, requestId });
        }), [requestId]);
        return useAsyncData(loadData);
      },
      { initialProps: { requestId: 'old' } },
    );

    await waitFor(() => expect(pending).toHaveLength(1));
    rerender({ requestId: 'new' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal.aborted).toBe(true);

    await act(async () => pending[0].resolve('stale'));
    expect(result.current.data).toBeNull();
    await act(async () => pending[1].resolve('current'));
    await waitFor(() => expect(result.current.data).toBe('current'));
  });

  it('surfaces errors and retries without remounting', async () => {
    const loadData = vi.fn()
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce('recovered');
    const { result } = renderHook(() => useAsyncData(loadData));

    await waitFor(() => expect(result.current.error?.message).toBe('Network unavailable'));
    expect(result.current.isLoading).toBe(false);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.data).toBe('recovered'));
    expect(loadData).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
  });
});
