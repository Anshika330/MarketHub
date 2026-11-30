# MarketHub Backend

This is the Node.js + Express backend for MarketHub. It is kept separate from
the React frontend. Users, products, and orders are persisted in MongoDB through
Mongoose. Payment and vendor payout data are embedded in their order documents.

## Install dependencies

```bash
cd server
npm install
```

## Configure environment

Create a local `.env` file in this folder before starting the server. Do not commit real secrets:

```bash
copy .env.example .env
```

Then configure a strong authentication secret and a MongoDB connection:

```env
AUTH_TOKEN_SECRET=replace-with-a-long-random-secret-at-least-32-characters
MONGODB_URI=replace-with-your-mongodb-uri
CLIENT_ORIGIN=http://localhost:5173,http://localhost:5174
PORT=5000
```

MongoDB must be reachable before the API begins listening. The CE1 migration
requires a transaction-capable replica set or sharded deployment. A standalone
MongoDB server is not sufficient.

On Windows PowerShell, you can also create the file manually with:

```powershell
@'
AUTH_TOKEN_SECRET=replace-with-a-long-random-secret-at-least-32-characters
MONGODB_URI=replace-with-your-mongodb-uri
CLIENT_ORIGIN=http://localhost:5173,http://localhost:5174
PORT=5000
'@ | Set-Content -Path .env
```

## Run the server

Development mode with automatic restarts:

```bash
npm run dev
```

Standard Node.js mode:

```bash
npm start
```

The server runs on port `5000` by default.

## Test the health endpoint

Open this URL in a browser:

```text
http://localhost:5000/api/health
```

Expected response:

```json
{
  "success": true,
  "message": "MarketHub backend is running"
}
```

The API is configured to accept requests from the local Vite development
servers at `http://localhost:5173` and `http://localhost:5174`. You can
override this with a comma-separated `CLIENT_ORIGIN` environment variable.

## Product APIs

Products are stored in MongoDB with their existing string IDs.
All product responses use the shape `{ success, data }`. Collection responses
also include a dynamic `count`.

```text
GET    /api/products
GET    /api/products/:id
POST   /api/products
PUT    /api/products/:id
DELETE /api/products/:id
```

List products with optional combined query parameters:

```text
/api/products?search=headphones&category=Electronics&minPrice=20&maxPrice=500&vendorId=vendor-123&sort=price-asc&page=1&limit=12
```

Supported sort values are `price-asc`, `price-desc`, and `name`. Price range,
vendor ID, search, category, sort, and pagination are applied by the MongoDB
repository. Pagination is optional to preserve the existing collection
response; paged responses include `pagination.page`, `limit`, `total`, and
`totalPages`.

Create or update requests require `name`, `description`, `category`, `price`,
`stock`, `image`, `vendorId`, and `vendor`. Price must be greater than zero,
stock must be a non-negative integer, and image must be an HTTP(S) URL.

Example create request:

```json
{
  "name": "Demo Desk Lamp",
  "description": "A warm reading lamp for a calm workspace.",
  "category": "Home & Living",
  "price": 2499,
  "stock": 12,
  "image": "https://example.com/demo-desk-lamp.jpg",
  "vendorId": "demo-vendor-123",
  "vendor": "Demo Store"
}
```

## Order APIs

Orders are stored in MongoDB with their existing string IDs. Order ownership is
derived from the authenticated backend user; client-supplied customer and
vendor IDs are not trusted.

```text
POST  /api/orders
GET   /api/orders/customer/:customerId
GET   /api/orders/vendor/:vendorId
GET   /api/orders/:orderId
PATCH /api/orders/:orderId/status
```

The create endpoint accepts a customer ID, delivery details, and product IDs
with quantities. The server reads current product prices and vendor ownership,
creates an order snapshot, and calculates totals.

