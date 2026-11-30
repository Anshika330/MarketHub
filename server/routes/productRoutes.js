import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import AppError from '../errors/AppError.js';
import { authenticate, authorize, requireVerifiedVendor } from '../middleware/authMiddleware.js';
import {
  createProduct,
  deleteProduct,
  findProductById,
  searchProducts,
  saveProduct,
  toProductObject,
} from '../repositories/productRepository.js';

const productRoutes = Router();
const sortableFields = new Set(['price-asc', 'price-desc', 'name']);
const requiredFields = ['name', 'description', 'category', 'price', 'stock', 'image'];

function paginationOptions(query) {
  if (query.page === undefined && query.limit === undefined) {
    return null;
  }

  const pageValue = query.page === undefined ? '1' : query.page;
  const limitValue = query.limit === undefined ? '20' : query.limit;
  if (
    typeof pageValue !== 'string' ||
    typeof limitValue !== 'string' ||
    !/^[1-9]\d*$/.test(pageValue) ||
    !/^[1-9]\d*$/.test(limitValue)
  ) {
    throw new AppError(400, 'Pagination must use a positive page and a limit between 1 and 100.');
  }

  const page = Number(pageValue);
  const limit = Number(limitValue);
  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip) || skip > 1_000_000 || limit > 100) {
    throw new AppError(400, 'Pagination must use a positive page and a limit between 1 and 100.');
  }

  return { page, limit, skip };
}

function parsePriceFilter(value, field) {
  if (value === undefined) {
    return undefined;
  }
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    !Number.isFinite(Number(value)) ||
    Number(value) < 0
  ) {
    throw new AppError(400, `${field} must be a non-negative number.`);
  }
  return Number(value);
}

function validateProductInput(body) {
  const errors = {};

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { form: 'Request body must be a JSON object.' };
  }

  for (const field of requiredFields) {
    if (field !== 'image' && (body[field] === undefined || body[field] === null || body[field] === '')) {
      errors[field] = `${field} is required.`;
    }
  }

  if (typeof body.name !== 'string' || !body.name.trim()) {
    errors.name = 'Name must be a non-empty string.';
  }
  if (typeof body.description !== 'string' || !body.description.trim()) {
    errors.description = 'Description must be a non-empty string.';
  }
  if (typeof body.category !== 'string' || !body.category.trim()) {
    errors.category = 'Category must be a non-empty string.';
  }
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price <= 0) {
    errors.price = 'Price must be a number greater than zero.';
  }
  if (!Number.isInteger(body.stock) || body.stock < 0) {
    errors.stock = 'Stock must be a non-negative integer.';
  }
  if (typeof body.image !== 'string' || !body.image.trim()) {
    errors.image = 'Image must be a non-empty URL.';
  } else {
    try {
      const imageUrl = new URL(body.image);
      if (!['http:', 'https:'].includes(imageUrl.protocol)) {
        errors.image = 'Image must use an http or https URL.';
      }
    } catch {
      errors.image = 'Image must be a valid URL.';
    }
  }
  if (typeof body.vendorId !== 'string' || !body.vendorId.trim()) {
    errors.vendorId = 'Vendor ID is required.';
  }
  if (typeof body.vendor !== 'string' || !body.vendor.trim()) {
    errors.vendor = 'Vendor name is required.';
  }

  return errors;
}

function productPayload(body) {
  return {
    name: body.name.trim(),
    description: body.description.trim(),
    category: body.category.trim(),
    price: body.price,
    image: body.image.trim(),
    stock: body.stock,
    vendorId: body.vendorId.trim(),
    vendor: body.vendor.trim(),
  };
}

productRoutes.get('/', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
  const minPrice = parsePriceFilter(req.query.minPrice, 'minPrice');
  const maxPrice = parsePriceFilter(req.query.maxPrice, 'maxPrice');

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    return res.status(400).json({
      success: false,
      message: 'Minimum price cannot be greater than maximum price.',
    });
  }

  if (sort && !sortableFields.has(sort)) {
    return res.status(400).json({
      success: false,
      message: 'Unsupported sort. Use price-asc, price-desc, or name.',
    });
  }

  const pagination = paginationOptions(req.query);
  const { products, total } = await searchProducts({
    search,
    category,
    vendorId,
    minPrice,
    maxPrice,
    sort,
    ...(pagination || {}),
  });
  return res.json({
    success: true,
    data: products,
    count: products.length,
    ...(pagination
      ? {
          pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total,
            totalPages: Math.ceil(total / pagination.limit),
          },
        }
      : {}),
  });
});

productRoutes.get('/:id', async (req, res) => {
  const product = await findProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }
  return res.json({ success: true, data: toProductObject(product) });
});

productRoutes.post('/', authenticate, authorize('Vendor'), requireVerifiedVendor, async (req, res) => {
  const errors = validateProductInput(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, message: 'Validation failed.', errors });
  }

  const product = await createProduct({
    id: randomUUID(),
    ...productPayload({ ...req.body, vendorId: req.user.id, vendor: req.user.name }),
  });
  return res.status(201).json({ success: true, data: product });
});

productRoutes.put('/:id', authenticate, authorize('Vendor'), requireVerifiedVendor, async (req, res) => {
  const product = await findProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }
  if (product.vendorId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only modify your own products.' });
  }

  const errors = validateProductInput(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, message: 'Validation failed.', errors });
  }

  product.set(productPayload({ ...req.body, vendorId: req.user.id, vendor: req.user.name }));
  const updatedProduct = await saveProduct(product);
  return res.json({ success: true, data: updatedProduct });
});

productRoutes.delete('/:id', authenticate, authorize('Vendor'), requireVerifiedVendor, async (req, res) => {
  const product = await findProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }
  if (product.vendorId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only delete your own products.' });
  }

  const deletedProduct = await deleteProduct(product);
  return res.json({
    success: true,
    message: 'Product deleted successfully.',
    data: deletedProduct,
  });
});

export default productRoutes;
