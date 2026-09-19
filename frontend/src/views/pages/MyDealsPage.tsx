import { BriefcaseBusiness, CheckCircle2, CreditCard, ExternalLink, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";

import { useAuthContext } from "../../app/AuthContext";
import { useMyDealsController } from "../../controllers/deals/use-my-deals-controller";
import { useCheckoutController } from "../../controllers/deals/use-checkout-controller";
import { useVerifyPaymentController } from "../../controllers/deals/use-verify-payment-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const currencyFormatter = new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT" });
const dateFormatter = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" });
/** Paying the agreed rent completes a Deal; the older paid states are kept only for records created before that. */
const PAID_DEAL_STATUSES: readonly string[] = ["PAYMENT_CONFIRMED", "CONTACT_RELEASED", "COMPLETED"];

/** Participant-scoped Deal progress created only from successful official visit outcomes. */
export function MyDealsPage() {
  const { user } = useAuthContext();
  const deals = useMyDealsController();
  const { checkout, checkoutError } = useCheckoutController();
  const { verify, verifyMessage } = useVerifyPaymentController();

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Rental progress</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">My deals</h1>
            <p className="mt-3 text-[var(--color-text-subtle)]">
              Financial terms are snapshotted when staff verifies a successful visit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void deals.refetch()}
            disabled={deals.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>
        {deals.isLoading ? <LoadingIndicator label="Loading rental deals…" /> : null}
        {deals.isError ? (
          <div className="mt-10">
            <AsyncError
              title="Deals could not be loaded."
              message="Confirm your session is active, then try again."
              onRetry={() => void deals.refetch()}
            />
          </div>
        ) : null}
        {checkoutError ? (
          <p className="mt-6 border border-[var(--color-error)] p-4 text-sm text-[var(--color-error)]" role="alert">
            {checkoutError}
          </p>
        ) : null}
        {deals.isSuccess && deals.data.deals.length === 0 ? (
          <section className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-10 text-center">
            <BriefcaseBusiness className="mx-auto text-[var(--color-accent)]" size={30} aria-hidden="true" />
            <h2 className="mt-3 font-serif text-2xl">No successful rental Deals yet.</h2>
            <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
              A Deal appears only after an authorized staff member verifies a successful visit.
            </p>
          </section>
        ) : null}
        {deals.isSuccess && deals.data.deals.length > 0 ? (
          <section className="mt-10 grid items-start gap-5 lg:grid-cols-2" aria-label="Rental deals">
            {deals.data.deals.map((deal) => (
              <article key={deal.id} className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className="text-xs uppercase tracking-[0.12em] text-[var(--color-accent)]">
                      {deal.status.replaceAll("_", " ")}
                    </span>
                    <h2 className="mt-2 font-serif text-2xl">Deal {deal.id.slice(-8)}</h2>
                  </div>
                  <Link to={`/properties/${deal.propertyId}`} aria-label="Open Deal property">
                    <ExternalLink size={18} aria-hidden="true" />
                  </Link>
                </div>
                <dl className="mt-6 grid gap-4 border-t border-[var(--color-border)] pt-5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--color-text-subtle)]">
                      {deal.status === "AWAITING_PAYMENT" ? "Agreed monthly rent (due now)" : "Agreed monthly rent"}
                    </dt>
                    <dd className="font-medium">{currencyFormatter.format(deal.agreedRentAmountMinor / 100)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--color-text-subtle)]">Platform commission</dt>
                    <dd>{currencyFormatter.format(deal.commissionAmountMinor / 100)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--color-text-subtle)]">Owner receives</dt>
                    <dd>{currencyFormatter.format(deal.ownerPayoutAmountMinor / 100)}</dd>
                  </div>
                </dl>
                {deal.status === "AWAITING_PAYMENT" ? (
                  <div className="mt-5 border-t border-[var(--color-border)] pt-5">
                    {user?.role === "CLIENT" ? (
                      <>
                        <p className="text-sm text-[var(--color-text-subtle)]">
                          Pay the agreed rent in one payment. The Deal is completed as soon as the payment is verified.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            checkout.mutate({
                              dealId: deal.id,
                              expectedDealRevision: deal.revision,
                              idempotencyKey: crypto.randomUUID(),
                            })
                          }
                          disabled={checkout.isPending}
                          className="mt-4 flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-50"
                        >
                          <CreditCard size={15} aria-hidden="true" />
                          {checkout.isPending ? "Starting payment…" : "Pay rent"}
                        </button>
                        <button
                          type="button"
                          onClick={() => verify.mutate(deal.id)}
                          disabled={verify.isPending}
                          className="ml-3 mt-4 inline-flex items-center gap-2 border border-[var(--color-border)] px-4 py-2 text-sm disabled:opacity-50"
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          {verify.isPending && verify.variables === deal.id
                            ? "Checking payment…"
                            : "I already paid — check status"}
                        </button>
                        {verifyMessage && verify.variables === deal.id ? (
                          <p className="mt-3 text-sm text-[var(--color-text-subtle)]" role="status">
                            {verifyMessage}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-sm text-[var(--color-text-subtle)]">
                        The property is reserved while the Client pays the rent.
                      </p>
                    )}
                  </div>
                ) : null}
                {PAID_DEAL_STATUSES.includes(deal.status) ? (
                  <p
                    className="mt-5 flex items-start gap-2 border-l-2 border-[var(--color-accent)] pl-3 text-sm text-[var(--color-accent)]"
                    role="status"
                  >
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      Payment received — this Deal is completed
                      {deal.completedAt ? ` on ${dateFormatter.format(new Date(deal.completedAt))}` : ""}. Contact
                      details are now available.
                    </span>
                  </p>
                ) : null}
              </article>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}
