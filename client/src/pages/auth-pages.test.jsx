import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LoginPage from './LoginPage';
import SignupPage from './SignupPage';

const authMock = vi.hoisted(() => ({
  useAuth: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: authMock.useAuth,
}));

function renderLogin(initialEntries = ['/login']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/checkout" element={<h1>Checkout destination</h1>} />
        <Route path="/shop" element={<h1>Shop destination</h1>} />
        <Route path="/vendor/dashboard" element={<h1>Vendor dashboard destination</h1>} />
        <Route path="/admin/dashboard" element={<h1>Admin dashboard destination</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderSignup() {
  return render(
    <MemoryRouter initialEntries={['/signup']}>
      <Routes>
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/login" element={<h1>Login destination</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('authentication forms', () => {
  beforeEach(() => {
    authMock.login.mockReset();
    authMock.signup.mockReset();
    authMock.useAuth.mockReturnValue({
      currentUser: null,
      login: authMock.login,
      signup: authMock.signup,
    });
  });

  it('validates controlled login fields before calling the API', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(authMock.login).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Email address/), 'invalid-email');
    await user.type(screen.getByLabelText(/^Password/), 'secret');
    await user.click(screen.getByRole('button', { name: /log in/i }));
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
  });

  it('shows API feedback and disables submission while login is pending', async () => {
    const user = userEvent.setup();
    let finishLogin;
    authMock.login.mockReturnValue(new Promise((resolve) => {
      finishLogin = resolve;
    }));
    renderLogin();

    await user.type(screen.getByLabelText(/Email address/), 'person@example.test');
    await user.type(screen.getByLabelText(/^Password/), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(screen.getByRole('button', { name: /signing in/i }).disabled).toBe(true);
    finishLogin({ success: false, error: 'Login was rejected.' });
    expect(await screen.findByText('Login was rejected.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: /log in/i }).disabled).toBe(false));
  });

  it('navigates to the requested internal route after successful login', async () => {
    const user = userEvent.setup();
    authMock.login.mockResolvedValue({
      success: true,
      user: { id: 'synthetic-user', role: 'Customer' },
    });
    renderLogin([{ pathname: '/login', state: { from: '/checkout' } }]);

    await user.type(screen.getByLabelText(/Email address/), 'person@example.test');
    await user.type(screen.getByLabelText(/^Password/), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByRole('heading', { name: 'Checkout destination' })).toBeTruthy();
  });

  it.each([
    ['Vendor', 'Vendor dashboard destination'],
    ['Admin', 'Admin dashboard destination'],
  ])('routes successful %s logins to the role dashboard', async (role, destination) => {
    const user = userEvent.setup();
    authMock.login.mockResolvedValue({
      success: true,
      user: { id: `synthetic-${role.toLowerCase()}`, role },
    });
    renderLogin();

    await user.type(screen.getByLabelText(/Email address/), `${role.toLowerCase()}@example.test`);
    await user.type(screen.getByLabelText(/^Password/), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByRole('heading', { name: destination })).toBeTruthy();
  });

  it('validates signup fields and navigates to login after successful registration', async () => {
    const user = userEvent.setup();
    authMock.signup.mockResolvedValue({ success: true });
    renderSignup();

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText('Enter your full name.')).toBeTruthy();
    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(authMock.signup).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Full name/), 'Synthetic Customer');
    await user.type(screen.getByLabelText(/Email address/), 'person@example.test');
    await user.type(screen.getByLabelText(/^Password/), 'synthetic-password');
    await user.type(screen.getByLabelText(/Confirm password/), 'synthetic-password');
    fireEvent.click(screen.getByRole('radio', { name: /vendor/i }));
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(authMock.signup).toHaveBeenCalledWith({
      name: 'Synthetic Customer',
      email: 'person@example.test',
      password: 'synthetic-password',
      confirmPassword: 'synthetic-password',
      role: 'Vendor',
    });
    expect(await screen.findByRole('heading', { name: 'Login destination' })).toBeTruthy();
  });
});
