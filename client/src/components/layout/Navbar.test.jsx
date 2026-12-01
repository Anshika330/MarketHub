import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import Navbar from './Navbar';

const authApi = vi.hoisted(() => ({
  TOKEN_KEY: 'markethub-auth-token',
  fetchMe: vi.fn(),
  fetchUsers: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  removeProfileImage: vi.fn(),
  updateUserStatus: vi.fn(),
  uploadProfileImage: vi.fn(),
}));

vi.mock('../../services/authApi', () => authApi);
vi.mock('../../context/CartContext', () => ({
  useCart: () => ({ itemCount: 0 }),
}));

const sessionStorageKey = 'markethub-demo-session';

function renderNavbar(currentUser) {
  localStorage.setItem(authApi.TOKEN_KEY, 'synthetic-session-token');
  localStorage.setItem(sessionStorageKey, JSON.stringify(currentUser));
  authApi.fetchMe.mockResolvedValue(currentUser);

  return render(
    <AuthProvider>
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    </AuthProvider>,
  );
}

function makeUser(role, avatarUrl) {
  return {
    id: `synthetic-${role.toLowerCase()}`,
    name: `Synthetic ${role}`,
    email: `${role.toLowerCase()}@example.test`,
    role,
    status: role === 'Vendor' ? 'Pending' : 'Active',
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

describe('Navbar profile picture', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.values(authApi).forEach((value) => {
      if (typeof value?.mockReset === 'function') {
        value.mockReset();
      }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it.each(['Customer', 'Vendor', 'Admin'])('shows the clickable profile avatar for %s accounts', (role) => {
    const currentUser = makeUser(role, 'https://images.example.test/profile.png');
    renderNavbar(currentUser);

    const avatar = screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    });
    expect(document.querySelector('.account-summary small').textContent).toBe(role);
    expect(avatar.querySelector('img')?.getAttribute('src')).toBe(currentUser.avatarUrl);
    expect(screen.queryByLabelText('Upload profile picture')).toBeNull();
    expect(screen.queryByText('JPEG, PNG or WebP · Max 5 MB')).toBeNull();
  });

  it('shows the same default avatar when avatarUrl is missing', async () => {
    const currentUser = makeUser('Customer');
    renderNavbar(currentUser);

    const avatar = await screen.findByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    });
    expect(avatar.querySelector('svg')).toBeTruthy();
    expect(avatar.querySelector('img')).toBeNull();
  });

  it('opens the two picture options and closes the dropdown on outside click', async () => {
    const currentUser = makeUser('Customer', 'https://images.example.test/profile.png');
    const user = userEvent.setup();
    renderNavbar(currentUser);

    await user.click(screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    }));
    expect(screen.getByRole('button', { name: 'Change Picture' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Picture' }).disabled).toBe(false);
    expect(screen.getByText('JPEG, PNG or WebP · Max 5 MB')).toBeTruthy();

    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Change Picture' })).toBeNull();
    });
    expect(screen.queryByText('JPEG, PNG or WebP · Max 5 MB')).toBeNull();
  });

  it('uploads a supported image and immediately updates the Navbar and stored session', async () => {
    const currentUser = makeUser('Customer');
    const updatedUser = {
      ...currentUser,
      avatarUrl: 'https://images.example.test/updated-profile.webp',
    };
    authApi.uploadProfileImage.mockResolvedValue(updatedUser);
    const user = userEvent.setup();
    renderNavbar(currentUser);

    await user.click(screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    }));
    await user.click(screen.getByRole('button', { name: 'Change Picture' }));
    const file = new File(['profile image'], 'profile.webp', { type: 'image/webp' });
    await user.upload(screen.getByLabelText('Upload profile picture'), file);

    await waitFor(() => {
      expect(authApi.uploadProfileImage).toHaveBeenCalledWith(file);
      expect(
        screen
          .getByRole('button', { name: `${currentUser.name}'s profile picture options` })
          .querySelector('img')
          ?.getAttribute('src'),
      ).toBe(updatedUser.avatarUrl);
      expect(JSON.parse(localStorage.getItem(sessionStorageKey))).toEqual(updatedUser);
    });
    expect(screen.getByRole('status').textContent).toBe('Profile picture updated.');
  });

  it('removes the picture, restores the default avatar, and updates the stored session', async () => {
    const currentUser = makeUser('Vendor', 'https://images.example.test/profile.png');
    const updatedUser = { ...currentUser, avatarUrl: null };
    authApi.removeProfileImage.mockResolvedValue(updatedUser);
    const user = userEvent.setup();
    renderNavbar(currentUser);

    await user.click(screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    }));
    await user.click(screen.getByRole('button', { name: 'Remove Picture' }));

    await waitFor(() => {
      expect(authApi.removeProfileImage).toHaveBeenCalledOnce();
      const avatar = screen.getByRole('button', {
        name: `${currentUser.name}'s profile picture options`,
      });
      expect(avatar.querySelector('svg')).toBeTruthy();
      expect(avatar.querySelector('img')).toBeNull();
      expect(JSON.parse(localStorage.getItem(sessionStorageKey))).toEqual(updatedUser);
    });
    expect(screen.getByRole('status').textContent).toBe('Profile picture removed.');
  });

  it('rejects unsupported and oversized files before uploading', async () => {
    const currentUser = makeUser('Vendor');
    const user = userEvent.setup();
    renderNavbar(currentUser);

    await user.click(screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    }));
    await user.click(screen.getByRole('button', { name: 'Change Picture' }));
    fireEvent.change(screen.getByLabelText('Upload profile picture'), {
      target: { files: [new File(['not an image'], 'avatar.gif', { type: 'image/gif' })] },
    });
    expect(screen.getByRole('alert').textContent).toBe('Choose a JPEG, PNG, or WebP image.');

    fireEvent.change(screen.getByLabelText('Upload profile picture'), {
      target: {
        files: [
          new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'avatar.png', { type: 'image/png' }),
        ],
      },
    });
    expect(screen.getByRole('alert').textContent).toBe('Profile pictures must be 5 MB or smaller.');
    expect(authApi.uploadProfileImage).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Remove Picture' }).disabled).toBe(true);
  });

  it('does not restore a signed-out session when an upload finishes late', async () => {
    const currentUser = makeUser('Admin');
    let finishUpload;
    authApi.uploadProfileImage.mockReturnValue(new Promise((resolve) => {
      finishUpload = resolve;
    }));
    const user = userEvent.setup();
    renderNavbar(currentUser);

    await user.click(screen.getByRole('button', {
      name: `${currentUser.name}'s profile picture options`,
    }));
    await user.click(screen.getByRole('button', { name: 'Change Picture' }));
    await user.upload(
      screen.getByLabelText('Upload profile picture'),
      new File(['profile image'], 'profile.jpg', { type: 'image/jpeg' }),
    );
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    finishUpload({ ...currentUser, avatarUrl: 'https://images.example.test/late.jpg' });

    await waitFor(() => expect(localStorage.getItem(authApi.TOKEN_KEY)).toBeNull());
    expect(localStorage.getItem(sessionStorageKey)).toBeNull();
    expect(screen.queryByLabelText('Upload profile picture')).toBeNull();
  });
});
