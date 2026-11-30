import Product from '../models/Product.js';

const sortOptions = {
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: 1 },
  name: { name: 1, _id: 1 },
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function productFilter({
  search = '',
  category = '',
  vendorId = '',
  minPrice,
  maxPrice,
} = {}) {
  const filter = {};

  if (search) {
    const expression = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: expression },
      { category: expression },
      { vendor: expression },
    ];
  }
  if (category) {
    filter.category = category;
  }
  if (vendorId) {
    filter.vendorId = vendorId;
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) {
      filter.price.$gte = minPrice;
    }
    if (maxPrice !== undefined) {
      filter.price.$lte = maxPrice;
    }
  }

  return filter;
}

function toProductObject(product) {
  if (!product) {
    return null;
  }

  const plainProduct = typeof product.toObject === 'function' ? product.toObject() : product;
  const { _id, __v, ...safeProduct } = plainProduct;
  return safeProduct;
}

async function searchProducts({
  search = '',
  category = '',
  vendorId = '',
  minPrice,
  maxPrice,
  sort = '',
  skip = 0,
  limit = 0,
  projection,
} = {}) {
  const filter = productFilter({ search, category, vendorId, minPrice, maxPrice });
  const query = Product.find(filter).sort(sortOptions[sort] || { _id: 1 });
  const countQuery = Product.countDocuments(filter);

  if (projection) {
    query.select(projection);
  }
  if (skip > 0) {
    query.skip(skip);
  }
  if (limit > 0) {
    query.limit(limit);
  }
  if (category || sort === 'name') {
    const collation = { locale: 'en', strength: 2 };
    query.collation(collation);
    countQuery.collation(collation);
  }

  const [products, total] = await Promise.all([
    query.lean().exec(),
    countQuery.exec(),
  ]);
  return {
    products: products.map(toProductObject),
    total,
  };
}

async function listProducts() {
  const result = await searchProducts();
  return result.products;
}

async function findProductById(id) {
  return Product.findByBusinessId(id).exec();
}

async function findProductWithVendor(id) {
  return Product.findByBusinessId(id)
    .populate({ path: 'vendorUser', select: 'id name role status storeName' })
    .exec();
}

async function createProduct(productData) {
  const product = new Product(productData);
  await product.save();
  return toProductObject(product);
}

async function saveProduct(product) {
  await product.save();
  return toProductObject(product);
}

async function deleteProduct(product) {
  const deletedProduct = toProductObject(product);
  await product.deleteOne();
  return deletedProduct;
}

export {
  createProduct,
  deleteProduct,
  findProductById,
  findProductWithVendor,
  listProducts,
  searchProducts,
  saveProduct,
  toProductObject,
};
