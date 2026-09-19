/**
 * Shared rent formatting utilities.
 *
 * All property rent surfaces must use formatRent() so the monthly wording is
 * consistent and localised throughout the application. Never use ad-hoc
 * "/mo", "Mo", or naked amount strings for rent display.
 */

const bdtFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

/**
 * Formats a rent amount stored in minor currency units (e.g. paisa) to a
 * human-readable "BDT X,XXX per month" string.
 *
 * @param amountMinor - Integer amount in the smallest currency unit.
 * @returns Formatted string, e.g. "BDT 68,000 per month".
 */
export function formatRent(amountMinor: number): string {
  return `${bdtFormatter.format(amountMinor / 100)} per month`;
}

/**
 * Formats the BDT amount only, without the "per month" suffix.
 * Use this only when the monthly context is already established by surrounding copy.
 *
 * @param amountMinor - Integer amount in the smallest currency unit.
 * @returns Formatted string, e.g. "BDT 68,000".
 */
export function formatRentAmount(amountMinor: number): string {
  return bdtFormatter.format(amountMinor / 100);
}
