import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../components/home/ProductCard';
import { categories } from '../constants/homeData';
import { fetchProductPage } from '../services/productApi';
import { useAsyncData } from '../hooks/useAsyncData';

const pageSize = 12;

const sortOptions = [
  { value: 'featured', label: 'Featured' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'name', label: 'Name: A to Z' },
];

function ShopPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState('featured');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setAppliedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeoutId);
  }, [searchTerm]);

  const loadProducts = useCallback(
    (signal) => fetchProductPage(
      {
        search: appliedSearch,
        category: selectedCategory === 'All' ? '' : selectedCategory,
        minPrice,
        maxPrice,
        sort: sortBy === 'featured' ? '' : sortBy,
        page,
        limit: pageSize,
      },
      { signal },
    ),
    [appliedSearch, maxPrice, minPrice, page, selectedCategory, sortBy],
  );
  const {
    data: productPage,
    isLoading,
    error,
    retry: loadProductsAgain,
  } = useAsyncData(loadProducts, {
    products: [],
    pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
  });
  const products = productPage?.products || [];
  const pagination = productPage?.pagination;

  return (
    <div className="shop-page">
      <section className="shop-heading">
        <div className="container">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Shop</span>
          </div>
          <p className="eyebrow">The MarketHub edit</p>
          <h1>Explore Products</h1>
          <p>
            Find considered pieces from independent sellers, all gathered in
            one place.
          </p>
        </div>
      </section>

      <section className="shop-content section-space">
        <div className="container">
          <div className="shop-toolbar">
            <label className="search-field">
              <span className="search-icon" aria-hidden="true">⌕</span>
              <span className="visually-hidden">Search products</span>
              <input
                type="search"
                placeholder="Search products, categories or stores"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </label>
            <label className="sort-field">
              <span>Sort by</span>
              <select
                value={sortBy}
                onChange={(event) => {
                  setSortBy(event.target.value);
                  setPage(1);
                }}
                aria-label="Sort products"
              >
                {sortOptions.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="shop-price-filters">
            <label>
              <span>Minimum price</span>
              <input
                type="number"
                min="0"
                step="any"
                value={minPrice}
                onChange={(event) => {
                  setMinPrice(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              <span>Maximum price</span>
              <input
                type="number"
                min="0"
                step="any"
                value={maxPrice}
                onChange={(event) => {
                  setMaxPrice(event.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>

          <div className="shop-filters" aria-label="Product categories">
            {['All', ...categories.map((category) => category.name)].map(
              (category) => (
                <button
                  className={`filter-button${
                    selectedCategory === category ? ' filter-button--active' : ''
                  }`}
                  type="button"
                  key={category}
                  onClick={() => {
                    setSelectedCategory(category);
                    setPage(1);
                  }}
                >
                  {category}
                </button>
              ),
            )}
          </div>

          {!isLoading && !error && pagination && (
            <div className="shop-results-heading">
              <p>
                Showing{' '}
                <strong>
                  {pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1}
                  {pagination.total === 0
                    ? ''
                    : `–${Math.min(pagination.page * pagination.limit, pagination.total)}`}
                </strong>{' '}
                of <strong>{pagination.total}</strong> products
              </p>
            </div>
          )}

          {isLoading ? (
            <div className="shop-status" role="status">
              <span className="loading-spinner" aria-hidden="true" />
              <p>Loading products...</p>
            </div>
          ) : error ? (
            <div className="shop-status shop-status--error" role="alert">
              <h2>We could not load the products</h2>
              <p>{error.message}</p>
              <button className="outline-button" type="button" onClick={loadProductsAgain}>
                Retry
              </button>
            </div>
          ) : products.length > 0 ? (
            <div className="shop-product-grid">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} showDetails />
              ))}
            </div>
          ) : (
            <div className="empty-products">
              <span className="empty-products-icon" aria-hidden="true">⌕</span>
              <h2>No products found</h2>
              <p>Try a different search term or clear your category filter.</p>
              <button
                className="outline-button"
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setAppliedSearch('');
                  setSelectedCategory('All');
                  setMinPrice('');
                  setMaxPrice('');
                  setSortBy('featured');
                  setPage(1);
                }}
              >
                Clear Filters
              </button>
            </div>
          )}

          {!isLoading && !error && pagination?.totalPages > 1 && (
            <nav className="shop-pagination" aria-label="Product pages">
              <button
                className="outline-button"
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((currentPage) => currentPage - 1)}
              >
                Previous
              </button>
              <span>Page {pagination.page} of {pagination.totalPages}</span>
              <button
                className="outline-button"
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((currentPage) => currentPage + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </div>
      </section>
    </div>
  );
}

export default ShopPage;
