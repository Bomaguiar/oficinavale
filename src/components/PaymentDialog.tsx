import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { X } from "lucide-react";
import { getStripe, getStripeEnvironment, paymentsAvailable } from "@/lib/stripe";
import { startBookingPayment, startInvoicePayment, type BookingPaymentBody } from "@/lib/payments.functions";


function CheckoutOverlay({ clientSecret, onClose, inline }: { clientSecret: string; onClose: () => void; inline?: boolean }) {
  const options = useMemo(() => ({ clientSecret }), [clientSecret]);
  // Inside a booking window the form sits in the window itself, so typing in it keeps working.
  if (inline)
    return (
      <div className="rounded-xl bg-white p-3 text-left">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-neutral-900">Pagamento seguro</p>
          <button type="button" onClick={onClose} aria-label="Fechar pagamento" className="rounded-md p-2 text-neutral-600 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <EmbeddedCheckoutProvider stripe={getStripe()} options={options}>
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>
      </div>
    );
  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-black/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Pagamento">
      <div className="mx-auto max-w-2xl rounded-xl bg-white p-3 sm:p-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-neutral-900">Pagamento seguro</p>
          <button type="button" onClick={onClose} aria-label="Fechar pagamento" className="rounded-md p-2 text-neutral-600 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <EmbeddedCheckoutProvider stripe={getStripe()} options={options}>
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>
      </div>
    </div>
  );
}

function usePay(start: () => Promise<{ clientSecret: string } | { error: string }>) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pay = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await start();
      if ("error" in result) setError(result.error);
      else setClientSecret(result.clientSecret);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível iniciar o pagamento.");
    } finally {
      setLoading(false);
    }
  };
  return { clientSecret, loading, error, pay, close: () => setClientSecret(null) };
}

const payBtn =
  "inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand px-5 py-3 text-sm font-semibold text-foreground hover:bg-brand/10 disabled:opacity-60";

/** "Pay now" after a booking. Hidden when online payments are not active on this build. */
export function BookingPayButton({ label, request }: { label: string; request: BookingPaymentBody }) {
  const startFn = useServerFn(startBookingPayment);
  const p = usePay(() =>
    startFn({ data: { ...request, environment: getStripeEnvironment(), origin: window.location.origin } }),
  );
  if (!paymentsAvailable()) return null;
  if (p.clientSecret) return <CheckoutOverlay inline clientSecret={p.clientSecret} onClose={p.close} />;
  return (
    <>
      <button type="button" onClick={p.pay} disabled={p.loading} className={payBtn}>
        {p.loading ? "A abrir pagamento…" : label}
      </button>
      {p.error && <p className="text-sm text-destructive">{p.error}</p>}
    </>
  );
}

/** "Pay" on an invoice in the customer's account. */
export function InvoicePayButton({ paymentId }: { paymentId: string }) {
  const startFn = useServerFn(startInvoicePayment);
  const p = usePay(() => startFn({ data: { paymentId, environment: getStripeEnvironment(), origin: window.location.origin } }));
  if (!paymentsAvailable()) return <span className="text-xs text-muted-foreground">Pagar na oficina</span>;
  return (
    <>
      <button type="button" onClick={p.pay} disabled={p.loading} className="h-9 rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground disabled:opacity-60">
        {p.loading ? "A abrir…" : "Pagar"}
      </button>
      {p.error && <p className="col-span-2 text-sm text-destructive">{p.error}</p>}
      {p.clientSecret && <CheckoutOverlay clientSecret={p.clientSecret} onClose={p.close} />}
    </>
  );
}
