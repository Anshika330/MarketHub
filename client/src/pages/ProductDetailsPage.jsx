import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { fetchProductById } from '../services/productApi';
import { useAsyncData } from '../hooks/useAsyncData';

function ProductDetailsPage() {
  const { id } = useParams();
  const loadProduct = useCallback(
    (signal) => fetchProductById(id, { signal }),
    [id],
  );
  const {
    data: product,
    isLoading,
    error,
  } = useAsyncData(loadProduct);
  const { addToCart } = useCart();
  const [isAdded, setIsAdded] = useState(false);

  if (isLoading) {
    return (
      <section className="product-status container" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        <p>Loading product...</p>
      </section>
    );
  }

  if (error || !product) {
    return (
      <section className="product-status container" role="alert">
        <p className="eyebrow">MarketHub</p>
        <h1>{error ? 'Unable to load product' : 'Product not found'}</h1>
        <p>{error?.message || 'We could not find the product you were looking for.'}</p>
        <Link className="outline-button" to="/shop">
          Back to Shop
        </Link>
      </section>
    );
  }

  return (
    <section className="product-details-page section-space">
      <div className="container">
        <Link className="back-link" to="/shop">
          <span aria-hidden="true">←</span> Back to Shop
        </Link>
        <div className="product-details-grid">
          <div className="product-details-image">
            <img src={product.image} alt={product.name} />
          </div>
          <div className="product-details-copy">
            <p className="eyebrow">{product.category}</p>
            <h1>{product.name}</h1>
            <p className="product-details-price">
              {`₹${product.price.toLocaleString('en-IN')}`}
            </p>
            <div className="product-details-divider" />
            <p className="product-details-description">{product.description}</p>
            <p className="product-details-vendor">
              Sold by <strong>{product.vendor}</strong>
            </p>
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                addToCart(product);
                setIsAdded(true);
              }}
            >
              {isAdded ? 'Added to Cart' : 'Add to Cart'}
              <span aria-hidden="true">{isAdded ? '✓' : '+'}</span>
            </button>
            <Link className="outline-button" to="/shop">
              Continue Shopping <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default ProductDetailsPage;
