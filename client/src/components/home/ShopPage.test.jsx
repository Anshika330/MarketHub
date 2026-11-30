import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ShopPage from '../../pages/ShopPage';

const apiMock = vi.hoisted(() => ({ fetchProductPage: vi.fn() }));
const cartMock = vi.hoisted(() => ({ addToCart: vi.fn() }));

vi.mock('../../services/productApi', () => ({
  fetchProductPage: apiMock.fetchProductPage,
}));

vi.mock('../../context/CartContext', () => ({
  useCart: () => cartMock,
}));

const products = [
  {
    id: 'synthetic-lamp',
    name: 'Synthetic Table Lamp',
    category: 'Home & Living',
    vendor: 'Test Store',
    price: 200,
    image: 'https://example.invalid/lamp.png',
  },
  {
    id: 'synthetic-book',
    name: 'Synthetic Travel Book',
    category: 'Electronics',
    vendor: 'Test Books',
    price: 100,
    image: 'https://example.invalid/book.png',
  },
];

function renderShop() {
  return render(
    <MemoryRouter>
      <ShopPage />
    </MemoryRouter>,
  );
}

function pageForQuery(query, catalog = products) {
  const search = (query.search || '').toLowerCase();
  const filtered = catalog.filter((product) => (
    (!search || [product.name, product.category, product.vendor]
      .some((value) => value.toLowerCase().includes(search))) &&
    (!query.category || product.category === query.category) &&
    (query.minPrice === '' || product.price >= Number(query.minPrice)) &&
    (query.maxPrice === '' || product.price <= Number(query.maxPrice))
  ));
  const start = (query.page - 1) * query.limit;
  return Promise.resolve({
    products: filtered.slice(start, start + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: filtered.length,
      totalPages: Math.ceil(filtered.length / query.limit),
    },
  });
}

describe('ShopPage API states and interactions', () => {
  beforeEach(() => {
    apiMock.fetchProductPage.mockReset();
    cartMock.addToCart.mockReset();
  });

  it('queries the API for search, category, price, and sort changes', async () => {
    apiMock.fetchProductPage.mockImplementation((query) => pageForQuery(query));
    const user = userEvent.setup();
    renderShop();

    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Synthetic Table Lamp' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);

    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'book');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Synthetic Travel Book' })).toBeTruthy();
      expect(screen.queryByRole('heading', { name: 'Synthetic Table Lamp' })).toBeNull();
    });
    await waitFor(() => {
      expect(apiMock.fetchProductPage.mock.calls.at(-1)[0].search).toBe('book');
    });

    await user.click(screen.getByRole('button', { name: 'Electronics' }));
    expect(screen.getByRole('heading', { name: 'Synthetic Travel Book' })).toBeTruthy();
    expect(apiMock.fetchProductPage.mock.calls.at(-1)[0].category).toBe('Electronics');

    await user.clear(screen.getByLabelText('Minimum price'));
    await user.type(screen.getByLabelText('Minimum price'), '150');
    await waitFor(() => {
      expect(apiMock.fetchProductPage.mock.calls.at(-1)[0].minPrice).toBe('150');
    });
    expect(screen.queryByRole('heading', { name: 'Synthetic Travel Book' })).toBeNull();

    await user.clear(screen.getByLabelText('Minimum price'));
    await user.click(screen.getByRole('button', { name: 'All' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort products' }), 'name');
    await waitFor(() => {
      expect(apiMock.fetchProductPage.mock.calls.at(-1)[0].sort).toBe('name');
    });
  });

  it('shows request errors and retries without remounting', async () => {
    apiMock.fetchProductPage
      .mockRejectedValueOnce(new Error('Product service offline'))
      .mockImplementationOnce((query) => pageForQuery(query));
    const user = userEvent.setup();
    renderShop();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Product service offline')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Synthetic Table Lamp' })).toBeTruthy());
    expect(apiMock.fetchProductPage).toHaveBeenCalledTimes(2);
    expect(apiMock.fetchProductPage.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('paginates using server-provided totals', async () => {
    const catalog = Array.from({ length: 13 }, (_, index) => ({
      ...products[0],
      id: `page-product-${index}`,
      name: `Paged Product ${index}`,
    }));
    apiMock.fetchProductPage.mockImplementation((query) => pageForQuery(query, catalog));
    const user = userEvent.setup();
    renderShop();

    expect(await screen.findByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(12);
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('heading', { name: 'Paged Product 12' })).toBeTruthy();
    expect(apiMock.fetchProductPage.mock.calls.at(-1)[0].page).toBe(2);
  });
});
