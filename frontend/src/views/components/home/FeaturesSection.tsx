import type { HomeFeature } from "../../../models/home/home.model";

/**
 * Three-column features section highlighting platform capabilities.
 *
 * @param props.features - Array of feature data to display in panels
 */
export function FeaturesSection({ features }: { features: HomeFeature[] }) {
  return (
    <section id="owners" className="grid lg:grid-cols-3" aria-label="Platform capabilities">
      {features.map((feature, index) => (
        <FeaturePanel key={feature.title} feature={feature} index={index} />
      ))}
    </section>
  );
}

/**
 * Internal helper for rendering a single feature column.
 */
function FeaturePanel({ feature, index }: { feature: HomeFeature; index: number }) {
  const tones = ["bg-[#403b22] text-white", "bg-[#706541] text-white", "bg-[#e9ded6] text-[#403b22]"];
  const textTone = index === 2 ? "text-[#554d42]" : "text-[#d6ccc2]";

  return (
    <article className={`min-h-[260px] px-5 py-12 sm:px-8 lg:px-12 xl:px-20 ${tones[index]}`}>
      <img src={feature.icon} alt="" className="h-14 w-14" />
      <h2 className="mt-8 font-serif text-3xl leading-tight">{feature.title}</h2>
      <p className={`mt-4 max-w-md text-lg leading-8 ${textTone}`}>{feature.description}</p>
    </article>
  );
}
