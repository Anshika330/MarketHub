import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VendorProductsPage from './VendorProductsPage';

const NativeURL = URL;
const mocks = vi.hoisted(() => ({
  currentUser: {
    id: 'synthetic-vendor',
    name: 'Synthetic Vendor',
    storeName: 'Synthetic Store',
  },
  createProduct: vi.fn(),
  deleteProduct: vi.fn(),
  fetchProducts: vi.fn(),
  updateProduct: vi.fn(),
  uploadProductImage: vi.fn(),
}));

let createObjectUrl;
let revokeObjectUrl;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ currentUser: mocks.currentUser }),
}));

vi.mock('../components/vendor/VendorShell', () => ({
  default: ({ children, title }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock('../services/productApi', () => ({
  createProduct: mocks.createProduct,
  deleteProduct: mocks.deleteProduct,
  fetchProducts: mocks.fetchProducts,
  updateProduct: mocks.updateProduct,
  uploadProductImage: mocks.uploadProductImage,
}));

describe('Vendor product image upload', () => {
  beforeEach(() => {
    class TestURL extends NativeURL {}
    createObjectUrl = vi.fn(() => 'blob:synthetic-product-preview');
    revokeObjectUrl = vi.fn();
    TestURL.createObjectURL = createObjectUrl;
    TestURL.revokeObjectURL = revokeObjectUrl;
    vi.stubGlobal('URL', TestURL);

    mocks.createProduct.mockReset();
    mocks.deleteProduct.mockReset();
    mocks.fetchProducts.mockReset().mockResolvedValue([]);
    mocks.updateProduct.mockReset();
    mocks.uploadProductImage.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('previews the selected image, shows progress, and saves the uploaded URL', async () => {
    let finishUpload;
    mocks.uploadProductImage.mockImplementation((_file, onProgress) => {
      onProgress(45);
      return new Promise((resolve) => {
        finishUpload = resolve;
      });
    });
    mocks.createProduct.mockResolvedValue({ id: 'synthetic-product' });
    const user = userEvent.setup();
    render(<VendorProductsPage />);

    await user.click(await screen.findByRole('button', { name: /Add Product/ }));
    await user.type(screen.getByLabelText('Product name'), 'Synthetic Camera');
    await user.type(screen.getByLabelText('Price (₹)'), '250');
    await user.type(screen.getByLabelText('Stock quantity'), '3');
    await user.type(screen.getByLabelText('Description'), 'Synthetic product for a UI test');
    expect(screen.queryByLabelText(/product image url/i)).toBeNull();
    await user.upload(screen.getByLabelText(/upload product image/i), new File(
      ['image'],
      'camera.png',
      { type: 'image/png' },
    ));

    expect(await screen.findByText('Uploading image: 45%')).toBeTruthy();
    expect(screen.getByLabelText('Image upload progress').value).toBe(45);
    expect(
      screen.getByRole('img', { name: 'Product image preview for Synthetic Camera' }).getAttribute('src'),
    ).toBe('blob:synthetic-product-preview');
    const form = screen.getByRole('heading', { name: 'Add a product' }).closest('form');
    const submitButton = within(form).getByRole('button', { name: 'Uploading image...' });
    expect(submitButton.disabled).toBe(true);

    await act(async () => {
      finishUpload({ url: 'http://localhost:5000/uploads/synthetic.png' });
    });
    expect(await screen.findByText('Image uploaded. Save the product to publish it.')).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'Product image preview for Synthetic Camera' }).getAttribute('src'),
    ).toBe('http://localhost:5000/uploads/synthetic.png');
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:synthetic-product-preview');

    await user.click(within(form).getByRole('button', { name: 'Add Product' }));
    await waitFor(() => expect(mocks.createProduct).toHaveBeenCalledOnce());
    expect(mocks.createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Synthetic Camera',
        image: 'http://localhost:5000/uploads/synthetic.png',
        vendorId: 'synthetic-vendor',
      }),
    );
  });

  it('shows the existing image and preserves it when editing without replacing it', async () => {
    const existingProduct = {
      id: 'existing-product',
      name: 'Existing Camera',
      description: 'Existing product description',
      category: 'Electronics',
      price: 250,
      stock: 3,
      image: 'https://example.invalid/existing-camera.png',
      vendorId: 'synthetic-vendor',
      vendor: 'Synthetic Store',
    };
    mocks.fetchProducts.mockResolvedValue([existingProduct]);
    mocks.updateProduct.mockResolvedValue(existingProduct);
    const user = userEvent.setup();
    render(<VendorProductsPage />);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(
      screen.getByRole('img', { name: 'Product image preview for Existing Camera' }).getAttribute('src'),
    ).toBe(existingProduct.image);
    expect(screen.queryByLabelText(/product image url/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mocks.updateProduct).toHaveBeenCalledOnce());
    expect(mocks.updateProduct).toHaveBeenCalledWith(
      existingProduct.id,
      expect.objectContaining({
        name: existingProduct.name,
        image: existingProduct.image,
        vendorId: 'synthetic-vendor',
      }),
    );
  });
});
