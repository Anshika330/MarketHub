# MarketHub React Client

MarketHub's client is a React 18 application built with Vite and React Router.
It is organized by responsibility instead of being one large component:

- `src/main.jsx` mounts React and global styles.
- `src/App.jsx` composes the shared providers, layout, and application routes.
- `src/components/` contains reusable page sections, navigation, and role shells.
- `src/pages/` contains route-level screens.
- `src/context/` contains shared authentication and cart state.
- `src/hooks/` contains reusable hook behavior.
- `src/services/` contains backend API calls.
- `src/constants/` contains shared catalogue and category constants.

## Run and test

```powershell
npm install
npm run dev
npm test
npm run build
```

Tests use Vitest, React Testing Library, `user-event`, and jsdom. No backend
server or production database is needed for the frontend tests; API responses
are synthetic and mocked.

## Unit 6 – React Fundamentals viva guide

### Setup, JSX, components, and composition

`src/main.jsx` uses `createRoot()` to mount `<App />` inside React `StrictMode`.
Vite and `@vitejs/plugin-react` transform JSX during development and builds.
JSX looks like HTML but is JavaScript syntax for describing UI:

```jsx
function Greeting({ name }) {
  return <h1>Welcome, {name}</h1>;
}
```

MarketHub uses functional components throughout. `App` composes the
authentication provider, cart provider, router, shared `Layout`, and page
components. `Layout` composes `Navbar`, the nested route `<Outlet />`, and
`Footer`. `ProductCard` and the admin/vendor shells are reusable components:
they receive data or content through props rather than duplicating their
structure on every page.

### Props, state, events, and rendering

Props pass read-only inputs from a parent, such as `product` and `showDetails`
to `ProductCard`. Local changing UI belongs in state:

```jsx
const [searchTerm, setSearchTerm] = useState('');
<input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} />
```

The shop page demonstrates conditional rendering for loading, API failure,
results, and an empty result. It maps products to `ProductCard` and uses each
product's stable business ID as the React `key`. Buttons, search fields,
selects, password visibility, cart quantities, and order expansion demonstrate
event handling.

### Hooks and shared state

- **`useState`** stores component state, for example form values in
  `LoginPage` and search filters in `ShopPage`.
- **`useEffect`** synchronizes with external systems. `CartContext` persists
  the active cart to localStorage; `AuthContext` restores the current session.
  Session and page-data requests that support cancellation use an
  `AbortController` during cleanup.
- **`useContext`** lets nested components read shared state without passing
  props through every intermediate component. `Navbar`, `CartPage`, checkout,
  and product cards use `useCart`; protected pages and account controls use
  `useAuth`.
- **`useReducer`** is used in `CartContext` because adding, updating, removing,
  clearing, and switching between user carts are related state transitions.
  Each action returns a new state; it does not mutate the existing cart.
- **Custom `useAsyncData`** in `src/hooks/useAsyncData.js` centralizes loading,
  success, error, retry, and request-cancellation behavior used by product,
  order-history, and vendor pages.

Call hooks at the top level of React components or custom hooks, not inside
conditions or loops. Effects declare their changing dependencies; for example,
the product-detail request depends on its route ID. `useMemo` avoids repeating
derived catalogue/cart calculations, and stable callbacks keep asynchronous
loaders from restarting on each render. Aborted responses cannot overwrite a
newer route's data.

`AuthContext` is intentionally global because login state is needed by
navigation and protected routes. The cart is shared because product cards,
navigation, cart, and checkout all need it. Search text and form errors remain
local to their pages; making every state value global would add unnecessary
coupling.

### Forms and feedback

Login, signup, checkout, and vendor product forms use controlled inputs: React
state is the source of each input's value and `onChange` updates it. Submit
handlers validate before calling the API. Field errors use `aria-invalid` and
visible messages; API errors use feedback regions. While an operation is in
progress, submit controls show an activity label and are disabled to prevent
duplicate submissions.

Examples: `LoginPage.jsx`, `SignupPage.jsx`, `CheckoutPage.jsx`, and
`VendorProductsPage.jsx`.

### Routing and navigation

`src/App.jsx` uses React Router's `BrowserRouter`, nested `Route` elements, and
`Layout` with an `<Outlet />`. Links use `Link`/`NavLink`, form success uses
`useNavigate`, and product/order detail components use `useParams`.
`RouteGuard` redirects signed-out visitors to login, prevents the wrong role
from entering admin/vendor/customer pages, and directs unapproved vendors to
their pending page. A wildcard child route displays a not-found page.

### API integration

The API clients in `src/services/authApi.js`, `productApi.js`, and `orderApi.js`
keep HTTP details out of UI components. Pages distinguish loading, success,
empty results, and errors, and offer retry where a read request can be repeated.
The custom async hook sends an `AbortSignal`; service functions forward it to
`fetch`, and route changes/unmounts cancel obsolete reads. Product and order
screens get data from the existing Express API. Mutation requests are not
cancelled when a component unmounts so a submitted write can finish. Forms
preserve the existing request and response contracts.

### Styling: custom CSS and Bootstrap utilities

The existing visual identity and responsive layout are implemented in
`src/index.css`; this task does not replace that styling. Bootstrap is included
only through `bootstrap-utilities.min.css`, which provides small utilities
such as `.visually-hidden` for accessible search labels. The Bootstrap reboot,
grid, and component themes are not imported, so they do not restyle the whole
application. For example:

```jsx
<span className="visually-hidden">Search products</span>
```

Component-specific colors, responsive grids, spacing, and marketplace styling
remain in the project's own CSS.

## Focused tests

Run all frontend tests with `npm test`. The suite covers:

- `useAsyncData`: loading/success, changing dependencies, cancellation of stale
  requests, errors, and retry.
- `CartContext`: shared reducer actions, totals, and user-scoped persistence.
- Login/signup: controlled inputs, validation, disabled loading state, errors,
  role choice, and navigation after success.
- `ShopPage`: loading, product rendering, search/category events, API errors,
  and retry.
- `ProductDetailsPage`: `useParams`, loading/error states, and adding to cart.
- `RouteGuard` and `App`: role-based redirects and the unknown-route fallback.

Tests use synthetic products/users and mock API responses. They do not mutate
MongoDB records or call real MarketHub accounts.

## Unit 7 – Full-Stack Integration viva guide

### React → Express → MongoDB → React

Full-stack integration means connecting the UI to the backend and database
through a consistent request/response contract. In MarketHub, the data path is:

```text
React page → API service → Express route → auth/role middleware
→ controller/repository → Mongoose model → MongoDB
→ JSON response → API service → React state and UI
```

For example, `ShopPage.jsx` calls `fetchProductPage()` in
`src/services/productApi.js`. That service requests `/api/products` with search,
category, price, sorting, and page query parameters. Express validates them in
`server/routes/productRoutes.js`, and `server/repositories/productRepository.js`
applies them to MongoDB. The paginated response provides the current products
and total/page metadata for the React results and navigation controls.

### Base URL, development proxy, and CORS

The client uses `VITE_API_BASE_URL`; by default it is `/api`. During local
development, `vite.config.js` proxies `/api` to `http://localhost:5000`, so the
browser uses one origin and avoids local CORS friction. Set
`VITE_API_BASE_URL` to the deployed API's `/api` URL in a production build.
The server checks browser origins against `CLIENT_ORIGIN` and defaults to the
two local Vite origins. Configure the production frontend origin explicitly;
never use a wildcard for credential-bearing application routes.

Uploaded image URLs use the server's `PUBLIC_BASE_URL` (default
`http://localhost:5000`). In production, set it to the public API origin so
images resolve independently of the frontend host.

### Authentication and authorization flow

Signup and login forms call `authApi.js`; `AuthContext.jsx` stores the public
user and HMAC bearer token in local storage and restores the session through
`GET /api/auth/me`. The backend's `authMiddleware.js` verifies the HMAC token,
loads the current user, and checks roles. The token is not a JWT, and passwords
remain scrypt-hashed. `RouteGuard` improves navigation UX, but backend
middleware remains the authority for every protected operation.

For example, product mutations require a verified Vendor bearer token. A
Customer receives `403`; a missing or invalid token receives `401`. The server
derives the product's vendor ID from the authenticated user rather than
trusting client-supplied ownership fields.

### CRUD, orders, and data integrity

Product creation, editing, and deletion use the functions in
`src/services/productApi.js` and the product routes/repository on the server.
The UI shows validation and request errors; the API validates again before
Mongoose writes. Products remain MongoDB-backed. Order checkout is
`src/services/orderApi.js` → `server/routes/orderRoutes.js` →
`server/repositories/orderRepository.js`. The backend reads the authoritative
product prices and vendor IDs and records historical order-item snapshots.
Payment is still the existing demo simulation; payout calculation and order
business rules are unchanged.

Vendor management uses `VendorProductsPage.jsx`; admin user/vendor management
uses `AdminDashboardPage.jsx` and `AdminVendorsPage.jsx`. The API returns public
user fields only. Password hashes and authentication secrets are never
returned.

### Search, filtering, and pagination

`ShopPage.jsx` sends search, category, minimum/maximum price, sort, page, and
page-size values to the database-backed product API rather than filtering a
downloaded catalogue. Its loading, retry, empty, result-count, and pagination
states are based on the API response. `VendorProductsPage.jsx` requests its
vendor's products using `vendorId`, so records are scoped in MongoDB before
they reach the browser.

Example:

```text
/api/products?search=headphones&category=Electronics&minPrice=20&maxPrice=500&sort=price-asc&page=1&limit=12
```

### Image upload and progress

`VendorProductsPage.jsx` uploads an image using `uploadProductImage()` in
`productApi.js`, which uses `XMLHttpRequest` to report upload progress. The
`POST /api/uploads/images` endpoint is restricted to verified vendors. It
limits files to 5 MB, accepts JPEG/PNG/WebP, checks the image signature and
declared MIME type, assigns a random server filename, and returns a public URL.
Existing HTTP(S) product-image URLs continue to work.

Uploads are stored under the server's ignored `uploads/` directory; clients
receive URLs, never filesystem paths. Local disk is suitable for development
but may be ephemeral or unavailable across multiple production instances.
Production deployment should use persistent shared storage or object storage
and configure `PUBLIC_BASE_URL` to its public origin.

### Errors, status codes, and integration tests

The API uses `400` for invalid input, `401` for missing/invalid authentication,
`403` for insufficient role/ownership, `404` for missing resources, `409` for
conflicts, `413` for oversized payloads, and `503` when MongoDB is unavailable.
`server/middleware/errorMiddleware.js` normalizes backend failures without
returning stack traces, filesystem paths, or database details. API services
surface readable messages; pages show error feedback and retry read requests
where appropriate.

Run frontend tests with `npm test` in `client`; they use synthetic data and
mocked HTTP responses. Run the server integration suite with `npm test` in
`server`; it exercises actual HTTP routes against a uniquely named temporary
MongoDB database, including signup/login, product CRUD and filters, upload
validation/public retrieval, checkout/order history, payment simulation, and
role restrictions. The suite drops only its generated test database and
removes the image created by the upload test. It does not write to the migrated
`markethub_ce2` database.