```json
{
  "customerId": "demo-customer-123",
  "deliveryDetails": {
    "fullName": "Aarav Sharma",
    "phone": "9876543210",
    "email": "aarav@example.com",
    "address": "12 Market Street",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pinCode": "400001"
  },
  "items": [
    { "productId": "arc-wireless-headphones", "quantity": 1 }
  ]
}
```

Vendor order responses contain only items for the requested vendor and include
`vendorSubtotal`. Supported status values are `Placed`, `Processing`,
`Shipped`, `Delivered`, and `Cancelled`.

Admin order summary:

```text
GET /api/orders/admin/summary
```

This endpoint requires an authenticated Admin bearer token. It counts each
persisted order once and sums its `total` field. Cancelled orders remain
included because these are historical marketplace order metrics; payable
earnings and payout summaries continue to exclude cancelled orders.

## Authentication and authorization

Users are stored in MongoDB with their existing string IDs. Passwords are
stored as salted Node `scrypt` hashes and are never returned by the API. Signup
accepts only Customer and Vendor accounts; new vendors start with `Pending`
status.

```text
POST  /api/auth/signup
POST  /api/auth/login
GET   /api/auth/me
GET   /api/auth/users
PATCH /api/auth/users/:id/status
```

Login returns an expiring HMAC-signed bearer token. Send it on protected
requests as `Authorization: Bearer <token>`. Product writes require a
Verified vendor, customer orders require the authenticated customer, and
vendor/admin data is scoped by the authenticated user. Admin user and payout
operations are server-protected.

An admin record is not created by ordinary signup. If the database has no
admin, the optional `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables
can bootstrap one at startup; the password must be at least 12 characters.
Ordinary signup cannot register the admin role. Set a strong
`AUTH_TOKEN_SECRET`; it is required to start the backend.

## Demo payment and payout APIs

Orders start with a pending, non-real payment:

```json
{
  "status": "Pending",
  "method": "Demo Payment",
  "transactionId": null,
  "paidAt": null
}
```

Simulate one successful payment:

```text
POST /api/orders/:orderId/payment
```

This generates one demo transaction ID and timestamp. Repeating the request
returns the existing payment without creating another transaction. No card
numbers, bank details, or real credentials are accepted or stored.

Payout endpoints:

```text
GET   /api/payouts/vendor/:vendorId
GET   /api/payouts
PATCH /api/payouts/:orderId/:vendorId/status
```

Only paid, non-cancelled orders contribute to payable payout summaries. The
demo commission rate is 10%. Payouts begin as `Pending` and can be marked
`Paid`; a paid payout cannot be moved back to pending. Cancelled or unpaid
orders cannot be marked payable.

Payment metadata and payout records are embedded in each MongoDB order, so
separate payment or payout collections are not used.

The frontend stores only the current public user session and bearer token for
UI continuity. These local values are not authorization: every protected
operation is authenticated and authorized by the backend.

## CE1 data migration

The migration script reads the original CE1 `users.json`, `products.json`, and
`orders.json` files from the configured source project. It validates records
against the Mongoose models, refuses to write if any target collection is
non-empty, and uses one transaction for all three collections. It does not
modify the source files or create missing referenced users/products.

This clone's CE1 import has already completed. Do not execute the migration
again against its populated database. The command below is only for a separate,
new CE2 environment after confirming that its target collections are empty and
MongoDB supports transactions:

```powershell
node .\scripts\migrateCe1JsonToMongo.js
```

Legacy JSON data modules and the storage utility remain in the repository for
compatibility, but active API routes use MongoDB repositories rather than those
modules.

## MongoDB and Mongoose syllabus guide

### Database, collections, documents, connection, and models

MongoDB stores data in a **database**. A database contains **collections**,
and each collection contains **documents** (BSON objects). Mongoose connects
the application to the configured MongoDB database and maps schemas/models to
collections:

| MarketHub model | MongoDB collection | Implementation |
| --- | --- | --- |
| `User` | `users` | `models/User.js`, `repositories/userRepository.js` |
| `Product` | `products` | `models/Product.js`, `repositories/productRepository.js` |
| `Order` | `orders` | `models/Order.js`, `repositories/orderRepository.js` |

`config/serverConfig.js` loads the server environment and
`config/db.js` opens the Mongoose connection. `server.js` waits for the
connection and model indexes before listening, so the API does not accept
requests while the database is unavailable.

MongoDB supplies an internal ObjectId as `_id`. MarketHub keeps CE1 business
identifiers as strings (`User.id`, `Product.id`, and `Order.orderId`); use
`findByBusinessId()` or `findByOrderId()` for those identifiers. Use Mongoose
`findById()` only with MongoDB `_id`.

### Schemas, types, defaults, and validation

The three model files define field types, required values, defaults, enums,
unique constraints, and custom validators. Examples include the vendor
registration status default in `User`, positive prices and HTTP(S) image URLs
in `Product`, and validated embedded order items and payout records in `Order`.
`deliveryDetails` remains flexible for historical compatibility. Query update
middleware in `models/plugins/requireUpdateValidators.js` enables Mongoose
validators for `updateOne()`, `updateMany()`, and `findOneAndUpdate()`.

Validation should happen at both API boundaries and model boundaries: routes
return field-level request errors, while schemas protect writes from every
caller. Never trust a client-supplied product price, customer ID, or vendor
ownership when creating an order; the order route reads the product and
authenticated user from MongoDB.

## Unit 7 – Full-stack integration

### Request and response path

MarketHub uses this request flow:

```text
React page → client/src/services API module → Express route
→ authentication/role middleware → route validation and repository
→ Mongoose model → MongoDB → JSON response → React state/UI
```

For example, `client/src/pages/ShopPage.jsx` requests products through
`client/src/services/productApi.js`. `routes/productRoutes.js` validates query
parameters, `repositories/productRepository.js` builds the MongoDB filter and
sort, and the response returns product records and pagination totals. Express
routes use HTTP status codes and a centralized `middleware/errorMiddleware.js`
to keep errors safe and consistent.

### Development and production configuration

The client uses `VITE_API_BASE_URL`, defaulting to `/api`. Vite's development
proxy forwards `/api` requests to `http://localhost:5000`; this lets local
browser requests remain same-origin. For a production frontend, set
`VITE_API_BASE_URL` to the deployed backend's `/api` endpoint. The server
accepts browser origins listed in `CLIENT_ORIGIN`, which defaults to local
Vite origins. Configure the production frontend origin instead of allowing
every origin.

