
- Service packages and van rates live in Cloud tables (service_packages, van_rates); code constants in BookingModal/VanRentalModal/booking.server are fallbacks only. Why: admin edits prices without code changes.
- Admin access is the `admin` role in user_roles checked via has_role(); grant it with a SQL insert, never in client code. Why: prevents privilege escalation.
- Creating/deleting accounts goes through admin-users.functions.ts, which checks has_role with the caller's client before using the admin client. Why: the browser must never hold privileged access.
- Payment amounts are computed on the server (payments.server.ts) from Cloud prices, never taken from the browser; pure amount rules live in payment-amounts.ts with tests in src/test. Why: customers must not be able to change what they pay.
- A row in `payments` becomes paid only via settleSession (webhook or return-page confirmation against the provider); no client/admin update policy. Why: paid status must reflect real money.
- Checkout sessions use price_data in EUR with payment_method_types card + mb_way and adaptive_pricing off. Why: MB WAY is hidden unless the session is charged in EUR.
- Admin invoice line calculations live in invoice-lines.ts; save SKU/name/price snapshots in the payment description and the summed cents in amount_cents. Why: multi-service invoices retain their original details after package edits; only admins may confirm invoice prices.
- Customer vehicles live in customer_vehicles, scoped by customer_id with owner/admin RLS; CustomerVehicles shares management and queries across account/admin pages. Service records and invoices retain car snapshots. Why: reusable cars stay private and later car edits never rewrite history.
