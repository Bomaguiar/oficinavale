
- Service packages and van rates live in Cloud tables (service_packages, van_rates); code constants in BookingModal/VanRentalModal/booking.server are fallbacks only. Why: admin edits prices without code changes.
- Admin access is the `admin` role in user_roles checked via has_role(); grant it with a SQL insert, never in client code. Why: prevents privilege escalation.
- Creating/deleting accounts goes through admin-users.functions.ts, which checks has_role with the caller's client before using the admin client. Why: the browser must never hold privileged access.
- Payment amounts are computed on the server (payments.server.ts) from Cloud prices, never taken from the browser; pure amount rules live in payment-amounts.ts with tests in src/test. Why: customers must not be able to change what they pay.
- A row in `payments` becomes paid only via settleSession (webhook or return-page confirmation against the provider); no client/admin update policy. Why: paid status must reflect real money.
- Checkout sessions use price_data in EUR with payment_method_types card + mb_way and adaptive_pricing off. Why: MB WAY is hidden unless the session is charged in EUR.
- Admin invoice line calculations live in invoice-lines.ts; save SKU/name/price snapshots in the payment description and the summed cents in amount_cents. Why: multi-service invoices retain their original details after package edits; only admins may confirm invoice prices.
- Customer vehicles live in customer_vehicles, scoped by customer_id with owner/admin RLS; CustomerVehicles shares management and queries across account/admin pages. Service records and invoices retain car snapshots. Why: reusable cars stay private and later car edits never rewrite history.
- Uploaded photos live in private buckets (`service-photos/<customer_id>/…`, `gallery/…`) and are shown through signed URLs (RecordPhotos.tsx helpers). Public Instagram photos imported with the owner's permission use permanent Lovable CDN asset pointers in instagram-photos.ts. Why: uploads retain scoped access while imported public posts do not depend on expiring Instagram links.
- Gallery files are readable in storage only by admins; the public carousel gets signed URLs from getGalleryPhotos (gallery.functions.ts), limited to rows in gallery_photos. Why: no storage rule may let anonymous callers read a whole bucket.
- Invoice delivery (delivered_via) is changed only through setInvoiceDelivery, which checks the admin role and updates just the delivery fields; the paid notice is sent from settleSession. Why: `payments` has no client update policy.

- Pending work uses service_records.work_status; completion updates the same row and customer history reads completed rows only. Why: planned work must not appear as finished or create duplicate history.
