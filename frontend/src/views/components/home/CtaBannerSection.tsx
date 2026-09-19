import type { HomeContent } from "../../../models/home/home.model";

/**
 * Dark banner section highlighting roadmap readiness and CTA to FAQ.
 *
 * @param props.content - The home content containing assets
 */
export function CtaBannerSection({ content }: { content: HomeContent }) {
  return (
    <section className="bg-[#403b22] px-5 py-14 text-white sm:px-8 lg:px-12 xl:px-20">
      <div className="mx-auto flex max-w-[1720px] flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-6 inline-flex items-center gap-3 rounded-full border border-[#f8f7f5]/25 px-4 py-2 text-sm text-[#f2efeb]">
            <img src={content.assets.developmentIcon} alt="" className="h-6 w-6" />
            <span>Foundation ready for roadmap phases</span>
          </div>
          <h2 className="font-serif text-[clamp(2.5rem,5vw,5rem)] leading-[1.02] text-[#f8f7f5]">
            Reliable rentals.
            <br />
            Clear owner decisions.
          </h2>
          <p className="mt-4 max-w-2xl text-lg text-[#f2efeb]">
            Built around the roadmap: secure auth, owner listings, client quotas, Stripe sandbox plans, and durable
            notifications.
          </p>
        </div>
        <a
          href="#faq"
          className="inline-flex min-h-16 w-full cursor-pointer items-center justify-center gap-4 rounded border border-[#f9f8f6] bg-[#e9e4de] px-8 font-serif text-2xl text-[#403b22] transition hover:bg-white lg:w-[360px]"
        >
          View FAQ
          <img src={content.assets.arrowDark} alt="" className="h-4 w-4" />
        </a>
      </div>
    </section>
  );
}
