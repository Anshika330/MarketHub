import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CartProvider, useCart } from './CartContext';

const authMock = vi.hoisted(() => ({ currentUser: null }));

vi.mock('./AuthContext', () => ({
  useAuth: () => authMock,
}));

const product = {
  id: 'test-cart-product',
  name: 'Synthetic Test Product',
  category: 'Test',
  price: 250,
  image: 'https://example.invalid/product.png',
  vendorId: 'test-vendor',
  vendor: 'Test Store',
};

function CartProbe() {
  const { addToCart, updateQuantity, removeFromCart, clearCart, cartProducts, itemCount, cartSubtotal } = useCart();

  return (
    <section>
      <output aria-label="Cart item count">{itemCount}</output>
      <output aria-label="Cart subtotal">{cartSubtotal}</output>
      <ul>
        {cartProducts.map((item) => (
          <li key={item.id}>
            {item.name}: {item.quantity}
            <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)}>Increase</button>
            <button type="button" onClick={() => removeFromCart(item.id)}>Remove</button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => addToCart(product)}>Add product</button>
      <button type="button" onClick={clearCart}>Clear cart</button>
    </section>
  );
}

describe('CartContext', () => {
  it('shares reducer-managed cart state and persists user-scoped changes', () => {
    render(
      <CartProvider>
        <CartProbe />
      </CartProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    expect(screen.getByLabelText('Cart item count').textContent).toBe('2');
    expect(screen.getByLabelText('Cart subtotal').textContent).toBe('500');
    expect(screen.getByText('Synthetic Test Product: 2')).toBeTruthy();

    const savedCart = JSON.parse(localStorage.getItem('markethub-cart:guest'));
    expect(savedCart).toHaveLength(1);
    expect(savedCart[0].quantity).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    expect(screen.getByLabelText('Cart item count').textContent).toBe('3');

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByLabelText('Cart item count').textContent).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear cart' }));
    expect(screen.getByLabelText('Cart subtotal').textContent).toBe('0');
  });
});
