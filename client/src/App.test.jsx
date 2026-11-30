import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';

describe('application routes', () => {
  const originalPath = window.location.pathname;

  afterEach(() => {
    window.history.replaceState({}, '', originalPath);
  });

  it('renders a helpful not-found route for unknown URLs', async () => {
    window.history.replaceState({}, '', '/this-route-does-not-exist');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Return to MarketHub' }).getAttribute('href')).toBe('/');
  });
});
