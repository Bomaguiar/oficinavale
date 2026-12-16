
- Service packages and van rates live in Cloud tables (service_packages, van_rates); code constants in BookingModal/VanRentalModal/booking.server are fallbacks only. Why: admin edits prices without code changes.
- Admin access is the `admin` role in user_roles checked via has_role(); grant it with a SQL insert, never in client code. Why: prevents privilege escalation.
- Creating/deleting accounts goes through admin-users.functions.ts, which checks has_role with the caller's client before using the admin client. Why: the browser must never hold privileged access.
