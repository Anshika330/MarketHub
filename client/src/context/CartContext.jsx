import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from 'react';
import { useAuth } from './AuthContext';
import { getCatalog } from '../services/productStorage';

const CART_STORAGE_KEY = 'markethub-cart';
const CartContext = createContext(null);

function cartReducer(state, action) {
  if (action.type === 'restore') {
    return { key: action.key, items: action.items };
  }

  const items = state.key === action.key ? state.items : action.currentItems;

  switch (action.type) {
    case 'add': {
      const existingItem = items.find((item) => item.productId === action.product.id);
      return {
        key: action.key,
        items: existingItem
          ? items.map((item) =>
              item.productId === action.product.id
                ? { ...item, quantity: item.quantity + 1, product: action.product }
                : item,
            )
          : [...items, { productId: action.product.id, quantity: 1, product: action.product }],
      };
    }
    case 'update-quantity':
      return {
        key: action.key,
        items: items.map((item) =>
          item.productId === action.productId
            ? { ...item, quantity: Math.max(1, action.quantity) }
            : item,
        ),
      };
    case 'remove':
      return {
        key: action.key,
        items: items.filter((item) => item.productId !== action.productId),
      };
    case 'clear':
      return { key: action.key, items: [] };
    default:
      return state;
  }
}

function storageKeyForUser(user) {
  return user?.id ? `${CART_STORAGE_KEY}:${user.role}:${user.id}` : `${CART_STORAGE_KEY}:guest`;
}

function readStoredCart(storageKey) {
  try {
    const storedCart = JSON.parse(localStorage.getItem(storageKey));

    if (!Array.isArray(storedCart)) {
      return [];
    }

    return storedCart
      .filter(
        (item) =>
          item &&
          typeof item.productId === 'string' &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          (item.product ||
            getCatalog().some((product) => product.id === item.productId)),
      )
      .map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        product: item.product || undefined,
      }));
  } catch {
    return [];
  }
}

function CartProvider({ children }) {
  const { currentUser } = useAuth();
  const cartStorageKey = storageKeyForUser(currentUser);
  const [storedCart, dispatch] = useReducer(cartReducer, cartStorageKey, (key) => ({
    key,
    items: readStoredCart(key),
  }));

  useEffect(() => {
    if (storedCart.key !== cartStorageKey) {
      dispatch({ type: 'restore', key: cartStorageKey, items: readStoredCart(cartStorageKey) });
    }
  }, [cartStorageKey, storedCart.key]);

  const cartItems = storedCart.key === cartStorageKey ? storedCart.items : [];

  useEffect(() => {
    if (storedCart.key !== cartStorageKey) {
      return;
    }

    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(storedCart.items));
    } catch {
      // Cart state still works for the current session if storage is unavailable.
    }
  }, [cartStorageKey, storedCart]);

  const currentItems = storedCart.key === cartStorageKey
    ? storedCart.items
    : readStoredCart(cartStorageKey);

  const addToCart = useCallback((product) => {
    dispatch({ type: 'add', key: cartStorageKey, currentItems, product });
  }, [cartStorageKey, currentItems]);

  const updateQuantity = useCallback((productId, quantity) => {
    dispatch({ type: 'update-quantity', key: cartStorageKey, currentItems, productId, quantity });
  }, [cartStorageKey, currentItems]);

  const removeFromCart = useCallback((productId) => {
    dispatch({ type: 'remove', key: cartStorageKey, currentItems, productId });
  }, [cartStorageKey, currentItems]);

  const clearCart = useCallback(() => {
    dispatch({ type: 'clear', key: cartStorageKey, currentItems });
  }, [cartStorageKey, currentItems]);

  const cartProducts = useMemo(
    () =>
      cartItems
        .map((item) => {
          const product =
            item.product || getCatalog().find((entry) => entry.id === item.productId);
          return product ? { ...product, quantity: item.quantity } : null;
        })
        .filter(Boolean),
    [cartItems],
  );

  const itemCount = useMemo(
    () => cartItems.reduce((total, item) => total + item.quantity, 0),
    [cartItems],
  );
  const cartSubtotal = useMemo(
    () => cartProducts.reduce((total, product) => total + product.price * product.quantity, 0),
    [cartProducts],
  );

  const value = useMemo(() => ({
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    cartProducts,
    itemCount,
    cartSubtotal,
  }), [
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    cartProducts,
    itemCount,
    cartSubtotal,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }

  return context;
}

export { CartProvider, cartReducer, useCart };
