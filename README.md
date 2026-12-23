# House of RAHEA — V1
Fashion eCommerce storefront and administration, adapted from the supplied SNACXX source for a new Cloudflare Pages project. No sellable products are seeded: the owner creates them through the admin.

## Deployment (new GitHub repository + Cloudflare Pages)
1. Extract this ZIP. Upload **all contents at the extracted root** to a private GitHub repository, including `public/`, `functions/`, `schema.sql`, `tests/` and `.gitignore`. Do not upload credentials.
2. In Cloudflare Workers & Pages, create a Pages project connected to that repository. Framework preset: None. Build command: blank. Build output directory: `public`. Root directory: repository root. Production branch: your main branch.
3. Create a **new D1 database** specifically for RAHEA (e.g. rahea-db). In its SQL console execute the complete `schema.sql` (or use Wrangler: `npx wrangler d1 execute rahea-db --remote --file=schema.sql`). Do not use the SNACXX database, migrations or customer records. This is a complete fresh schema; no additional migration is required.
4. Create a new R2 bucket specifically for RAHEA (e.g. rahea-media). The bucket need not have public access: media is served via Pages Functions.
5. In your Pages project settings add bindings (production and preview if used):
   - D1 database binding **DB**
   - R2 bucket binding **MEDIA**
6. Add encrypted environment secrets:
   - **ADMIN_PASSWORD** — unique, strong password (at least 16 random characters)
   - **BILLPLZ_API_KEY** — sandbox account's API secret
   - **BILLPLZ_COLLECTION_ID** — sandbox collection ID
   - **BILLPLZ_X_SIGNATURE_KEY** — sandbox X Signature secret; enable X Signature on the Billplz account.
   - Optional email: **RESEND_API_KEY**, **EMAIL_FROM** (verified domain/sender), **ORDER_EMAIL** (owner's notification inbox), **RESEND_WEBHOOK_SECRET** (optional Resend signed webhook secret).
7. Redeploy after binding/secrets changes. Visit `/api/health` and `/api/products`. The former should report sandbox mode and the latter an empty products list. Log in at `/admin/`. If using a custom domain, test from that domain and keep the callback endpoint reachable.
8. Under Shipping settings, confirm rates (inherited initial sandbox rates: RM12 West and RM12 East), free shipping threshold, support WhatsApp phone (international format), email, official Instagram profile URL, returns and privacy policies; optionally configure a shared coupon code and 0–90% percentage discount. Nothing is prefilled for real contact details or policy terms.

## Catalogue setup
Default collections: Shawl, Inner, Baju Kurung. Manage categories from the admin. Open Products & inventory > create a product, enter the name, SKU, category, descriptions, selling price and stock, and upload product photos. Recommended portrait photos: 1200 x 1600. Multiple media, cover and gallery reorder are supported. Uploads are compressed client-side for photos (maximum 1600px dimension), except animated GIF; MP4 up to 25 MB.
Enable variations for independent stock/price/SKU/photo. Enter each actual colour and size combination, e.g. Ivory / S, Ivory / M, Mocha / M, etc.; the storefront lists these combinations, not two independent selectors. Use draft visibility while adding information; publish once verified. Mark selected products featured. Linked sets can deduct the stock of their component SKUs. Admin product discounts and one configurable shared coupon are supported.
Homepage manager: update hero desktop/mobile images, headline, text and CTA; arrange promotion/featured/story sections. Video showcase supports R2 MP4/GIF. The included hero and collection images are generated editorial artwork for presentation, NOT photographs of actual products. Replace with approved brand assets before launch. The supplied logo was cleaned using image generation for transparency; the original source is included as assets/logo-original.webp.
Product cover defaults to logo if there is no photo. No fabricated product prices, reviews, contact numbers or delivery promises are included.

## Billplz sandbox payment flow
- Sandbox only. Create a fresh sandbox collection and use its corresponding secret keys. No live switch or real-money capture.
- The customer adds a product and option, reviews quantity, enters delivery details, chooses region, applies an optional promotion code, and opens Billplz.
- Server calculates money in integer sen from D1 (does not trust browser prices), applies coupon and shipping, and reserves inventory transactionally. Pending orders retain stock reservations.
- Callback: `https://YOUR-DOMAIN/api/billplz/callback` (provided automatically in the create-bill request).
- Redirect: `https://YOUR-DOMAIN/payment/?order=RAHEA-...`. This is not proof of payment; storefront polls the server.
- Callback checks HMAC-SHA256 X Signature, bill ID, collection ID, amount and paid amount. Only pending orders can become paid; repeated callbacks do not trigger duplicate emails. Paid orders can be shipped and assigned tracking details.
- A failed attempt at Billplz leaves a bill due, and the customer can resume payment or use order tracking. A signed deleted-bill event releases reserved stock. Admin may use Verify payment with Billplz for known bill references; it independently verifies the bill from the sandbox API.
- A conclusive bill-creation rejection releases stock. Network failures, server errors or missing/unverified bill response leave the reservation intact intentionally. Search the Activity log and Billplz dashboard by RAHEA order reference; manually reconcile before adjusting stock. Never restock a bill that is still payable, and do not mark paid from a browser redirect.
- Cancelling a paid fulfillment is not a refund. Handle any refund separately in the payment provider and reconcile inventory manually. There is no automated courier booking, automatic expiration job, or refund API.
- Enable Resend optional email notifications; the customer and owner receive separate paid-order messages (owner only if ORDER_EMAIL configured). Shipping notifications fire on tracking update. Email history records skipped/failed/sent attempts; the optional signed Resend webhook updates delivery status. Set Resend endpoint `https://YOUR-DOMAIN/api/resend/webhook`.

Official Billplz documentation: https://support.billplz.com/api and https://support.billplz.com/guide/api-quick-start.

## Validation
Node 24+ (or compatible Node 22 with built-in SQLite): run `node tests/local-test.mjs` from project root. The test harness uses an in-memory SQLite adapter to execute the actual Pages Function and intercepts all sandbox bill creation; no real payments, credentials, D1 or emails are used. Test data is entirely in memory and does not deploy. Passing tests include new schema, login, product variants, promotion calculation, order creation, wrong signature/amount, signed paid callback, duplicated callback, shipment, conclusive gateway failure restock, uncertain failure hold, and linked-set oversell prevention. All three JS modules were syntax checked. ZIP was verified for integrity.
Local browser test was attempted, but this environment's Chromium binary was missing and the separate browser could not reach the local server. Desktop/mobile responsive CSS is included; visual inspection and end-to-end browser checkout are still required on a Cloudflare preview.
To run a test-only local preview: `node tests/local-test.mjs --serve` (port 8798, local password local-test-only). Uses mock Billplz creation; no real integration or R2 enabled. Do not expose this test server publicly.

## Before accepting any real-money orders
- Upload actual product photos, prices, sizes/colour details, stock, legal business/contact and approved policies; confirm shipping rates.
- Verify Cloudflare D1 and R2, admin and all storefront flows at desktop/tablet/mobile sizes, and use actual sandbox test payment to verify callback and redirect. Confirm owner/customer emails in Resend.
- Establish rate limiting and monitoring (especially login, checkout and coupon endpoints), secure access to admin, automated expiry or manual reconciliation workflow, backups, data-retention and refund practices. The app is sandbox-ready, not live-payment production certified. Reports cover the most recent 250 orders; larger catalogues/orders require pagination and server-side full-period reports.
- Obtain separate approval and implement production Billplz deployment only after successful sandbox QA.

## Files
public/ contains storefront and admin, with local brand assets and CSS. functions/api/[[path]].js is the server API; schema.sql defines the fresh D1 database. All frontend routes are static directory index files with dynamic API data. Optional Google Fonts fall back to system/Georgia fonts.
