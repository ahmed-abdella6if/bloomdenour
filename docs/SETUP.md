# Going live

## 1. Create the database

1. Create a project at [supabase.com](https://supabase.com). An EU region is closest to Egypt.
2. Open **SQL Editor** and run these two files in order, each once:
   - `supabase/migrations/20261224000001_schema.sql`
   - `supabase/migrations/20261224000002_functions.sql`

   With the Supabase CLI you can instead run `supabase link`, then `supabase db push`.

This also creates the `media` picture storage, turns on live order updates, and fills in the store name, email and social links. The catalog starts empty.

## 2. Create the admin account

1. **Authentication > Users > Add user**. Enter the owner's email and a strong password, and tick auto confirm.
2. In **SQL Editor**, run this with that email:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'OWNER@EMAIL.COM';
   ```

   It should report one row. Repeat for each extra admin. To remove one, delete their row.
3. **Authentication > Sign In / Providers**: turn off new user sign-ups. Customers never need an account.

## 3. Connect the site

| Variable | Where to find it |
| --- | --- |
| `VITE_SUPABASE_URL` | Project Settings > API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Project Settings > API keys, the publishable key |
| `VITE_SITE_URL` | Your own address, such as `https://www.example.com` |

These are visible in the browser by design. **Never** use the secret or `service_role` key here.

On your computer: copy `.env.example` to `.env.local`, fill it in, then run `npm install` and `npm run dev`.

## 4. Deploy to Vercel

1. Put this folder in a GitHub repository and import it at [vercel.com](https://vercel.com). Vercel detects Vite by itself.
2. Add the three variables above under **Settings > Environment Variables**, then deploy.
3. If you use a custom Supabase domain, add it to `connect-src` in `vercel.json`.

## 5. Before you announce it

- **Settings**: phone, WhatsApp, delivery fee, and a checkout note saying how customers pay.
- **Products**: add perfumes with pictures. Portrait 4:5 pictures fit best. They are converted to WebP on upload.
- **Homepage**: add a hero photo if you have one, and real testimonials.
- Place one test order from a phone with the dashboard open, check the alert, then cancel the order to return the stock.
- Turn on database backups in Supabase if your plan includes them.

## Good to know

- An empty delivery fee shows "Agreed when we confirm" at checkout.
- Homepage sections with nothing to show stay hidden until you add content.
- A perfume used in a bundle or coupon cannot be deleted until it is removed there. Hide it instead.
- One phone number can place at most 5 orders an hour. The limit is in `place_order`.
- Chat apps do not run the site's code, so a shared product link shows the general store preview, not that product's photo.
