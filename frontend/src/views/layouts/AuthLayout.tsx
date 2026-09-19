import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { APP_NAME } from "@rental/contracts";

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

/**
 * AuthLayout — Shared split-screen layout for all authentication pages.
 *
 * Implements the Figma design perfectly:
 * - Left side: Brand, Title, Subtitle, and Form on a #F9F8F6 background.
 * - Right side: Cover image (hidden on mobile).
 */
export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen">
      {/* ─── Left Column (Form) ─── */}
      <div
        className="flex w-full flex-col justify-center px-4 py-12 sm:px-6 lg:w-1/2 lg:px-20 xl:px-24"
        style={{ backgroundColor: "#F9F8F6" }}
      >
        <div className="mx-auto w-full max-w-sm lg:w-96">
          {/* Brand mark */}
          <div className="mb-12 flex flex-col items-center lg:items-start">
            <Link to="/" className="flex items-center gap-3" aria-label="Rental Platform home">
              <img src="/images/resu-logo.svg" alt="" className="h-10 w-auto" />
              <span className="font-serif text-2xl tracking-[0.22em]" style={{ color: "var(--color-primary)" }}>
                {APP_NAME}
              </span>
            </Link>
          </div>

          {/* Heading */}
          <div className="text-center lg:text-left mb-8">
            <h1
              className="font-serif text-3xl font-normal leading-tight tracking-tight sm:text-4xl"
              style={{ color: "var(--color-text)" }}
            >
              {title}
            </h1>
            <p className="mt-4 text-base" style={{ color: "var(--color-text-muted)" }}>
              {subtitle}
            </p>
          </div>

          {/* Form Content */}
          <div className="mt-8">{children}</div>
        </div>
      </div>

      {/* ─── Right Column (Image) ─── */}
      <div className="relative hidden lg:block lg:w-1/2">
        <img
          className="absolute inset-0 h-full w-full object-cover"
          src="/images/auth-cover-1200.jpg"
          alt="Premium property interior"
          width={1200}
          height={1350}
          decoding="async"
        />
      </div>
    </div>
  );
}