Set `PUBLIC_BASE_URL` to the public API origin when deploying, so uploaded
image URLs point to the correct server. It defaults to
`http://localhost:5000`. These values are configuration, not authentication
secrets. Keep `AUTH_TOKEN_SECRET` and `MONGODB_URI` in an untracked server
`.env` or deployment secret store.

### Authentication, authorization, and CRUD

`POST /api/auth/signup` validates and stores a scrypt password hash;
`POST /api/auth/login` issues the existing expiring HMAC bearer token;
`GET /api/auth/me` restores the public user for the client. Never replace this
custom token flow with JWT without a separate approved architecture change.
`middleware/authMiddleware.js` verifies tokens and enforces roles and verified
vendor status. A protected request returns `401` when authentication is
missing/invalid and `403` when its role or ownership is insufficient.

Product routes support create, read, update, and delete. Vendor identity is
derived from the authenticated backend user; the API does not trust client
vendor ownership. Order creation similarly loads current products and prices
from MongoDB and preserves the existing order snapshots, demo payment, and
payout calculations. User administration remains limited to the existing
admin list/status endpoints; this does not add user deletion or new business
rules.

### Product filtering and pagination

`GET /api/products` accepts combined `search`, `category`, `minPrice`,
`maxPrice`, `vendorId`, and `sort` filters. Add `page` and `limit` for
database-backed pagination; the limit is capped at 100. `count` is the number
of records in the returned page; `pagination.total` is the total number of
matches across all pages. Empty searches return a successful empty list.
Invalid ranges, unsupported sorting, and invalid page values return `400`.

