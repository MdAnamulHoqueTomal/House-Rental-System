import type { HomeProcessStep } from "../../../models/home/home.model";

/**
 * Alternating process steps section explaining the rental workflow.
 *
 * @param props.process - Array of process steps to display
 */
export function ProcessSection({ process }: { process: HomeProcessStep[] }) {
  return (
    <section id="process" className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 lg:py-28">
      <div className="mx-auto max-w-[620px] text-center">
        <p className="text-sm uppercase tracking-[0.18em] text-[#706541]">Process</p>
        <h2 className="mt-5 font-serif text-[clamp(2.5rem,5vw,4.8rem)] leading-[1.02] text-[#403b22]">
          Simple steps to find your new home
        </h2>
        <p className="mt-5 text-lg leading-8 text-[#84796b]">
          A clean path from discovery to owner decision, designed to become fully connected as each roadmap phase lands.
        </p>
      </div>

      <div className="mt-16 flex flex-col gap-16 lg:gap-20">
        {process.map((step, index) => (
          <ProcessStep key={step.title} step={step} reversed={index % 2 === 1} />
        ))}
      </div>
    </section>
  );
}

/**
 * Internal helper for rendering a single process step (image + text pair).
 */
function ProcessStep({ step, reversed }: { step: HomeProcessStep; reversed: boolean }) {
  return (
    <article
      className={`grid items-center gap-10 lg:grid-cols-2 lg:gap-20 ${reversed ? "lg:[&>*:first-child]:order-2" : ""}`}
    >
      <div className="max-w-[520px]">
        <p className="font-serif text-5xl leading-none text-[#403b22]">{step.number}</p>
        <h3 className="mt-8 font-serif text-4xl leading-tight text-[#706541]">{step.title}</h3>
        <p className="mt-4 text-lg leading-8 text-[#84796b]">{step.description}</p>
      </div>
      <div className="relative min-h-[320px]">
        <div
          className={`absolute inset-x-4 top-5 h-[88%] rounded ${
            step.tone === "primary" ? "bg-[#403b22]" : "bg-[#706541]"
          }`}
        />
        <img
          src={step.image}
          alt=""
          loading="lazy"
          decoding="async"
          width={1200}
          height={848}
          className="relative h-[340px] w-full rotate-[-2.7deg] rounded object-cover shadow-sm lg:h-[420px]"
        />
      </div>
    </article>
  );
}
