const assetBase = "/media/figma-home";

export interface HomeAssetSet {
  arrowDark: string;
  arrowLight: string;
  buildingIcon: string;
  developmentIcon: string;
  heroBackground: string;
  logoFeature: string;
  logoFooter: string;
  logoNav: string;
}

export interface HomeFeature {
  title: string;
  description: string;
  icon: string;
}

export interface HomeProcessStep {
  number: string;
  title: string;
  description: string;
  image: string;
  tone: "primary" | "secondary";
}

export interface HomeFaq {
  question: string;
  answer: string;
}

export interface HomeContact {
  label: string;
  value: string;
  icon: string;
}

export interface HomeContent {
  assets: HomeAssetSet;
  hero: {
    eyebrow: string;
    title: string;
    summary: string;
    primaryAction: string;
    secondaryAction: string;
  };
  features: HomeFeature[];
  process: HomeProcessStep[];
  faqs: HomeFaq[];
  contact: HomeContact[];
  social: Array<{ label: string; icon: string }>;
}

export function getHomeContent(): HomeContent {
  return {
    assets: {
      arrowDark: `${assetBase}/icon-arrow-dark.svg`,
      arrowLight: `${assetBase}/icon-arrow-light.svg`,
      buildingIcon: `${assetBase}/icon-building.svg`,
      developmentIcon: `${assetBase}/icon-development.svg`,
      heroBackground: `${assetBase}/hero-home-1920.jpg`,
      logoFeature: `${assetBase}/logo-feature.svg`,
      logoFooter: `${assetBase}/logo-footer.svg`,
      logoNav: `${assetBase}/logo-nav.svg`,
    },
    hero: {
      eyebrow: "Family ownership. Reimagined.",
      title: "We Preserve Values & Create Spaces For Tomorrow",
      summary:
        "As a family business, we take over real estate from our own history – and develop it further with a focus on quality, sustainability, and long-term relationships.",
      primaryAction: "Explore Apartments",
      secondaryAction: "Contact Us",
    },
    features: [
      {
        title: "Reviewed rental discovery",
        description:
          "Browse only approved listings and refine the live collection by property type, rent, and bedrooms.",
        icon: `${assetBase}/icon-trees.svg`,
      },
      {
        title: "Verified owner controls",
        description:
          "Approved owners can draft, edit, submit, archive, and restore listings through a moderated lifecycle.",
        icon: `${assetBase}/icon-owner.svg`,
      },
      {
        title: "Permission-scoped review",
        description: "Authorized staff review identity evidence and listing details before anything becomes public.",
        icon: `${assetBase}/icon-family.svg`,
      },
    ],
    process: [
      {
        number: "1.",
        title: "Explore rentals",
        description: "Scan verified listings, compare details, and use saved filters to focus on homes that fit.",
        image: `${assetBase}/process-search.jpg`,
        tone: "secondary",
      },
      {
        number: "2.",
        title: "Compare with clarity",
        description: "Review rent, amenities, location, and owner-provided details before you decide to apply.",
        image: `${assetBase}/process-compare.jpg`,
        tone: "primary",
      },
      {
        number: "3.",
        title: "Create a secure account",
        description: "Use verified email, rotating sessions, and role-aware access before entering private workspaces.",
        image: `${assetBase}/process-apply.jpg`,
        tone: "secondary",
      },
      {
        number: "4.",
        title: "Publish through review",
        description:
          "Owners submit complete drafts and authorized staff approve only the listings ready for public discovery.",
        image: `${assetBase}/process-book-1200.jpg`,
        tone: "primary",
      },
    ],
    faqs: [
      {
        question: "Which properties appear publicly?",
        answer:
          "Only listings approved into the Active state appear in public search and property details. Draft, pending, flagged, archived, and deal-confirmed records remain private.",
      },
      {
        question: "Can an archived property be reopened?",
        answer:
          "Yes. An owner can restore an archived listing as a private draft, edit it, and submit it through moderation again before it becomes public.",
      },
      {
        question: "How are house owners verified?",
        answer:
          "After email verification, an owner uploads private identity evidence. Only staff with the required permission can access expiring review links and record the decision.",
      },
      {
        question: "Can clients request visits from the public page?",
        answer:
          "Public discovery and secure account access are available now. Mediated visit scheduling, deal progression, and related notifications are planned in the next delivery phases.",
      },
      {
        question: "Are payments active now?",
        answer:
          "No. Payment initiation and settlement remain gated behind the future visit and deal workflow and will not be enabled before their security and release reviews are complete.",
      },
      {
        question: "What roles does the platform support?",
        answer:
          "The platform supports House Owner, Client, Agent, Admin, and the singleton Super Admin control role. Public registration is limited to owners and clients; operational accounts are provisioned by the platform.",
      },
      {
        question: "How does location search work today?",
        answer:
          "The public catalog uses a bounded Dhaka search area, backend geospatial filtering, and an interactive map that stays available even when the current viewport has no matching homes.",
      },
      {
        question: "Is my data secure?",
        answer:
          "Yes. Access tokens are short-lived (15 minutes) and stored only in memory — never in localStorage or cookies. Refresh tokens are rotated on every use and stored only as hashed records in the database. Passwords are hashed with bcrypt. All API responses are validated and no private fields, token hashes, or database internals are ever exposed.",
      },
    ],
    contact: [
      {
        label: "Location",
        value: "Dhaka, Bangladesh",
        icon: `${assetBase}/icon-map-pin.svg`,
      },
      {
        label: "Email",
        value: "support@rentalplatform.io",
        icon: `${assetBase}/icon-mail.svg`,
      },
      {
        label: "Phone",
        value: "+880 rental preview",
        icon: `${assetBase}/icon-phone.svg`,
      },
    ],
    social: [
      { label: "Instagram", icon: `${assetBase}/icon-instagram.svg` },
      { label: "LinkedIn", icon: `${assetBase}/icon-linkedin.svg` },
    ],
  };
}
