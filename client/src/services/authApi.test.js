import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOKEN_KEY, login, removeProfileImage, uploadProfileImage } from './authApi';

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

describe('removeProfileImage', () => {
  it('sends an authenticated DELETE request and returns the updated public user', async () => {
    const user = { id: 'synthetic-customer', role: 'Customer', avatarUrl: null };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { user } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(TOKEN_KEY, 'synthetic-token');

    await expect(removeProfileImage()).resolves.toEqual(user);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/uploads/profile-image');
    expect(options.method).toBe('DELETE');
    expect(options.headers.Authorization).toBe('Bearer synthetic-token');
  });
});

describe('login', () => {
  it.each(['Customer', 'Vendor', 'Admin'])('sends and parses the same login contract for %s', async (role) => {
    const credentials = {
      email: `${role.toLowerCase()}@example.test`,
      password: 'synthetic-only-password',
    };
    const data = {
      user: { id: `synthetic-${role.toLowerCase()}`, role },
      token: 'synthetic-only-token',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(login(credentials)).resolves.toEqual(data);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/login');
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body)).toEqual(credentials);
  });

  it('surfaces the backend authentication response message unchanged', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        success: false,
        message: 'Email or password is incorrect.',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(login({
      email: 'synthetic@example.test',
      password: 'synthetic-only-password',
    })).rejects.toThrow('Email or password is incorrect.');
  });
});
