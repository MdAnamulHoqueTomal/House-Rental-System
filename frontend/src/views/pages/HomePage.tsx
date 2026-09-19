import { useHomeController } from "../../controllers/home/use-home-controller";
import { Footer } from "../layouts/shared/Footer";
import {
  CtaBannerSection,
  FaqSection,
  FeaturedPropertySection,
  FeaturesSection,
  HeroSection,
  ProcessSection,
} from "../components/home";

/**
 * The public landing page for the Rental Platform.
 *
 * Composed entirely of focused layout and feature sections. State (such as the
 * open FAQ panel index) and content are provided by the home controller.
 */
export function HomePage() {
  const home = useHomeController();

  return (
    <main className="min-h-screen overflow-hidden bg-[#eee7e1] font-sans text-[#322d26]">
      <HeroSection content={home} />
      <FeaturesSection features={home.features} />
      <FeaturedPropertySection
        content={home}
        properties={home.properties}
        isLoading={home.isPropertiesLoading}
        isError={home.isPropertiesError}
        onRetry={home.retryProperties}
      />
      <CtaBannerSection content={home} />
      <ProcessSection process={home.process} />
      <FaqSection faqs={home.faqs} openFaqIndex={home.openFaqIndex} onToggleFaq={home.toggleFaq} />
      <Footer content={home} />
    </main>
  );
}
