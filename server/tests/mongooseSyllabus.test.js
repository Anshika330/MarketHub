import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import '../config/serverConfig.js';
import { connectDB } from '../config/db.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import AppError from '../errors/AppError.js';
import { errorHandler, normalizeApiError } from '../middleware/errorMiddleware.js';
import {
  findOrderWithCustomer,
  getAdminOrderSummary,
  getOrderCustomerInsights,
  getVendorPayoutTotals,
  listOrders,
} from '../repositories/orderRepository.js';
import {
  findProductWithVendor,
  searchProducts,
} from '../repositories/productRepository.js';
import { hashPassword } from '../services/authService.js';
import { getVendorSummary } from '../services/payoutService.js';
import authRoutes from '../routes/authRoutes.js';
import orderRoutes from '../routes/orderRoutes.js';
import productRoutes from '../routes/productRoutes.js';
import uploadRoutes, { imageRoutes, maxImageSize, uploadDirectory } from '../routes/uploadRoutes.js';

const productionUri = process.env.MONGODB_URI;
let isolatedDatabaseName;
const uploadedTestFiles = new Set();

function createIsolatedUri(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI must be configured before running MongoDB tests.');
  }

  const parsedUri = new URL(uri);
  const sourceDatabaseName = decodeURIComponent(parsedUri.pathname.replace(/^\/+/, ''));
  if (sourceDatabaseName !== 'markethub_ce2') {
    throw new Error('MongoDB tests require the configured MarketHub CE2 database as their source URI.');
  }

  isolatedDatabaseName = `markethub_ce2_syllabus_test_${process.pid}_${Date.now()}_${randomBytes(4).toString('hex')}`;
  parsedUri.pathname = `/${isolatedDatabaseName}`;
  return parsedUri.toString();
}

function makeUser({ id, email, role, status, name, storeName = '' }) {
  return {
    id,
    name,
    email,
    passwordHash: 'synthetic-test-hash',
    role,
    status,
    registeredAt: new Date('2026-01-02T03:04:05.000Z'),
    storeName,
  };
}

function makeProduct({ id, name, category, price, vendorId, vendor, stock = 20 }) {
  return {
    id,
    name,
    description: `${name} test description`,
    category,
    price,
    image: 'https://example.invalid/test-product.png',
    stock,
    vendorId,
    vendor,
  };
}

function makeOrder({
  orderId,
  customerId,
  productId,
  vendorId,
  vendor,
  subtotal,
  status = 'Delivered',
  paymentStatus = 'Paid',
  payoutStatus = 'Pending',
}) {
  return {
    orderId,
    customerId,
    date: '2026-01-03T00:00:00.000Z',
    deliveryDetails: {
      fullName: 'Synthetic Test Customer',
      phone: '0000000000',
      email: 'customer@example.invalid',
      address: 'Test Address',
      city: 'Test City',
      state: 'Test State',
      pinCode: '000000',
    },
    items: [
      {
        productId,
        vendorId,
        name: 'Historical item snapshot',
        vendor,
        image: 'https://example.invalid/historical-snapshot.png',
        price: subtotal,
        quantity: 1,
        subtotal,
      },
    ],
    subtotal,
    deliveryCharges: 0,
    total: subtotal,
    status,
    payment: {
      status: paymentStatus,
      method: 'Synthetic test payment',
      transactionId: null,
      paidAt: null,
    },
    vendorPayouts: [
      {
        vendorId,
        vendor,
        grossSales: subtotal,
        commissionRate: 0.1,
        commission: subtotal * 0.1,
        netEarnings: subtotal * 0.9,
        status: payoutStatus,
        paidAt: null,
      },
    ],
  };
}

