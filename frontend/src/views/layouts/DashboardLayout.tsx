import { useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { ChevronsUpDown, LogOut, Menu, X } from "lucide-react";
import { APP_NAME } from "@rental/contracts";

import { useAuthContext } from "../../app/AuthContext";
import { getDashboardNavigation, type DashboardNavLink } from "./dashboard-navigation";

// Reusable Sidebar Content Component
const SidebarContent = ({
  navLinks,
  location,
  closeMobileMenu,
  handleLogout,
  isLoggingOut,
}: {
  navLinks: DashboardNavLink[];
  location: ReturnType<typeof useLocation>;
  closeMobileMenu: () => void;
  handleLogout: () => void;
  isLoggingOut: boolean;
}) => (
  <>
    <div className="flex h-[78px] shrink-0 items-center px-4 border-b border-[#F2EEEA]">
      <Link
        to="/"
        className="flex w-full items-center justify-between rounded-md px-2 py-2 hover:bg-[#F8F7F5] transition-colors"
      >
        <div className="flex items-center gap-3">
          <img src="/images/resu-logo.svg" alt="" className="h-8 w-auto" />
          <span className="font-serif text-[18px] tracking-[0.22em]" style={{ color: "var(--color-primary)" }}>
            {APP_NAME}
          </span>
        </div>
        <ChevronsUpDown className="h-4 w-4 text-[#84796B]" />
      </Link>
    </div>

    <div className="flex flex-1 flex-col overflow-y-auto px-2 pt-3 pb-3">
      <nav className="flex-1 space-y-1">
        {navLinks.map(({ label, to, icon: Icon }) => {
          const isActive = location.pathname.startsWith(to) && to !== "/";
          return (
            <Link
              key={to}
              to={to}
              onClick={closeMobileMenu}
              className="group flex items-center rounded px-2 py-1.5 text-[14px] transition-colors"
              style={{
                backgroundColor: isActive ? "var(--color-primary)" : "transparent",
                color: isActive ? "#FFFFFF" : "#84796B",
              }}
            >
              <Icon
                className="mr-2 h-[16px] w-[16px] shrink-0"
                style={{
                  color: isActive ? "#FFFFFF" : "#84796B",
                }}
                aria-hidden="true"
              />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>

    <div className="p-2.5 bg-[#F8F7F5]">
      <button
        onClick={handleLogout}
        disabled={isLoggingOut}
        className="group flex w-full items-center justify-between rounded px-4 py-1.5 text-[14px] transition-colors hover:bg-red-50"
        style={{ color: "#C56F5F" }}
      >
        <span>{isLoggingOut ? "Logging out..." : "Logout"}</span>
        <LogOut className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
      </button>
    </div>
  </>
);

/**
 * DashboardLayout — authenticated application shell perfectly matching Figma.
 */
export function DashboardLayout() {
  const { user, logout, isLoggingOut } = useAuthContext();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const navLinks = user ? getDashboardNavigation(user) : [];

  const handleLogout = () => {
    void logout();
  };

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <div className="flex min-h-screen bg-[#F9F8F6]">
      {/* ─── Mobile Header ─── */}
      <header className="fixed top-0 z-40 flex h-16 w-full items-center justify-between border-b border-[#F2EEEA] bg-[#E9DED6]/95 px-4 lg:hidden backdrop-blur-sm">
        <Link to="/" className="flex shrink-0 items-center gap-3">
          <img src="/images/resu-logo.svg" alt="" className="h-7 w-auto" />
          <span className="font-serif text-[16px] tracking-[0.22em]" style={{ color: "var(--color-primary)" }}>
            {APP_NAME}
          </span>
        </Link>
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="p-2 -mr-2 rounded-md text-[#322D26]"
          aria-label="Open mobile menu"
        >
          <Menu className="h-6 w-6" />
        </button>
      </header>

      {/* ─── Mobile Sidebar ─── */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/20 backdrop-blur-sm transition-opacity"
            onClick={closeMobileMenu}
            aria-hidden="true"
          />
          <div className="relative flex w-[280px] max-w-xs flex-1 flex-col bg-[#E9DED6] shadow-xl">
            <div className="absolute right-0 top-0 -mr-12 pt-2">
              <button
                type="button"
                className="ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/10"
                onClick={closeMobileMenu}
              >
                <span className="sr-only">Close sidebar</span>
                <X className="h-6 w-6 text-white" aria-hidden="true" />
              </button>
            </div>
            <SidebarContent
              navLinks={navLinks}
              location={location}
              closeMobileMenu={closeMobileMenu}
              handleLogout={handleLogout}
              isLoggingOut={isLoggingOut}
            />
          </div>
        </div>
      )}

      {/* ─── Desktop Sidebar ─── */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-[280px] lg:flex-col">
        <div className="flex min-h-0 flex-1 flex-col border-r border-[#F2EEEA] bg-[#E9DED6]">
          <SidebarContent
            navLinks={navLinks}
            location={location}
            closeMobileMenu={closeMobileMenu}
            handleLogout={handleLogout}
            isLoggingOut={isLoggingOut}
          />
        </div>
      </div>

      {/* ─── Main Content Area ─── */}
      <main className="flex flex-1 flex-col lg:pl-[280px]">
        <div className="flex-1 pt-16 lg:pt-0">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
