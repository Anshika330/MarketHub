import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProductDetailsPage from './ProductDetailsPage';

const apiMock = vi.hoisted(() => ({ fetchProductById: vi.fn() }));
const cartMock = vi.hoisted(() => ({ addToCart: vi.fn() }));

vi.mock('../services/productApi', () => ({
  fetchProductById: apiMock.fetchProductById,
}));

vi.mock('../context/CartContext', () => ({
  useCart: () => cartMock,
}));

describe('ProductDetailsPage', () => {
  it('uses the route parameter, shows loading, and adds a loaded product to the shared cart', async () => {
    apiMock.fetchProductById.mockResolvedValue({
      id: 'synthetic-product',
      name: 'Synthetic Product',
      category: 'Test',
      price: 99,
      image: 'https://example.invalid/product.png',
      description: 'A synthetic test product.',
      vendor: 'Test Store',
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/products/synthetic-product']}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Synthetic Product' })).toBeTruthy();
    expect(apiMock.fetchProductById).toHaveBeenCalledWith(
      'synthetic-product',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    await user.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(cartMock.addToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 'synthetic-product' }));
    expect(screen.getByRole('button', { name: /added to cart/i })).toBeTruthy();
  });

  it('renders a recovery path when the product request fails', async () => {
    apiMock.fetchProductById.mockRejectedValue(new Error('Product unavailable'));
    render(
      <MemoryRouter initialEntries={['/products/missing']}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Unable to load product' })).toBeTruthy();
    expect(screen.getByText('Product unavailable')).toBeTruthy();
    expect(screen.getByRole('link', { name: /back to shop/i })).toBeTruthy();
  });
});