async function withTestHttpServer(app, callback) {
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  const address = server.address();

  try {
    return await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

before(async () => {
  const isolatedUri = createIsolatedUri(productionUri);
  process.env.MONGODB_URI = isolatedUri;
  try {
    await connectDB();
  } finally {
    process.env.MONGODB_URI = productionUri;
  }

  await Promise.all([User.init(), Product.init(), Order.init()]);
});

after(async () => {
  try {
    if (
      isolatedDatabaseName &&
      isolatedDatabaseName.startsWith('markethub_ce2_syllabus_test_') &&
      isolatedDatabaseName !== 'markethub_ce2' &&
      mongoose.connection.readyState === 1 &&
      mongoose.connection.name === isolatedDatabaseName
    ) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    try {
      await Promise.all([...uploadedTestFiles].map(async (filePath) => {
        try {
          await unlink(filePath);
        } catch (error) {
          if (error?.code !== 'ENOENT') {
            throw error;
          }
        }
      }));
    } finally {
      await mongoose.disconnect();
    }
  }
});

test('MongoDB and Mongoose syllabus examples use only an isolated database', async (t) => {
  const suffix = randomUUID();
  const vendor = await User.create(
    makeUser({
      id: `test-vendor-${suffix}`,
      email: `vendor-${suffix}@example.invalid`,
      role: 'Vendor',
      status: 'Verified',
      name: 'Synthetic Vendor',
      storeName: 'Synthetic Store',
    }),
  );
  const customer = new User(
    makeUser({
      id: `test-customer-${suffix}`,
      email: `customer-${suffix}@example.invalid`,
      role: 'Customer',
      status: 'Active',
      name: 'Synthetic Customer',
    }),
  );
  await customer.save();

  const [book, workbook, lamp] = await Product.insertMany([
    makeProduct({
      id: `test-book-${suffix}`,
      name: 'Test Book One',
      category: 'Education',
      price: 100,
      vendorId: vendor.id,
      vendor: vendor.name,
    }),
    makeProduct({
      id: `test-workbook-${suffix}`,
      name: 'Test Workbook Two',
      category: 'education',
      price: 200,
      vendorId: vendor.id,
      vendor: vendor.name,
    }),
    makeProduct({
      id: `test-lamp-${suffix}`,
      name: 'Test Lamp',
      category: 'Home',
      price: 50,
      vendorId: `unresolved-vendor-${suffix}`,
      vendor: 'Historical vendor snapshot',
      stock: 5,
    }),
  ]);
  const firstOrderData = makeOrder({
    orderId: `TEST-PAID-${suffix}`,
    customerId: customer.id,
    productId: book.id,
    vendorId: vendor.id,
    vendor: vendor.name,
    subtotal: 200,
  });
  const firstOrder = new Order(firstOrderData);
  await firstOrder.save();

  const cancelledOrderData = makeOrder({
    orderId: `TEST-CANCELLED-${suffix}`,
    customerId: customer.id,
    productId: workbook.id,
    vendorId: vendor.id,
    vendor: vendor.name,
    subtotal: 50,
    status: 'Cancelled',
    payoutStatus: 'Cancelled',
  });
  const [cancelledOrder] = await Order.insertMany([cancelledOrderData]);

  const absentProductId = `historical-product-missing-${suffix}`;
  const unresolvedOrderData = makeOrder({
    orderId: `TEST-UNRESOLVED-${suffix}`,
    customerId: `unresolved-customer-${suffix}`,
    productId: absentProductId,
    vendorId: `unresolved-order-vendor-${suffix}`,
    vendor: 'Unresolved historical vendor',
    subtotal: 77,
    status: 'Placed',
    paymentStatus: 'Pending',
  });
  const unresolvedOrder = await Order.create(unresolvedOrderData);

  await t.test('schema validation, defaults, methods, statics, and private fields', async () => {
    const invalidUser = new User({
      id: `invalid-user-${suffix}`,
      name: 'X',
      email: 'bad-email',
      passwordHash: 'synthetic-test-hash',
      role: 'Root',
    });
    await assert.rejects(invalidUser.validate(), (error) => (
      error instanceof mongoose.Error.ValidationError &&
      Boolean(error.errors.role) &&
      Boolean(error.errors.name)
    ));

    const invalidProduct = new Product(makeProduct({
      id: `invalid-product-${suffix}`,
      name: 'Invalid product',
      category: 'Test',
      price: 0,
      vendorId: vendor.id,
      vendor: vendor.name,
      stock: 1.5,
    }));
    invalidProduct.image = 'file:///not-an-http-image.png';
    await assert.rejects(invalidProduct.validate(), (error) => (
      error instanceof mongoose.Error.ValidationError &&
      Boolean(error.errors.price) &&
      Boolean(error.errors.stock) &&
      Boolean(error.errors.image)
    ));

    const invalidOrder = new Order(makeOrder({
      orderId: `invalid-order-${suffix}`,
      customerId: customer.id,
      productId: book.id,
      vendorId: vendor.id,
      vendor: vendor.name,
      subtotal: 10,
    }));
    invalidOrder.items[0].quantity = 0;
    invalidOrder.deliveryDetails.city = ' ';
    await assert.rejects(invalidOrder.validate(), (error) => (
      error instanceof mongoose.Error.ValidationError &&
      Boolean(error.errors['items.0.quantity']) &&
      Boolean(error.errors['deliveryDetails.city'])
    ));

    const defaultVendor = new User({
      id: `default-vendor-${suffix}`,
      name: 'Default Vendor',
      email: `default-vendor-${suffix}@example.invalid`,
      passwordHash: 'synthetic-test-hash',
      role: 'Vendor',
    });
    assert.equal(defaultVendor.status, 'Pending');
    assert.equal(customer.displayName, 'Synthetic Customer');
    assert.equal(vendor.displayName, 'Synthetic Store');
    assert.equal(customer.toPublicJSON().passwordHash, undefined);
    assert.equal(customer.toPublicJSON().id, customer.id);

    const publicLookup = await User.findByBusinessId(customer.id).exec();
    assert.equal(publicLookup.passwordHash, undefined);
    const loginLookup = await User.findByEmail(customer.email, { includePasswordHash: true }).exec();
    assert.equal(loginLookup.passwordHash, 'synthetic-test-hash');

    const duplicateEmail = new User(makeUser({
      id: `duplicate-email-${suffix}`,
      email: customer.email,
      role: 'Customer',
      status: 'Active',
      name: 'Duplicate Email',
    }));
    await assert.rejects(duplicateEmail.save(), (error) => error?.code === 11000);

    const duplicateId = new User(makeUser({
      id: customer.id,
      email: `unique-email-${suffix}@example.invalid`,
      role: 'Customer',
      status: 'Active',
      name: 'Duplicate ID',
    }));
    await assert.rejects(duplicateId.save(), (error) => error?.code === 11000);
  });

  await t.test('CRUD operations, operators, projection, sorting, and pagination', async () => {
    assert.equal((await User.find({ role: { $in: ['Customer', 'Vendor'] } })).length, 2);
    assert.equal(await User.findOne({ id: customer.id }).then((user) => user.id), customer.id);
    assert.equal(await Product.findById(book._id).then((product) => product.id), book.id);

    const filtered = await Product.find({
      price: { $gte: 100, $lt: 300 },
      $or: [{ category: 'Education' }, { name: /Workbook/i }],
    })
      .select('id name price')
      .sort({ price: 1 })
      .lean()
      .exec();
    assert.deepEqual(filtered.map((product) => product.id), [book.id, workbook.id]);

    const search = await searchProducts({ search: 'book', category: 'EDUCATION', sort: 'price-asc' });
    assert.equal(search.total, 2);
    assert.deepEqual(search.products.map((product) => product.id), [book.id, workbook.id]);

    const page = await searchProducts({
      category: 'Education',
      sort: 'price-asc',
      skip: 1,
      limit: 1,
      projection: 'id name price',
    });
    assert.equal(page.total, 2);
    assert.equal(page.products.length, 1);
    assert.equal(page.products[0].id, workbook.id);
    assert.equal(page.products[0].description, undefined);

    const updateOneResult = await Product.updateOne(
      { id: lamp.id },
      { $set: { description: 'Updated with updateOne.' } },
    );
    assert.equal(updateOneResult.modifiedCount, 1);

    const updateManyResult = await Product.updateMany(
      { category: { $regex: /^education$/i } },
      { $set: { stock: 25 } },
    );
    assert.equal(updateManyResult.modifiedCount, 2);

    const updatedBook = await Product.findOneAndUpdate(
      { id: book.id },
      { $set: { price: 110 } },
      { returnDocument: 'after' },
    );
    assert.equal(updatedBook.price, 110);

    const updatedWorkbook = await Product.findByIdAndUpdate(
      workbook._id,
      { $set: { stock: 30 } },
      { returnDocument: 'after' },
    );
    assert.equal(updatedWorkbook.stock, 30);

    await assert.rejects(
      Product.findOneAndUpdate(
        { id: book.id },
        { $set: { stock: -1 } },
        { returnDocument: 'after' },
      ).exec(),
      (error) => error instanceof mongoose.Error.ValidationError,
    );

    const stockAfterGuardedUpdate = await Product.findOneAndUpdate(
      { id: lamp.id, stock: { $gte: 3 } },
      { $inc: { stock: -3 } },
      { returnDocument: 'after' },
    );
    assert.equal(stockAfterGuardedUpdate.stock, 2);
    assert.equal(
      await Product.findOneAndUpdate(
        { id: lamp.id, stock: { $gte: 3 } },
        { $inc: { stock: -3 } },
        { returnDocument: 'after' },
      ),
      null,
    );

    const deleteOneProduct = await Product.create(makeProduct({
      id: `delete-one-${suffix}`,
      name: 'Delete one fixture',
      category: 'Disposable',
      price: 1,
      vendorId: vendor.id,
      vendor: vendor.name,
    }));
    const deleteOneResult = await Product.deleteOne({ id: deleteOneProduct.id });
    assert.equal(deleteOneResult.deletedCount, 1);

    await Product.insertMany([
      makeProduct({
        id: `delete-many-a-${suffix}`,
        name: 'Delete many fixture A',
        category: 'Disposable',
        price: 2,
        vendorId: vendor.id,
        vendor: vendor.name,
      }),
      makeProduct({
        id: `delete-many-b-${suffix}`,
        name: 'Delete many fixture B',
        category: 'Disposable',
        price: 3,
        vendorId: vendor.id,
        vendor: vendor.name,
      }),
    ]);
    assert.equal((await Product.deleteMany({ category: 'Disposable' })).deletedCount, 2);

    const deleteByIdProduct = await Product.create(makeProduct({
      id: `delete-by-id-${suffix}`,
      name: 'Delete by id fixture',
      category: 'Disposable',
      price: 4,
      vendorId: vendor.id,
      vendor: vendor.name,
    }));
    assert.equal(
      (await Product.findByIdAndDelete(deleteByIdProduct._id)).id,
      deleteByIdProduct.id,
    );
    assert.equal(await Product.findByBusinessId(book.id).then((product) => product.id), book.id);
  });

  await t.test('virtual population preserves unresolved references and excludes secrets', async () => {
    const populatedProduct = await findProductWithVendor(book.id);
    assert.equal(populatedProduct.vendorUser.id, vendor.id);
    assert.equal(populatedProduct.vendorUser.name, vendor.name);
    assert.equal(populatedProduct.vendorUser.passwordHash, undefined);

    const unresolvedProduct = await findProductWithVendor(lamp.id);
    assert.equal(unresolvedProduct.vendorUser, null);

    const populatedOrder = await findOrderWithCustomer(firstOrder.orderId);
    assert.equal(populatedOrder.customerUser.id, customer.id);
    assert.equal(populatedOrder.customerUser.passwordHash, undefined);

    const unresolvedPopulation = await findOrderWithCustomer(unresolvedOrder.orderId);
    assert.equal(unresolvedPopulation.customerUser, null);
    assert.equal(unresolvedPopulation.customerId, `unresolved-customer-${suffix}`);
    assert.equal(unresolvedPopulation.items[0].productId, absentProductId);
    assert.equal(await Product.countDocuments({ id: absentProductId }), 0);
  });

  await t.test('authentication can read hidden password hashes without returning them', async () => {
    const password = randomBytes(18).toString('base64url');
    const loginUser = await User.create({
      ...makeUser({
        id: `login-user-${suffix}`,
        email: `login-${suffix}@example.invalid`,
        role: 'Customer',
        status: 'Active',
        name: 'Synthetic Login User',
      }),
      passwordHash: hashPassword(password),
    });
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use(errorHandler);

    await withTestHttpServer(app, async (baseUrl) => {
      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginUser.email, password }),
      });
      const loginPayload = await loginResponse.json();
      assert.equal(loginResponse.status, 200);
      assert.equal(loginPayload.data.user.id, loginUser.id);
      assert.equal(loginPayload.data.user.passwordHash, undefined);
      assert.equal(typeof loginPayload.data.token, 'string');

      const meResponse = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${loginPayload.data.token}` },
      });
      const mePayload = await meResponse.json();
      assert.equal(meResponse.status, 200);
      assert.equal(mePayload.data.id, loginUser.id);
      assert.equal(mePayload.data.passwordHash, undefined);
    });
  });

  await t.test('admin order summary endpoint keeps its existing response contract', async () => {
    const password = randomBytes(18).toString('base64url');
    const admin = await User.create({
      ...makeUser({
        id: `test-admin-${suffix}`,
        email: `admin-${suffix}@example.invalid`,
        role: 'Admin',
        status: 'Active',
        name: 'Synthetic Admin',
      }),
      passwordHash: hashPassword(password),
    });
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/orders', orderRoutes);
    app.use(errorHandler);

    await withTestHttpServer(app, async (baseUrl) => {
      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: admin.email, password }),
      });
      const loginPayload = await loginResponse.json();
      assert.equal(loginResponse.status, 200);

      const summaryResponse = await fetch(`${baseUrl}/api/orders/admin/summary`, {
        headers: { Authorization: `Bearer ${loginPayload.data.token}` },
      });
      const summaryPayload = await summaryResponse.json();
      assert.equal(summaryResponse.status, 200);
      assert.deepEqual(summaryPayload.data, {
        totalOrders: 3,
        totalOrderValue: 327,
        includesCancelledOrders: true,
      });
    });
  });

  await t.test('product API keeps its default shape and adds optional pagination', async () => {
    const app = express();
    app.use('/api/products', productRoutes);
    app.use(errorHandler);
    await withTestHttpServer(app, async (baseUrl) => {
      const productsUrl = `${baseUrl}/api/products`;
      const defaultResponse = await fetch(productsUrl);
      const defaultPayload = await defaultResponse.json();
      assert.equal(defaultResponse.status, 200);
      assert.deepEqual(Object.keys(defaultPayload).sort(), ['count', 'data', 'success']);
      assert.equal(defaultPayload.count, 3);

      const pageResponse = await fetch(
        `${productsUrl}?category=EDUCATION&sort=price-asc&page=1&limit=1`,
      );
      const pagePayload = await pageResponse.json();
      assert.equal(pageResponse.status, 200);
      assert.equal(pagePayload.data.length, 1);
      assert.deepEqual(pagePayload.pagination, {
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2,
      });

      const invalidPageResponse = await fetch(`${productsUrl}?limit=101`);
      const invalidPagePayload = await invalidPageResponse.json();
      assert.equal(invalidPageResponse.status, 400);
      assert.equal(invalidPagePayload.success, false);
      assert.equal(invalidPagePayload.message, 'Pagination must use a positive page and a limit between 1 and 100.');

      const filteredResponse = await fetch(
        `${productsUrl}?vendorId=${encodeURIComponent(vendor.id)}&minPrice=100&maxPrice=150&sort=price-asc`,
      );
      const filteredPayload = await filteredResponse.json();
      assert.equal(filteredResponse.status, 200);
      assert.deepEqual(filteredPayload.data.map((product) => product.id), [book.id]);

      const invalidPriceResponse = await fetch(`${productsUrl}?minPrice=200&maxPrice=100`);
      assert.equal(invalidPriceResponse.status, 400);
    });
  });

  await t.test('full-stack customer, vendor, admin, product, order, and upload journeys', async () => {
    const customerEmail = `journey-customer-${suffix}@example.invalid`;
    const customerPassword = randomBytes(18).toString('base64url');

    const vendorPassword = randomBytes(18).toString('base64url');
    const journeyVendor = await User.create({
      ...makeUser({
        id: `journey-vendor-${suffix}`,
        email: `journey-vendor-${suffix}@example.invalid`,
        role: 'Vendor',
        status: 'Verified',
        name: 'Integration Vendor',
        storeName: 'Integration Store',
      }),
      passwordHash: hashPassword(vendorPassword),
    });
    const pendingVendorPassword = randomBytes(18).toString('base64url');
    const pendingVendor = await User.create({
      ...makeUser({
        id: `journey-pending-vendor-${suffix}`,
        email: `journey-pending-vendor-${suffix}@example.invalid`,
        role: 'Vendor',
        status: 'Pending',
        name: 'Pending Integration Vendor',
      }),
      passwordHash: hashPassword(pendingVendorPassword),
    });
    const adminPassword = randomBytes(18).toString('base64url');
    const journeyAdmin = await User.create({
      ...makeUser({
        id: `journey-admin-${suffix}`,
        email: `journey-admin-${suffix}@example.invalid`,
        role: 'Admin',
        status: 'Active',
        name: 'Integration Admin',
      }),
      passwordHash: hashPassword(adminPassword),
    });

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/products', productRoutes);
    app.use('/api/orders', orderRoutes);
    app.use('/api/uploads', uploadRoutes);
    app.use('/uploads', imageRoutes);
    app.use(errorHandler);

    await withTestHttpServer(app, async (baseUrl) => {
      const sendJson = (endpoint, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const login = async (email, password) => {
        const response = await sendJson('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        const payload = await response.json();
        assert.equal(response.status, 200);
        assert.equal(payload.data.user.passwordHash, undefined);
        return payload.data.token;
      };

      const signupResponse = await sendJson('/api/auth/signup', {
        method: 'POST',
        body: {
          name: 'Integration Customer',
          email: customerEmail,
          password: customerPassword,
          role: 'Customer',
        },
      });
      const signupPayload = await signupResponse.json();
      assert.equal(signupResponse.status, 201);
      assert.equal(signupPayload.data.passwordHash, undefined);
      const customerId = signupPayload.data.id;
      const customerToken = await login(customerEmail, customerPassword);
      const vendorToken = await login(journeyVendor.email, vendorPassword);
      const pendingVendorToken = await login(pendingVendor.email, pendingVendorPassword);
      const adminToken = await login(journeyAdmin.email, adminPassword);
      const trackUploadedFile = (url) => {
        const filePath = path.join(uploadDirectory, path.basename(new URL(url).pathname));
        uploadedTestFiles.add(filePath);
        return filePath;
      };

      const unauthorizedCreate = await sendJson('/api/products', {
        method: 'POST',
        body: {},
      });
      assert.equal(unauthorizedCreate.status, 401);
      const customerProductWrite = await sendJson('/api/products', {
        method: 'POST',
        token: customerToken,
        body: {},
      });
      assert.equal(customerProductWrite.status, 403);
      const pendingVendorWrite = await sendJson('/api/products', {
        method: 'POST',
        token: pendingVendorToken,
        body: {},
      });
      assert.equal(pendingVendorWrite.status, 403);

      const productInput = {
        name: 'Integration Headphones',
        description: 'Synthetic API integration fixture',
        category: 'Electronics',
        price: 125,
        stock: 4,
        image: 'https://example.invalid/integration.png',
        vendorId: 'client-supplied-vendor',
        vendor: 'Client-supplied name',
      };
      const createResponse = await sendJson('/api/products', {
        method: 'POST',
        token: vendorToken,
        body: productInput,
      });
      const createPayload = await createResponse.json();
      assert.equal(createResponse.status, 201);
      assert.equal(createPayload.data.vendorId, journeyVendor.id);
      assert.notEqual(createPayload.data.vendorId, productInput.vendorId);
      const productId = createPayload.data.id;

      const listResponse = await sendJson(
        `/api/products?search=headphones&category=Electronics&vendorId=${journeyVendor.id}&minPrice=100&maxPrice=150&page=1&limit=1`,
      );
      const listPayload = await listResponse.json();
      assert.equal(listResponse.status, 200);
      assert.deepEqual(listPayload.data.map((product) => product.id), [productId]);
      assert.equal(listPayload.pagination.total, 1);
      assert.equal(listPayload.pagination.totalPages, 1);

      const invalidProductResponse = await sendJson('/api/products', {
        method: 'POST',
        token: vendorToken,
        body: { ...productInput, price: -1 },
      });
      assert.equal(invalidProductResponse.status, 400);
      const missingProductResponse = await sendJson('/api/products/not-a-real-product');
      assert.equal(missingProductResponse.status, 404);

      const invalidUploadForm = new FormData();
      invalidUploadForm.append('image', new Blob(['not an image'], { type: 'text/plain' }), 'note.txt');
      const invalidUploadResponse = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${vendorToken}` },
        body: invalidUploadForm,
      });
      assert.equal(invalidUploadResponse.status, 400);

      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=',
        'base64',
      );
      const uploadProfileImage = (token, {
        fileContents = png,
        mimeType = 'image/png',
        filename = 'profile.png',
        query = '',
      } = {}) => {
        const form = new FormData();
        form.append('image', new Blob([fileContents], { type: mimeType }), filename);
        return fetch(`${baseUrl}/api/uploads/profile-image${query}`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
      };
      const removeProfileImage = (token, query = '') => fetch(
        `${baseUrl}/api/uploads/profile-image${query}`,
        {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );

      const unauthenticatedProfileUpload = await uploadProfileImage('');
      assert.equal(unauthenticatedProfileUpload.status, 401);
      const unauthenticatedProfileRemoval = await removeProfileImage('');
      assert.equal(unauthenticatedProfileRemoval.status, 401);

      const unsupportedProfileUpload = await uploadProfileImage(customerToken, {
        fileContents: 'not an image',
        mimeType: 'text/plain',
        filename: 'profile.txt',
      });
      assert.equal(unsupportedProfileUpload.status, 400);
      const forgedProfileUpload = await uploadProfileImage(customerToken, {
        fileContents: 'not an image',
      });
      assert.equal(forgedProfileUpload.status, 400);
      const oversizedProfileUpload = await uploadProfileImage(customerToken, {
        fileContents: new Uint8Array(maxImageSize + 1),
      });
      assert.equal(oversizedProfileUpload.status, 413);

      const customerProfileUpload = await uploadProfileImage(customerToken, {
        query: `?userId=${encodeURIComponent(journeyAdmin.id)}&role=Admin`,
      });
      const customerProfilePayload = await customerProfileUpload.json();
      assert.equal(customerProfileUpload.status, 201);
      assert.equal(customerProfilePayload.data.user.id, customerId);
      assert.equal(customerProfilePayload.data.user.role, 'Customer');
      assert.equal(customerProfilePayload.data.user.passwordHash, undefined);
      assert.match(customerProfilePayload.data.user.avatarUrl, /^https?:\/\/[^/]+\/uploads\/[0-9a-f-]{36}\.png$/);
      const customerProfileFilePath = trackUploadedFile(customerProfilePayload.data.user.avatarUrl);
      const storedCustomer = await User.findByBusinessId(customerId);
      const storedAdmin = await User.findByBusinessId(journeyAdmin.id);
      assert.equal(storedCustomer.avatarUrl, customerProfilePayload.data.user.avatarUrl);
      assert.equal(storedCustomer.role, 'Customer');
      assert.equal(storedCustomer.status, 'Active');
      assert.equal(storedAdmin.avatarUrl, undefined);

      const adminProfileUpload = await uploadProfileImage(adminToken);
      const adminProfilePayload = await adminProfileUpload.json();
      assert.equal(adminProfileUpload.status, 201);
      assert.equal(adminProfilePayload.data.user.id, journeyAdmin.id);
      assert.equal(adminProfilePayload.data.user.role, 'Admin');
      const adminAvatarUrl = adminProfilePayload.data.user.avatarUrl;
      const adminProfileFilePath = trackUploadedFile(adminAvatarUrl);

      const customerProfileRemoval = await removeProfileImage(
        customerToken,
        `?userId=${encodeURIComponent(journeyAdmin.id)}&role=Admin`,
      );
      const customerProfileRemovalPayload = await customerProfileRemoval.json();
      assert.equal(customerProfileRemoval.status, 200);
      assert.equal(customerProfileRemovalPayload.data.user.id, customerId);
      assert.equal(customerProfileRemovalPayload.data.user.avatarUrl, null);
      assert.equal(customerProfileRemovalPayload.data.user.passwordHash, undefined);
      assert.equal((await User.findByBusinessId(customerId)).avatarUrl, null);
      assert.equal((await User.findByBusinessId(journeyAdmin.id)).avatarUrl, adminAvatarUrl);
      assert.equal(
        (await fetch(`${baseUrl}${new URL(customerProfilePayload.data.user.avatarUrl).pathname}`)).status,
        404,
      );
      uploadedTestFiles.delete(customerProfileFilePath);

      const pendingVendorProfileUpload = await uploadProfileImage(pendingVendorToken);
      const pendingVendorProfilePayload = await pendingVendorProfileUpload.json();
      assert.equal(pendingVendorProfileUpload.status, 201);
      assert.equal(pendingVendorProfilePayload.data.user.id, pendingVendor.id);
      assert.equal(pendingVendorProfilePayload.data.user.role, 'Vendor');
      assert.equal(pendingVendorProfilePayload.data.user.status, 'Pending');
      const vendorProfileFilePath = trackUploadedFile(pendingVendorProfilePayload.data.user.avatarUrl);

      for (const profile of [
        {
          token: adminToken,
          id: journeyAdmin.id,
          filePath: adminProfileFilePath,
        },
        {
          token: pendingVendorToken,
          id: pendingVendor.id,
          filePath: vendorProfileFilePath,
        },
      ]) {
        const response = await removeProfileImage(profile.token);
        const payload = await response.json();
        assert.equal(response.status, 200);
        assert.equal(payload.data.user.id, profile.id);
        assert.equal(payload.data.user.avatarUrl, null);
        assert.equal((await User.findByBusinessId(profile.id)).avatarUrl, null);
        assert.equal(
          (await fetch(`${baseUrl}/uploads/${path.basename(profile.filePath)}`)).status,
          404,
        );
        uploadedTestFiles.delete(profile.filePath);
      }

      const forgedImageForm = new FormData();
      forgedImageForm.append('image', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
      const forgedImageResponse = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${vendorToken}` },
        body: forgedImageForm,
      });
      assert.equal(forgedImageResponse.status, 400);

      const mismatchedImageForm = new FormData();
      mismatchedImageForm.append('image', new Blob([png], { type: 'image/jpeg' }), 'mismatch.jpg');
      const mismatchedImageResponse = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${vendorToken}` },
        body: mismatchedImageForm,
      });
      assert.equal(mismatchedImageResponse.status, 400);

      const oversizedForm = new FormData();
      oversizedForm.append(
        'image',
        new Blob([new Uint8Array(maxImageSize + 1)], { type: 'image/png' }),
        'oversized.png',
      );
      const oversizedResponse = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${vendorToken}` },
        body: oversizedForm,
      });
      assert.equal(oversizedResponse.status, 413);

      const missingAuthUpload = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        body: new FormData(),
      });
      assert.equal(missingAuthUpload.status, 401);
      const wrongRoleUpload = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: new FormData(),
      });
      assert.equal(wrongRoleUpload.status, 403);

      const imageForm = new FormData();
      imageForm.append('image', new Blob([png], { type: 'image/png' }), 'product.png');
      const uploadResponse = await fetch(`${baseUrl}/api/uploads/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${vendorToken}` },
        body: imageForm,
      });
      const uploadPayload = await uploadResponse.json();
      assert.equal(uploadResponse.status, 201);
      assert.match(uploadPayload.data.url, /^https?:\/\/[^/]+\/uploads\/[0-9a-f-]{36}\.png$/);
      const uploadedFilePath = trackUploadedFile(uploadPayload.data.url);
      const publicImageResponse = await fetch(`${baseUrl}${new URL(uploadPayload.data.url).pathname}`);
      assert.equal(publicImageResponse.status, 200);
      assert.equal(publicImageResponse.headers.get('x-content-type-options'), 'nosniff');
      assert.deepEqual(Buffer.from(await publicImageResponse.arrayBuffer()), png);

      const updateResponse = await sendJson(`/api/products/${productId}`, {
        method: 'PUT',
        token: vendorToken,
        body: { ...productInput, name: 'Updated Integration Headphones', image: uploadPayload.data.url },
      });
      const updatePayload = await updateResponse.json();
      assert.equal(updateResponse.status, 200);
      assert.equal(updatePayload.data.name, 'Updated Integration Headphones');
      assert.equal((await Product.findByBusinessId(productId)).image, uploadPayload.data.url);

      const orderResponse = await sendJson('/api/orders', {
        method: 'POST',
        token: customerToken,
        body: {
          customerId: 'ignored-client-customer',
          deliveryDetails: {
            fullName: 'Synthetic Customer',
            phone: '0000000000',
            email: customerEmail,
            address: 'Synthetic Test Address',
            city: 'Test City',
            state: 'Test State',
            pinCode: '000000',
          },
          items: [{ productId, quantity: 2 }],
        },
      });
      const orderPayload = await orderResponse.json();
      assert.equal(orderResponse.status, 201);
      assert.equal(orderPayload.data.customerId, signupPayload.data.id);
      assert.equal(orderPayload.data.items[0].price, 125);
      assert.equal(orderPayload.data.total, 250);
      const orderId = orderPayload.data.orderId;

      const orderHistoryResponse = await sendJson(
        `/api/orders/customer/${signupPayload.data.id}`,
        { token: customerToken },
      );
      const orderHistory = await orderHistoryResponse.json();
      assert.equal(orderHistoryResponse.status, 200);
      assert.equal(orderHistory.data[0].orderId, orderId);

      const paymentResponse = await sendJson(`/api/orders/${orderId}/payment`, {
        method: 'POST',
        token: customerToken,
      });
      const paymentPayload = await paymentResponse.json();
      assert.equal(paymentResponse.status, 200);
      assert.equal(paymentPayload.data.payment.status, 'Paid');

      const vendorOrdersResponse = await sendJson(
        `/api/orders/vendor/${journeyVendor.id}`,
        { token: vendorToken },
      );
      const vendorOrders = await vendorOrdersResponse.json();
      assert.equal(vendorOrdersResponse.status, 200);
      assert.equal(vendorOrders.data[0].vendorSubtotal, 250);

      const forbiddenAdminUsers = await sendJson('/api/auth/users', { token: customerToken });
      assert.equal(forbiddenAdminUsers.status, 403);
      const adminUsersResponse = await sendJson('/api/auth/users', { token: adminToken });
      const adminUsers = await adminUsersResponse.json();
      assert.equal(adminUsersResponse.status, 200);
      assert.equal(adminUsers.data.some((user) => user.passwordHash), false);
      const vendorStatusResponse = await sendJson(`/api/auth/users/${journeyVendor.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'Verified' },
      });
      assert.equal(vendorStatusResponse.status, 200);

      const deleteResponse = await sendJson(`/api/products/${productId}`, {
        method: 'DELETE',
        token: vendorToken,
      });
      assert.equal(deleteResponse.status, 200);
      assert.equal(await Product.countDocuments({ id: productId }), 0);
      assert.equal((await Order.findByOrderId(orderId)).items[0].name, 'Updated Integration Headphones');

      await unlink(uploadedFilePath);
      uploadedTestFiles.delete(uploadedFilePath);
      await Order.deleteOne({ orderId });
      await User.deleteMany({
        id: {
          $in: [signupPayload.data.id, journeyVendor.id, pendingVendor.id, journeyAdmin.id],
        },
      });
    });
  });

  await t.test('aggregation pipelines and existing payout calculations', async () => {
    const adminSummary = await getAdminOrderSummary();
    assert.deepEqual(adminSummary, { totalOrders: 3, totalOrderValue: 327 });

    const customerInsight = (await getOrderCustomerInsights(firstOrder.orderId))[0];
    assert.equal(customerInsight.customerId, customer.id);
    assert.equal(customerInsight.customerName, customer.name);
    assert.equal(customerInsight.itemCount, 1);
    assert.equal(customerInsight.snapshotSubtotal, 200);

    const unresolvedInsight = (await getOrderCustomerInsights(unresolvedOrder.orderId))[0];
    assert.equal(unresolvedInsight.customerName, null);
    assert.equal(unresolvedInsight.snapshotSubtotal, 77);

    const vendorSummary = getVendorSummary(await listOrders(), vendor.id);
    assert.equal(vendorSummary.grossSales, 200);
    assert.equal(vendorSummary.commission, 20);
    assert.equal(vendorSummary.netEarnings, 180);
    assert.equal(vendorSummary.pendingPayout, 180);
    assert.equal(vendorSummary.payouts.length, 1);
    assert.deepEqual(await getVendorPayoutTotals(vendor.id), {
      grossSales: vendorSummary.grossSales,
      commission: vendorSummary.commission,
      netEarnings: vendorSummary.netEarnings,
      pendingPayout: vendorSummary.pendingPayout,
      paidPayout: vendorSummary.paidPayout,
      payoutCount: vendorSummary.payouts.length,
    });
    assert.equal(await Order.findByOrderId(cancelledOrder.orderId).then((order) => order.status), 'Cancelled');
  });

  await t.test('indexes and explain show the category-price query plan', async () => {
    const userIndexes = await User.collection.indexes();
    const productIndexes = await Product.collection.indexes();
    const orderIndexes = await Order.collection.indexes();

    assert.ok(userIndexes.some((index) => index.key.email === 1 && index.unique));
    assert.ok(userIndexes.some((index) => index.key.id === 1 && index.unique));
    assert.ok(productIndexes.some((index) => index.name === 'category_price'));
    assert.ok(orderIndexes.some((index) => index.key.customerId === 1 && index.key.date === -1));

    const explain = await Product.find({ category: 'Education' })
      .collation({ locale: 'en', strength: 2 })
      .sort({ price: 1, _id: 1 })
      .hint('category_price')
      .explain('executionStats');
    assert.match(JSON.stringify(explain.queryPlanner.winningPlan), /IXSCAN/);
  });

  await t.test('pre/post middleware and centralized safe errors', async () => {
    const lifecycleSchema = new mongoose.Schema({
      label: { type: String, required: true },
    });
    lifecycleSchema.pre('save', function normalizeLessonLabel() {
      this.label = this.label.trim().toUpperCase();
    });
    lifecycleSchema.post('save', function noteLessonSave(document) {
      document.$locals.postSaveObserved = true;
    });
    const LifecycleLesson = mongoose.model(`LifecycleLesson${suffix.replace(/-/g, '')}`, lifecycleSchema);
    const lesson = await LifecycleLesson.create({ label: '  middleware example  ' });
    assert.equal(lesson.label, 'MIDDLEWARE EXAMPLE');
    assert.equal(lesson.$locals.postSaveObserved, true);

    const validationFailure = await new Product(makeProduct({
      id: `error-product-${suffix}`,
      name: 'Invalid validation fixture',
      category: 'Test',
      price: -1,
      vendorId: vendor.id,
      vendor: vendor.name,
    })).validate().catch((error) => error);
    const validationResponse = normalizeApiError(validationFailure);
    assert.equal(validationResponse.statusCode, 400);
    assert.equal(validationResponse.body.message, 'Validation failed.');

    const castFailure = await Product.findById('not-an-object-id').exec().catch((error) => error);
    assert.equal(normalizeApiError(castFailure).statusCode, 400);

    const duplicateResponse = normalizeApiError({
      name: 'MongoServerError',
      code: 11000,
      keyValue: { email: 'private@example.invalid' },
    });
    assert.equal(duplicateResponse.statusCode, 409);
    assert.doesNotMatch(JSON.stringify(duplicateResponse), /private@example\.invalid/);

    const connectionResponse = normalizeApiError({
      name: 'MongoServerSelectionError',
      message: 'mongodb://private-user:private-password@host',
    });
    assert.equal(connectionResponse.statusCode, 503);
    assert.doesNotMatch(JSON.stringify(connectionResponse), /private-password|mongodb:\/\//);

    const applicationResponse = normalizeApiError(new AppError(422, 'Invalid test request.'));
    assert.equal(applicationResponse.statusCode, 422);

    const internalResponse = normalizeApiError(new Error('private stack and connection details'));
    assert.equal(internalResponse.statusCode, 500);
    assert.equal(internalResponse.body.message, 'Internal server error.');
    assert.doesNotMatch(JSON.stringify(internalResponse), /private stack/);

    let responseStatus;
    let responseBody;
    const mockResponse = {
      headersSent: false,
      status(code) {
        responseStatus = code;
        return this;
      },
      json(body) {
        responseBody = body;
        return body;
      },
    };
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
      errorHandler(new AppError(409, 'Safe conflict message.'), {}, mockResponse, () => {});
    } finally {
      console.error = originalConsoleError;
    }
    assert.equal(responseStatus, 409);
    assert.equal(responseBody.message, 'Safe conflict message.');
  });
});
