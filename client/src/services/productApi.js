const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const TOKEN_KEY = 'markethub-auth-token';

function withQuery(endpoint, query = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  });
  const queryString = searchParams.toString();
  return queryString ? `${endpoint}?${queryString}` : endpoint;
}

async function request(endpoint, options = {}) {
  const requestUrl = `${API_BASE_URL}${endpoint}`;
  let response;
  const { query, ...fetchOptions } = options;

  try {
    response = await fetch(requestUrl, {
      ...fetchOptions,
      headers: {
        ...(localStorage.getItem(TOKEN_KEY) ? { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` } : {}),
        ...(fetchOptions.body && !(fetchOptions.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...fetchOptions.headers,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

    console.error('MarketHub product API request failed:', {
      endpoint,
      message: error instanceof Error ? error.message : 'Network request failed',
    });
    throw new Error(
      `Unable to reach the product service at ${API_BASE_URL}. Please check that the backend is running and CORS allows this frontend.`,
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    console.error('MarketHub product API returned invalid JSON:', {
      endpoint,
      status: response.status,
      message: error instanceof Error ? error.message : 'Invalid JSON response',
    });
    throw new Error('The product service returned an invalid response.');
  }

  if (!response.ok || payload.success !== true) {
    console.error('MarketHub product API returned an unsuccessful response:', {
      endpoint,
      status: response.status,
      message: payload.message || 'Unknown API error',
    });
    throw new Error(payload.message || 'The product service could not complete the request.');
  }

  return payload;
}

async function fetchProducts(options) {
  const { query, ...requestOptions } = options || {};
  const payload = await request(withQuery('/products', query), requestOptions);

  if (!Array.isArray(payload.data)) {
    throw new Error('The product service returned an invalid product list.');
  }

  return payload.data;
}

async function fetchProductPage(query, options = {}) {
  const payload = await request(withQuery('/products', query), options);

  if (!Array.isArray(payload.data) || !payload.pagination) {
    throw new Error('The product service returned an invalid product page.');
  }

  return { products: payload.data, pagination: payload.pagination };
}

async function fetchProductById(productId, options) {
  const payload = await request(`/products/${encodeURIComponent(productId)}`, options);

  if (!payload.data || typeof payload.data !== 'object') {
    throw new Error('The product service returned an invalid product.');
  }

  return payload.data;
}

async function createProduct(product) {
  const payload = await request('/products', {
    method: 'POST',
    body: JSON.stringify(product),
  });
  return payload.data;
}

async function updateProduct(productId, product) {
  const payload = await request(`/products/${encodeURIComponent(productId)}`, {
    method: 'PUT',
    body: JSON.stringify(product),
  });
  return payload.data;
}

async function deleteProduct(productId) {
  await request(`/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
  });
}

function uploadProductImage(file, onProgress = () => {}, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('image', file);

    const handleAbort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
      return;
    }
    signal?.addEventListener('abort', handleAbort, { once: true });

    const cleanup = () => signal?.removeEventListener('abort', handleAbort);
    xhr.open('POST', `${API_BASE_URL}/uploads/images`);
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.addEventListener('load', () => {
      cleanup();
      let payload;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error('The upload service returned an invalid response.'));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300 || payload.success !== true) {
        reject(new Error(payload.message || 'The image upload could not be completed.'));
        return;
      }
      if (typeof payload.data?.url !== 'string') {
        reject(new Error('The upload service returned an invalid image URL.'));
        return;
      }
      resolve(payload.data);
    });
    xhr.addEventListener('error', () => {
      cleanup();
      reject(new Error('Unable to reach the image upload service.'));
    });
    xhr.addEventListener('abort', () => {
      cleanup();
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
    });
    xhr.send(formData);
  });
}

export {
  createProduct,
  deleteProduct,
  fetchProductById,
  fetchProductPage,
  fetchProducts,
  uploadProductImage,
  updateProduct,
};
