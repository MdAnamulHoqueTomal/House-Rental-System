import type { HomeFaq } from "../../../models/home/home.model";

/**
 * Props for the FaqSection component.
 */
export interface FaqSectionProps {
  /** Array of FAQ objects to display */
  faqs: HomeFaq[];
  /** The index of the currently open FAQ, or null if all are closed */
  openFaqIndex: number | null;
  /** Callback triggered when an FAQ header is clicked */
  onToggleFaq: (index: number) => void;
}

/**
 * Frequently Asked Questions section with accordion behavior.
 * Uses controlled state provided by the home controller.
 */
export function FaqSection({ faqs, openFaqIndex, onToggleFaq }: FaqSectionProps) {
  return (
    <section id="faq" className="bg-[#e9ded6] px-5 py-20 sm:px-8 lg:px-12 xl:px-20">
      <div className="mx-auto grid max-w-[1720px] gap-12 lg:grid-cols-[0.75fr_1.25fr]">
        <div>
          <p className="text-sm uppercase tracking-[0.18em] text-[#706541]">FAQ</p>
          <h2 className="mt-5 font-serif text-[clamp(2.4rem,4vw,4.6rem)] leading-[1.02] text-[#403b22]">
            Frequently asked questions
          </h2>
          <p className="mt-5 text-lg text-[#84796b]">
            Answers to the most common questions about how the platform works — plans, quotas, applications, and
            security.
          </p>
          <a
            href="mailto:support@rentalplatform.io"
            className="mt-8 inline-flex cursor-pointer items-center gap-2 text-sm text-[#706541] underline underline-offset-4 transition hover:text-[#403b22]"
          >
            Still have a question? Email us
          </a>
        </div>
        <div role="list" aria-label="Frequently asked questions">
          {faqs.map((faq, index) => (
            <FaqItem
              key={faq.question}
              faq={faq}
              index={index}
              isOpen={openFaqIndex === index}
              onToggle={() => onToggleFaq(index)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Internal helper for rendering a single FAQ accordion item.
 */
function FaqItem({
  faq,
  index,
  isOpen,
  onToggle,
}: {
  faq: HomeFaq;
  index: number;
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <div role="listitem" className="border-b border-[#d6ccc2]">
      <button
        id={`faq-btn-${index}`}
        type="button"
        aria-expanded={isOpen}
        aria-controls={`faq-panel-${index}`}
        onClick={onToggle}
        className="flex min-h-20 w-full cursor-pointer items-center justify-between gap-6 px-1 py-5 text-left font-serif text-xl text-[#322d26] transition hover:text-[#706541]"
      >
        <span>{faq.question}</span>
        <span
          aria-hidden="true"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current transition-transform duration-300 ${isOpen ? "rotate-45" : ""}`}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </span>
      </button>

      <div
        id={`faq-panel-${index}`}
        role="region"
        aria-labelledby={`faq-btn-${index}`}
        className={`overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"}`}
      >
        <p className="pb-6 pl-1 pr-8 text-base leading-7 text-[#554d42]">{faq.answer}</p>
      </div>
    </div>
  );
}
