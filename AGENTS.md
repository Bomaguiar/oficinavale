
- Service packages and van rates live in Cloud tables (service_packages, van_rates); code constants in BookingModal/VanRentalModal/booking.server are fallbacks only. Why: admin edits prices without code changes.
- Admin access is the `admin` role in user_roles checked via has_role(); grant it with a SQL insert, never in client code. Why: prevents privilege escalation.