The React shop page passes these filters through the product API service. The
vendor product page passes its authenticated vendor ID so the backend filters
the catalogue before returning it.

### Product image upload

Verified vendors can upload an image using:

```text
POST /api/uploads/images
Content-Type: multipart/form-data; field name: image
```

The endpoint accepts JPEG, PNG, and WebP files up to 5 MB. It checks both the
declared MIME type and file signature, stores files under the server-controlled
`uploads/` directory with a random UUID filename, and returns a public URL.
`GET /uploads/:filename` exposes only generated UUID filenames and does not
reveal server paths. Invalid image types return `400`; oversized files return
`413`. Existing remote image URLs remain accepted.

Local file storage is appropriate for development only: deployment containers
may discard files on restart, and separate server instances do not share their
local disks. A production deployment should use persistent shared or object
storage and set `PUBLIC_BASE_URL` to the public API/storage origin. The
browser's `XMLHttpRequest` upload events power the vendor page's progress bar.

### Integration testing

Run the backend tests with:

```powershell
cd server
npm test
```

`tests/mongooseSyllabus.test.js` connects only to a randomly named
`markethub_ce2_syllabus_test_*` database derived from the configured MongoDB
URI. It verifies HTTP signup/login and role checks, product CRUD and combined
database filters, upload type/size checks and public retrieval, checkout/order
history, and demo payment against synthetic users/products. It drops only the
generated test database and removes the upload fixture. It must not be changed
to target the migrated `markethub_ce2` data.

Run the frontend suite separately with `npm test` in `client`. Those component
tests use synthetic records and mocked API responses; no real user data is
needed. See [the client README](../client/README.md) for the UI-to-database
flow and frontend examples.

### CRUD, query filters, projection, sorting, and pagination

MarketHub uses `new Model(...).save()` for document saves, `Model.create()`
for user/product creation, and `insertMany()` for the one-time migration.
Repositories use `find()`, `findOne()`, business-ID statics, document `save()`,
and `deleteOne()`. The isolated syllabus tests exercise `updateOne()`,
`updateMany()`, `findOneAndUpdate()`, `findByIdAndUpdate()`,
`findByIdAndDelete()`, and `deleteMany()`; bulk deletion is not used against
the migrated database.

Product filtering, projection, sorting, and pagination run in MongoDB through
`searchProducts()` in `repositories/productRepository.js`:

```text
/api/products?search=headphones&category=Electronics&sort=price-asc&page=1&limit=10
```

`page` starts at 1; `limit` is capped at 100. The response retains `success`,
`data`, and `count`; paged requests also include `pagination.total` and
`pagination.totalPages`. The repository uses `skip()` and `limit()`, a
projection can be selected with `.select()`, and read-only list results use
`.lean()`.

Comparison and logical operators are standard MongoDB filters:

```js
Product.find({
  price: { $gte: 100, $lt: 1000 },
  $or: [{ category: 'Electronics' }, { name: /headphones/i }],
})
  .select('id name price')
  .sort({ price: 1 })
  .skip(10)
  .limit(10)
  .lean();
```

For individual operations, a repository can create a document with
`Product.create(data)` or `new Product(data).save()`, read it with
`Product.findOne({ id })`, update it with
`Product.findOneAndUpdate({ id }, { $set: { price: 250 } }, { returnDocument: 'after' })`,
and delete it with `Product.deleteOne({ id })`. MarketHub uses document saves
for business updates; the syllabus tests exercise the query update/delete
variants against temporary records.

For safe stock changes, use an atomic condition and `$inc` together:

```js
Product.findOneAndUpdate(
  { id: productId, stock: { $gte: quantity } },
  { $inc: { stock: -quantity } },
  { returnDocument: 'after' },
);
```

This pattern is exercised only against synthetic test products. MarketHub's
existing order flow does **not** decrement stock; this guide does not change
that business behavior.

