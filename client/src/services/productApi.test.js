import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKEN_KEY } from './authApi';
import { fetchProductPage, uploadProductImage } from './productApi';

function createMockXhr() {
  const xhrListeners = new Map();
  const uploadListeners = new Map();
  return {
    upload: {
      addEventListener: vi.fn((type, listener) => uploadListeners.set(type, listener)),
      dispatch(type, event) {
        uploadListeners.get(type)?.(event);
      },
    },
    addEventListener: vi.fn((type, listener) => xhrListeners.set(type, listener)),
    dispatch(type) {
      xhrListeners.get(type)?.();
    },
    open: vi.fn(),
    setRequestHeader: vi.fn(),
    send: vi.fn(),
    abort: vi.fn(),
    status: 201,
    responseText: JSON.stringify({
      success: true,
      data: { url: 'http://localhost:5000/uploads/synthetic.png' },
    }),
  };
}

describe('product API integration helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends combined search, filters, and pagination to the backend', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: [{ id: 'synthetic-product' }],
        pagination: { page: 2, limit: 12, total: 14, totalPages: 2 },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchProductPage({
      search: 'woven bag',
      category: 'Accessories',
      minPrice: 10,
      maxPrice: 80,
      vendorId: 'synthetic-vendor',
      sort: 'price-asc',
      page: 2,
      limit: 12,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/products?search=woven+bag&category=Accessories&minPrice=10&maxPrice=80&vendorId=synthetic-vendor&sort=price-asc&page=2&limit=12',
    );
    expect(result).toEqual({
      products: [{ id: 'synthetic-product' }],
      pagination: { page: 2, limit: 12, total: 14, totalPages: 2 },
    });
  });

  it('reports upload progress and sends the auth token with multipart data', async () => {
    const xhr = createMockXhr();
    const xhrConstructor = vi.fn(function MockXMLHttpRequest() {
      return xhr;
    });
    vi.stubGlobal('XMLHttpRequest', xhrConstructor);
    localStorage.setItem(TOKEN_KEY, 'synthetic-token');
    const onProgress = vi.fn();

    const upload = uploadProductImage(
      new File(['synthetic image'], 'synthetic.png', { type: 'image/png' }),
      onProgress,
    );
    expect(xhr.open).toHaveBeenCalledWith('POST', '/api/uploads/images');
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      'Authorization',
      'Bearer synthetic-token',
    );
    expect(xhr.send.mock.calls[0][0]).toBeInstanceOf(FormData);

    const progressEvent = Object.assign(new Event('progress'), {
      lengthComputable: true,
      loaded: 25,
      total: 100,
    });
    xhr.upload.dispatch('progress', progressEvent);
    expect(onProgress).toHaveBeenCalledWith(25);

    xhr.dispatch('load');
    await expect(upload).resolves.toEqual({
      url: 'http://localhost:5000/uploads/synthetic.png',
    });
  });

  it('surfaces backend upload failures', async () => {
    const xhr = createMockXhr();
    xhr.status = 413;
    xhr.responseText = JSON.stringify({
      success: false,
      message: 'Image uploads must be 5 MB or smaller.',
    });
    vi.stubGlobal('XMLHttpRequest', vi.fn(function MockXMLHttpRequest() {
      return xhr;
    }));

    const upload = uploadProductImage(
      new File(['synthetic image'], 'synthetic.png', { type: 'image/png' }),
    );
    xhr.dispatch('load');

    await expect(upload).rejects.toThrow('Image uploads must be 5 MB or smaller.');
  });
});
