# Bloom de Nour

Online store and dashboard for women's perfumes. React, Vite, Tailwind CSS and Supabase.

- Store: `/`. Dashboard: `/admin`.
- Going live: [docs/SETUP.md](docs/SETUP.md)

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the site against the Supabase project in `.env.local` |
| `npm run build` | Checks types and builds to `dist` |
| `npm run test:db` | Tests pricing, coupons, bundles, stock and security on a temporary Postgres 17 |
| `npm run dev:local-backend` | Starts a throwaway local backend with sample data (testing only) |
| `npm run dev:test` | Runs the site against that local backend, on port 5174 |

## Where things are

- `supabase/migrations`: tables, security rules and all business logic
- `src/pages`: store pages. `src/admin`: dashboard. `src/index.css`: brand colors, fonts and buttons
- `scripts/make-logo-assets.mjs`: rebuilds the logo files in `public` from a logo picture
- `tests/local-backend.mjs`: a stand-in for Supabase. Never deploy it.

## How money and stock are protected

- The browser sends only item ids and quantities. `private.price_cart` in the database calculates every amount, for the cart and for the order.
- `place_order` locks the perfumes, bundles and coupon first, prices the cart again, then takes stock, all in one step. If a price changed since the customer saw it, the order is not placed and they see the new total.
- Order items store names, sizes, prices and bundle contents as they were on that day.
- Cancelling an order returns its stock and its coupon use. Reopening takes them again, and is refused if stock is short.
- Visitors have no table access at all, only 7 functions. Signed-in users see data only if they are listed in `admin_users`.
- Coupons apply to prices after sale and bundle discounts. One coupon per order.
