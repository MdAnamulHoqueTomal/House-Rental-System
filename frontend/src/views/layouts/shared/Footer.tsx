import type { HomeContent } from "../../../models/home/home.model";
import { APP_NAME } from "@rental/contracts";

const iconClass = "h-6 w-6 shrink-0";

/**
 * Shared platform footer.
 *
 * Displays platform navigation, legal links, and contact information.
 * Extracted to ensure consistency across all platform pages.
 *
 * @param props.content - The home content containing assets, contact, and social links
 */
export function Footer({ content }: { content: HomeContent }) {
  return (
    <footer className="bg-[#eee7e1] px-5 pt-20 sm:px-8 lg:px-12 xl:px-20">
      <div className="mx-auto max-w-[1720px]">
        <div className="grid gap-12 border-b border-[#d6ccc2] pb-16 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <div className="flex items-center gap-5">
              <img src={content.assets.logoFooter} alt="" className="h-[124px] w-[60px]" />
              <div>
                <p className="font-serif text-4xl leading-none tracking-[0.12em] text-[#322d26]">{APP_NAME}</p>
              </div>
            </div>
            <p className="mt-9 max-w-sm text-lg leading-8 text-[#84796b]">
              A production rental platform for owners, clients, and admins.
            </p>
          </div>

          <div className="grid gap-10 sm:grid-cols-2 xl:grid-cols-4">
            <FooterColumn
              title="Navigation"
              items={[
                { label: "Browse rentals", href: "#browse" },
                { label: "Owner tools", href: "#owners" },
                { label: "Pricing", href: "#pricing" },
                { label: "Support", href: "mailto:support@rentalplatform.io" },
              ]}
            />
            <FooterColumn
              title="Platform"
              items={[
                { label: "Search", href: "#browse" },
                { label: "Applications", href: "#process" },
                { label: "Subscriptions", href: "#pricing" },
                { label: "Notifications", href: "#faq" },
              ]}
            />
            <FooterColumn
              title="Legal"
              items={[
                { label: "Privacy", href: "#" },
                { label: "Terms", href: "#" },
              ]}
            />
            <div>
              <h3 className="text-sm uppercase tracking-[0.16em] text-[#322d26]">Contact</h3>
              <div className="mt-6 flex flex-col gap-4">
                {content.contact.map((item) => (
                  <div key={item.label} className="flex items-center gap-3 text-[#84796b]">
                    <img src={item.icon} alt="" className={iconClass} />
                    {item.label === "Email" ? (
                      <a
                        href={`mailto:${item.value}`}
                        className="cursor-pointer transition hover:text-[#554d42] hover:underline"
                      >
                        {item.value}
                      </a>
                    ) : (
                      <span>{item.value}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6 py-8 text-sm text-[#84796b] sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 RentalPlatform. All rights reserved.</p>
          <div className="flex items-center gap-5">
            {content.social.map((item) => (
              <a key={item.label} href="/" aria-label={item.label} className="block h-9 w-9 cursor-pointer">
                <img src={item.icon} alt="" className="h-full w-full" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

/**
 * Internal helper for rendering a column of links in the footer.
 */
function FooterColumn({ title, items }: { title: string; items: Array<{ label: string; href: string }> }) {
  return (
    <div>
      <h3 className="text-sm uppercase tracking-[0.16em] text-[#322d26]">{title}</h3>
      <ul className="mt-6 flex flex-col gap-3 text-lg text-[#84796b]">
        {items.map((item) => (
          <li key={item.label}>
            <a href={item.href} className="cursor-pointer transition hover:text-[#554d42]">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