### References, embedding, and populate

A reference stores an identifier and resolves another document when needed.
Products keep the string `vendorId`; orders keep the string `customerId`.
Virtual relationships `Product.vendorUser` and `Order.customerUser` match
those values to `User.id`. `findProductWithVendor()` and
`findOrderWithCustomer()` demonstrate selective `populate()`. Population is
optional and does not create missing users; unresolved references return
`null`.

Embedding stores related historical data inside the parent document.
`Order.items` are historical purchase snapshots, and payment and
vendor payout records are embedded in their order. This preserves the name,
price, vendor, and image as they were when purchased, even if a product or
user is later changed or missing. Do not populate current products to rebuild
historical snapshots.

### Aggregation and query performance

`getAdminOrderSummary()` in `repositories/orderRepository.js` uses an
aggregation pipeline to count orders and sum their totals. It preserves the
existing behavior of including cancelled orders. `getOrderCustomerInsights()`
is a reporting example using `$match`, `$lookup`, `$unwind`, `$group`, `$sort`,
and `$project`; it reads the embedded order snapshots and leaves unresolved
customers unresolved. `getVendorPayoutTotals()` uses `$match`, `$unwind`,
`$group`, `$sort`, and `$project` to summarize embedded payout records; its
isolated test compares results with the existing payout service. The payout
service remains the source of the 10% commission and paid/non-cancelled rules.

In an aggregation pipeline, `$match` filters documents, `$unwind` turns an
array element into a row, `$lookup` joins a collection, `$group` calculates
totals, `$sort` orders results, and `$project` selects or renames output
fields. Aggregation is useful for reporting without loading every order into
Node.js.

Indexes speed up common lookups and sorts by reducing documents MongoDB must
scan. `User.id`, `User.email`, and `Product.id` are unique. Orders have indexes
for order ID, date ordering, customer/date, and vendor-item/date queries.
Products have a case-insensitive `{ category, price }` compound index for
category filtering with price sorting. The test suite inspects indexes and
uses `explain('executionStats')` with that index; a production query can be
examined the same way:

```js
Product.find({ category: 'Electronics' })
  .collation({ locale: 'en', strength: 2 })
  .sort({ price: 1, _id: 1 })
  .explain('executionStats');
```

### Middleware, virtuals, methods, and statics

`User.displayName` is a virtual; `User.toPublicJSON()` is an instance method
that removes the password hash and database-only fields. `User.findByEmail()`,
`User.findByBusinessId()`, `Product.findByBusinessId()`, and
`Order.findByOrderId()` are model statics used by repositories. Virtuals are
not automatically added to API JSON responses.

The shared `pre` query middleware enables update validators before query
updates run. Mongoose `post` middleware runs after the operation completes.
The test suite uses a disposable lifecycle model to show a `pre('save')` hook
followed by a `post('save')` hook without adding unrelated side effects to
production data.

### Safe errors and automated tests

`middleware/errorMiddleware.js` maps Mongoose validation and cast errors to
HTTP 400, duplicate-key conflicts to 409, database connection failures to
503, and unexpected errors to a generic 500 response. Field values, hashes,
connection strings, and stack traces are not sent to clients. `AppError` is
available for expected application errors. Connection setup also fails before
the server begins listening.

Run the MongoDB syllabus tests from this directory:

```powershell
npm test
```

The built-in Node test runner needs no extra packages. It requires the local
MongoDB connection to be configured for `markethub_ce2`, derives a uniquely
named `markethub_ce2_syllabus_test_*` database, and drops only that exact test
database during cleanup. Tests cover validation, unique indexes, CRUD,
operators, projection, pagination, population, unresolved references,
aggregation, explain plans, middleware, virtuals, statics, and safe error
responses. The migrated production database is never a test target.

The CE1 migration for this clone has already been completed. Do not run
`scripts/migrateCe1JsonToMongo.js` again against the populated database.
