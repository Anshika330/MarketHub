import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import RouteGuard from './RouteGuard';

const authMock = vi.hoisted(() => ({ useAuth: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({
  useAuth: authMock.useAuth,
}));

function CurrentPath() {
  const location = useLocation();
  return <p>Current route: {location.pathname}</p>;
}

function renderGuard(currentUser, role = 'Admin') {
  authMock.useAuth.mockReturnValue({
    currentUser,
    getUserById: (id) => (currentUser?.id === id ? currentUser : null),
  });
  return render(
    <MemoryRouter initialEntries={['/restricted']}>
      <Routes>
        <Route
          path="/restricted"
          element={(
            <RouteGuard role={role}>
              <h1>Protected destination</h1>
            </RouteGuard>
          )}
        />
        <Route path="/login" element={<CurrentPath />} />
        <Route path="/unauthorized" element={<CurrentPath />} />
        <Route path="/vendor/pending" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RouteGuard', () => {
  beforeEach(() => authMock.useAuth.mockReset());

  it('redirects signed-out visitors to login', () => {
    renderGuard(null);
    expect(screen.getByText('Current route: /login')).toBeTruthy();
  });

  it('redirects a signed-in user with the wrong role to unauthorized', () => {
    renderGuard({ id: 'customer-1', role: 'Customer' });
    expect(screen.getByText('Current route: /unauthorized')).toBeTruthy();
  });

  it('allows the required role and sends unapproved vendors to pending status', () => {
    const { unmount } = renderGuard({ id: 'admin-1', role: 'Admin' });
    expect(screen.getByRole('heading', { name: 'Protected destination' })).toBeTruthy();
    unmount();

    renderGuard({ id: 'vendor-1', role: 'Vendor', status: 'Pending' }, 'Vendor');
    expect(screen.getByText('Current route: /vendor/pending')).toBeTruthy();
  });
});
