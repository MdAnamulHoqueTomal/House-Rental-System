import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { Navbar } from "../../layouts/shared/Navbar";
import type { HomeContent } from "../../../models/home/home.model";

/**
 * The primary hero section of the home page.
 *
 * Displays the main value proposition, primary call to action, and composes
 * the shared Navbar at the top of the viewport.
 *
 * @param props.content - The home content containing hero data, assets, and navigation
 */
export function HeroSection({ content }: { content: HomeContent }) {
  return (
    <section
      className="relative min-h-[760px] overflow-hidden lg:aspect-[16/9] lg:min-h-0 lg:max-h-[1080px]"
      aria-labelledby="home-hero-title"
      data-figma-node-id="2661:2188"
    >
      <img
        src={content.assets.heroBackground}
        alt=""
        width={1920}
        height={1080}
        decoding="async"
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover object-[62%_center] sm:object-center"
      />
      <div className="pointer-events-none absolute inset-0 bg-[rgba(238,231,225,0.78)] sm:hidden" aria-hidden="true" />

      <div className="relative z-10 px-5 py-5 sm:px-8 lg:px-12 xl:px-20">
        <Navbar />
      </div>

      <div
        className="absolute left-5 right-5 top-[190px] z-10 sm:left-8 sm:right-auto sm:top-[220px] sm:w-[555px] lg:left-[5.208333vw] lg:top-[30.740741%]"
        data-figma-node-id="2661:2195"
      >
        <div className="flex flex-col gap-6">
          <p className="text-[18px] uppercase leading-[1.2] text-[var(--color-accent)]">{content.hero.eyebrow}</p>
          <div className="flex flex-col gap-[18px]">
            <h1
              id="home-hero-title"
              className="font-serif text-[clamp(3rem,3.333333vw,4rem)] leading-[1.1] tracking-[-0.01em] text-[var(--color-primary)]"
            >
              {content.hero.title}
            </h1>
            <p className="max-w-[551px] text-[22px] leading-[1.2] text-[var(--color-text-subtle)]">
              {content.hero.summary}
            </p>
          </div>
        </div>

        <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:gap-6">
          <Link
            to="/properties"
            className="inline-flex h-12 cursor-pointer items-center justify-center gap-3 rounded border border-[var(--color-accent)] bg-[var(--color-primary)] px-5 text-base text-white transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
          >
            {content.hero.primaryAction}
            <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </Link>
          <a
            href="mailto:support@rentalplatform.io"
            className="inline-flex h-12 cursor-pointer items-center justify-center rounded border border-[var(--color-primary)] bg-[var(--color-bg)] px-5 text-base text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] sm:bg-transparent"
          >
            {content.hero.secondaryAction}
          </a>
        </div>
      </div>
    </section>
  );
}
