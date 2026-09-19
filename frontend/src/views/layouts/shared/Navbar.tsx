import { useId, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { APP_NAME } from "@rental/contracts";
import { Menu, X } from "lucide-react";

import { useAuthContext } from "../../../app/AuthContext";

const publicNavigation = [
  { label: "Home", to: "/" },
  { label: "Properties", to: "/properties" },
  { label: "How it works", to: "/#process" },
] as const;

/**
 * Shared primary navigation bar.
 *
 * Provides one route-aware public navigation surface for landing, discovery,
 * and property-detail pages. Authentication changes only the account action;
 * API authorization remains authoritative.
 */
export function Navbar() {
  const { user } = useAuthContext();
  const location = useLocation();
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const mobileNavigationId = useId();

  return (
    <header className="flex items-center justify-between gap-8 py-2" aria-label="Primary navigation">
      <Link
        to="/"
        className="flex cursor-pointer items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#706541]"
        aria-label={`${APP_NAME} home`}
      >
        <span className="flex h-[60px] w-[30px] items-center justify-center overflow-hidden">
          <img src="/images/resu-logo.svg" alt="" className="h-full w-full object-contain" />
        </span>
        <span className="hidden font-serif text-xl leading-none tracking-[0.22em] text-[#403b22] sm:block">
          {APP_NAME}
        </span>
      </Link>

      <nav className="hidden items-center gap-8 text-sm text-[#322d26] md:flex" aria-label="Public pages">
        {publicNavigation.map((item) => (
          <PublicNavLink key={item.label} item={item} pathname={location.pathname} />
        ))}
      </nav>

      <div className="flex items-center gap-3">
        <div className="relative md:hidden">
          <button
            type="button"
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded border border-[#403b22] text-[#403b22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#706541]"
            aria-label={`${mobileNavigationOpen ? "Close" : "Open"} navigation menu`}
            aria-controls={mobileNavigationId}
            aria-expanded={mobileNavigationOpen}
            onClick={() => setMobileNavigationOpen((open) => !open)}
          >
            {mobileNavigationOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
          <nav
            id={mobileNavigationId}
            className="absolute right-0 top-[calc(100%+0.75rem)] z-50 flex min-w-52 flex-col border border-[#d6ccc2] bg-[#eee7e1] p-2 shadow-lg"
            aria-label="Mobile public pages"
            hidden={!mobileNavigationOpen}
          >
            {publicNavigation.map((item) => (
              <PublicNavLink
                key={item.label}
                item={item}
                pathname={location.pathname}
                mobile
                onNavigate={() => setMobileNavigationOpen(false)}
              />
            ))}
          </nav>
        </div>

        <Link
          to={user ? "/dashboard" : "/login"}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded border border-[#403b22] px-4 text-sm text-[#403b22] transition hover:bg-[#403b22] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#706541] sm:px-5"
        >
          {user ? "Dashboard" : "Login"}
        </Link>
      </div>
    </header>
  );
}

/** Renders one consistent desktop or mobile public-navigation destination. */
function PublicNavLink({
  item,
  pathname,
  mobile = false,
  onNavigate,
}: {
  item: (typeof publicNavigation)[number];
  pathname: string;
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const active =
    item.to === "/"
      ? pathname === "/"
      : item.to === "/properties" && (pathname === "/properties" || pathname.startsWith("/properties/"));
  const className = mobile
    ? `px-4 py-3 text-sm transition hover:bg-[#e9ded6] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#706541] ${active ? "font-semibold text-[#403b22]" : "text-[#554d42]"}`
    : `border-b pb-1 transition hover:text-[#706541] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#706541] ${
        active ? "border-[#706541] text-[#706541]" : "border-transparent"
      }`;

  return (
    <Link
      to={item.to}
      reloadDocument={item.to.includes("#")}
      className={className}
      onClick={onNavigate}
      {...(active ? { "aria-current": "page" as const } : {})}
    >
      {item.label}
    </Link>
  );
}
