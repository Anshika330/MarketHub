import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOKEN_KEY, uploadProfileImage } from './authApi';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('uploadProfileImage', () => {
  it('posts the image as multipart form data with the current bearer token', async () => {
    const user = {
      id: 'synthetic-customer',
      role: 'Customer',
      avatarUrl: 'https://images.example.test/avatar.png',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { user } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(TOKEN_KEY, 'synthetic-token');
    const file = new File(['image'], 'avatar.png', { type: 'image/png' });

    await expect(uploadProfileImage(file)).resolves.toEqual(user);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/uploads/profile-image');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer synthetic-token');
    expect(options.headers['Content-Type']).toBeUndefined();
    expect(options.body.get('image').name).toBe('avatar.png');
  });
});
