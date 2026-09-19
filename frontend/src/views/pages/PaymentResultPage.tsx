import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useMyDealsController } from "../../controllers/deals/use-my-deals-controller";
import { useVerifyPaymentController } from "../../controllers/deals/use-verify-payment-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const PAID_STATUSES = ["PAYMENT_CONFIRMED", "CONTACT_RELEASED", "COMPLETED"];

const STATUS_COPY: Record<string, { title: string; body: string }> = {
  success: {
    title: "Payment submitted",
    body: "SSLCommerz reported your payment as successful. This page only shows redirect status — the Deal below reflects the verified outcome once our system confirms the payment.",
  },
  fail: {
    title: "Payment did not complete",
    body: "SSLCommerz reported this payment attempt failed. You can return to My Deals and try again.",
  },
  cancel: {
    title: "Payment cancelled",
    body: "You cancelled the checkout before completing payment. No charge was made.",
  },
};

/**
 * Landing page for SSLCommerz success/fail/cancel redirects.
 *
 * Redirects are informational only — never authoritative. This page never trusts amounts or
 * outcomes from the URL; it refetches the participant's own Deals to show the verified state.
 */
export function PaymentResultPage() {
  const [params] = useSearchParams();
  const status = params.get("status") ?? "";
  const copy = STATUS_COPY[status] ?? {
    title: "Payment status",
    body: "Refresh below to see the verified state of your Deal.",
  };
  const deals = useMyDealsController();
  const { verify, verifyMessage } = useVerifyPaymentController();

  // The redirect proves nothing, but it is the moment the Client has just paid: ask the server to check with the gateway.
  const checkedDeals = useRef(new Set<string>());
  const awaitingDealIds = deals.isSuccess
    ? deals.data.deals.filter((deal) => deal.status === "AWAITING_PAYMENT").map((deal) => deal.id)
    : [];
  const awaitingKey = awaitingDealIds.join(",");
  useEffect(() => {
    if (status !== "success") return;
    for (const dealId of awaitingKey ? awaitingKey.split(",") : []) {
      if (checkedDeals.current.has(dealId)) continue;
      checkedDeals.current.add(dealId);
      verify.mutate(dealId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `verify.mutate` is stable; only new awaiting Deals matter.
  }, [status, awaitingKey]);

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Rent payment</p>
        <div className="mt-3 flex items-start gap-3 border-b border-[var(--color-border)] pb-7">
          {status === "success" ? (
            <CheckCircle2 className="mt-1 shrink-0 text-[var(--color-accent)]" size={28} aria-hidden="true" />
          ) : status === "fail" || status === "cancel" ? (
            <XCircle className="mt-1 shrink-0 text-[var(--color-error)]" size={28} aria-hidden="true" />
          ) : null}
          <div>
            <h1 className="font-serif text-4xl">{copy.title}</h1>
            <p className="mt-3 text-[var(--color-text-subtle)]">{copy.body}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void deals.refetch()}
            disabled={deals.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh status
          </button>
          {awaitingDealIds.length > 0 ? (
            <button
              type="button"
              onClick={() => awaitingDealIds.forEach((dealId) => verify.mutate(dealId))}
              disabled={verify.isPending}
              className="flex items-center gap-2 border border-[var(--color-border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              {verify.isPending ? "Checking payment…" : "Check payment now"}
            </button>
          ) : null}
          <Link to="/my-deals" className="border border-[var(--color-border)] px-4 py-2 text-sm">
            Go to My Deals
          </Link>
        </div>

        <div className="mt-8">
          {deals.isLoading ? <LoadingIndicator label="Checking your Deals…" /> : null}
          {deals.isError ? (
            <AsyncError
              title="Deal status could not be loaded."
              message="Confirm your session is active, then try again."
              onRetry={() => void deals.refetch()}
            />
          ) : null}
          {verifyMessage ? (
            <p className="mb-3 text-sm text-[var(--color-text-subtle)]" role="status">
              {verifyMessage}
            </p>
          ) : null}
          {deals.isSuccess ? (
            <p className="text-sm text-[var(--color-text-subtle)]" role="status">
              {deals.data.deals.some((deal) => PAID_STATUSES.includes(deal.status))
                ? "A Deal on your account is completed — its rent payment was verified."
                : "No Deal on your account shows a verified payment yet. If you just paid, refresh in a moment."}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
