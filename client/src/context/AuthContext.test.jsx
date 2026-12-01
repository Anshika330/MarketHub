import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const sessionStorageKey = 'markethub-demo-session';
const tokenStorageKey = 'markethub-auth-token';

function LoginHarness({ role }) {
  const { currentUser, login } = useAuth();

  return (
    <>
      <span data-testid="current-role">{currentUser?.role || 'signed-out'}</span>
      <button
        type="button"
        onClick={() => login(`${role.toLowerCase()}@example.test`, 'synthetic-only-password')}
      >
        Log in
      </button>
    </>
  );
}

function ProfilePictureHarness() {
  const { currentUser, removeProfilePicture } = useAuth();

  return (
    <>
      <span data-testid="avatar-url">{currentUser?.avatarUrl || 'default-avatar'}</span>
      <button type="button" onClick={removeProfilePicture}>Remove picture</button>
    </>
  );
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('AuthContext login state', () => {
  it.each(['Customer', 'Vendor', 'Admin'])('stores the returned %s public session', async (role) => {
    const user = {
      id: `synthetic-${role.toLowerCase()}`,
      name: `Synthetic ${role}`,
      role,
      status: role === 'Vendor' ? 'Verified' : 'Active',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { user, token: 'synthetic-only-token' },
      }),
    }));

    render(
      <AuthProvider>
        <LoginHarness role={role} />
      </AuthProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-role').textContent).toBe(role);
    });
    expect(localStorage.getItem(tokenStorageKey)).toBe('synthetic-only-token');
    expect(JSON.parse(localStorage.getItem(sessionStorageKey))).toEqual(user);
  });
});

describe('AuthContext profile picture removal', () => {
  it('updates currentUser and the stored public session after removal', async () => {
    const currentUser = {
      id: 'synthetic-customer',
      name: 'Synthetic Customer',
      role: 'Customer',
      avatarUrl: 'https://images.example.test/profile.png',
    };
    const updatedUser = { ...currentUser, avatarUrl: null };
    localStorage.setItem(tokenStorageKey, 'synthetic-only-token');
    localStorage.setItem(sessionStorageKey, JSON.stringify(currentUser));
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url, options = {}) => Promise.resolve({
      ok: true,
      json: async () => (options.method === 'DELETE'
        ? { success: true, data: { user: updatedUser } }
        : { success: true, data: currentUser }),
    })));

    render(
      <AuthProvider>
        <ProfilePictureHarness />
      </AuthProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove picture' }));

    await waitFor(() => {
      expect(screen.getByTestId('avatar-url').textContent).toBe('default-avatar');
    });
    expect(JSON.parse(localStorage.getItem(sessionStorageKey))).toEqual(updatedUser);
  });
});
