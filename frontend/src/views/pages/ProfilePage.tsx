import {
  BadgeCheck,
  CalendarDays,
  Mail,
  Pencil,
  Phone,
  Save,
  ShieldCheck,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";

import { usePhoneNumberController } from "../../controllers/auth/use-phone-number-controller";
import { useProfileController } from "../../controllers/auth/use-profile-controller";
import { useAuthContext } from "../../app/AuthContext";

const dateFormatter = new Intl.DateTimeFormat("en-BD", { dateStyle: "long" });

/** Profile page with read-only identity data and self-service display name editing (PCR-08). */
export function ProfilePage() {
  const { user } = useAuthContext();
  const {
    register,
    onSubmit,
    errors,
    isPending,
    isEditing,
    startEditing,
    cancelEditing,
    successMessage,
    errorMessage,
  } = useProfileController();
  const phone = usePhoneNumberController();
  if (!user) return null;

  const isParticipant = user.role === "CLIENT" || user.role === "HOUSE_OWNER";

  return (
    <main className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Account identity</p>
        <div className="mt-3 border-b border-[var(--color-border)] pb-7">
          <h1 className="font-serif text-5xl">Profile</h1>
          <p className="mt-3 text-[var(--color-text-subtle)]">
            Your current platform identity, verification, and access status.
          </p>
        </div>

        {/* Display name editor — PCR-08 */}
        <section
          className="mt-8 border border-[var(--color-border)] bg-[var(--color-surface)] p-7"
          aria-labelledby="edit-name-heading"
        >
          <div className="flex items-center gap-3">
            <Pencil size={18} aria-hidden="true" className="text-[var(--color-accent)]" />
            <h2 id="edit-name-heading" className="font-serif text-2xl">
              Display name
            </h2>
          </div>
          <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
            Update the name other platform users see. Email and role changes require account support.
          </p>
          {isEditing ? (
            <form onSubmit={onSubmit} className="mt-6" noValidate>
              <label className="block text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
                Display name
                <input
                  {...register("displayName")}
                  id="profile-display-name"
                  type="text"
                  autoComplete="name"
                  minLength={2}
                  maxLength={120}
                  aria-describedby={errors.displayName ? "profile-name-error" : undefined}
                  aria-invalid={!!errors.displayName}
                  className="mt-2 block w-full max-w-md border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal"
                />
              </label>
              {errors.displayName && (
                <p id="profile-name-error" className="mt-2 text-sm text-[var(--color-error)]" role="alert">
                  {errors.displayName.message}
                </p>
              )}
              {errorMessage && (
                <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
                  {errorMessage}
                </p>
              )}
              {successMessage && (
                <p className="mt-3 text-sm text-[var(--color-success)]" role="status">
                  {successMessage}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-11 items-center gap-2 bg-[var(--color-primary)] px-5 text-sm text-white disabled:opacity-60"
                >
                  <Save size={16} aria-hidden="true" />
                  {isPending ? "Saving…" : "Save name"}
                </button>
                <button
                  type="button"
                  onClick={cancelEditing}
                  disabled={isPending}
                  className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-5 text-sm disabled:opacity-60"
                >
                  <X size={16} aria-hidden="true" /> Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-border)] pt-5">
              <p className="font-medium">{user.name}</p>
              <button
                type="button"
                onClick={startEditing}
                className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-5 text-sm"
              >
                <Pencil size={16} aria-hidden="true" /> Edit display name
              </button>
            </div>
          )}
          {!isEditing && successMessage ? (
            <p className="mt-3 text-sm text-[var(--color-success)]" role="status">
              {successMessage}
            </p>
          ) : null}
        </section>

        {isParticipant ? <PhoneNumberSection phone={phone} /> : null}

        <section className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.65fr)]">
          <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-7">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-primary)] text-white">
                <UserRound size={24} aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-serif text-3xl">{user.name}</h2>
                <p className="mt-1 text-sm uppercase tracking-[0.12em] text-[var(--color-accent)]">
                  {user.role.replaceAll("_", " ")}
                </p>
              </div>
            </div>
            <dl className="mt-8 grid gap-6 border-t border-[var(--color-border)] pt-7 sm:grid-cols-2">
              <ProfileField icon={Mail} label="Email" value={user.email} />
              <ProfileField icon={ShieldCheck} label="Account status" value={user.status} />
              <ProfileField
                icon={BadgeCheck}
                label="Email verification"
                value={user.emailVerifiedAt ? "VERIFIED" : "NOT VERIFIED"}
              />
              {isParticipant ? (
                <ProfileField icon={Phone} label="Phone number" value={user.phoneNumber ?? "NOT ADDED"} />
              ) : null}
              {isParticipant ? (
                <ProfileField
                  icon={BadgeCheck}
                  label="Identity verification"
                  value={user.verificationStatus ?? "NOT SUBMITTED"}
                />
              ) : null}
              <ProfileField
                icon={CalendarDays}
                label="Member since"
                value={dateFormatter.format(new Date(user.createdAt))}
              />
              <ProfileField
                icon={CalendarDays}
                label="Account updated"
                value={dateFormatter.format(new Date(user.updatedAt))}
              />
            </dl>
          </div>

          <aside className="border border-[var(--color-border)] bg-white p-7" aria-labelledby="access-heading">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">Authorization</p>
            <h2 id="access-heading" className="mt-2 font-serif text-2xl">
              Current access
            </h2>
            {user.role === "ADMIN" ? (
              user.permissions.length > 0 ? (
                <ul className="mt-6 flex flex-wrap gap-2" aria-label="Granted permissions">
                  {user.permissions.map((permission) => (
                    <li key={permission} className="border border-[var(--color-border)] px-3 py-2 text-xs">
                      {permission.replaceAll("_", " ")}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-5 text-sm leading-6 text-[var(--color-text-subtle)]">
                  No operational permissions are currently granted.
                </p>
              )
            ) : (
              <p className="mt-5 text-sm leading-6 text-[var(--color-text-subtle)]">
                {user.role === "SUPER_ADMIN"
                  ? "Platform authority is limited to this single Super Admin account, and every privileged change is audited."
                  : "Your account uses participant-scoped access. Private records remain visible only to authorized users."}
              </p>
            )}
          </aside>
        </section>
      </div>
    </main>
  );
}

type PhoneState = "NOT ADDED" | "AWAITING VERIFICATION" | "VERIFIED";

function phoneState(user: { phoneNumber: string | null; phoneVerifiedAt: string | null }): PhoneState {
  if (!user.phoneNumber) return "NOT ADDED";
  return user.phoneVerifiedAt ? "VERIFIED" : "AWAITING VERIFICATION";
}

/**
 * Phone number for Clients and House Owners.
 *
 * Staff confirm the number when they approve the identity verification, so it is required before documents can be
 * submitted, and changing it on an approved account means verifying again.
 */
function PhoneNumberSection({ phone }: { phone: ReturnType<typeof usePhoneNumberController> }) {
  const { user, register, onSubmit, errors, isPending, isEditing, requiresReverification } = phone;
  if (!user) return null;
  const state = phoneState(user);

  return (
    <section
      className="mt-6 border border-[var(--color-border)] bg-[var(--color-surface)] p-7"
      aria-labelledby="phone-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Phone size={18} aria-hidden="true" className="text-[var(--color-accent)]" />
          <h2 id="phone-heading" className="font-serif text-2xl">
            Phone number
          </h2>
        </div>
        <span
          className={`border px-3 py-1 text-xs uppercase tracking-[0.12em] ${
            state === "VERIFIED"
              ? "border-[var(--color-success)] text-[var(--color-success)]"
              : "border-[var(--color-border)] text-[var(--color-text-subtle)]"
          }`}
        >
          {state}
        </span>
      </div>
      <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
        Required for identity verification. Staff confirm this number when they review your documents, and it is shown
        only to you and the reviewer.
      </p>

      {state === "NOT ADDED" ? (
        <p className="mt-4 border-l-2 border-[var(--color-accent)] pl-3 text-sm" role="note">
          Add your phone number first — you cannot submit identity verification documents without it.
        </p>
      ) : null}
      {state === "AWAITING VERIFICATION" ? (
        <p className="mt-4 text-sm text-[var(--color-text-subtle)]">
          Not verified yet.{" "}
          <Link to="/verification" className="underline">
            Go to identity verification
          </Link>{" "}
          so staff can confirm it.
        </p>
      ) : null}

      {isEditing ? (
        <form onSubmit={onSubmit} className="mt-6" noValidate>
          <label className="block text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
            Phone number
            <input
              {...register("phoneNumber")}
              id="profile-phone-number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={32}
              placeholder="01712345678"
              aria-describedby={`phone-help${errors.phoneNumber ? " profile-phone-error" : ""}`}
              aria-invalid={!!errors.phoneNumber}
              className="mt-2 block w-full max-w-md border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal"
            />
          </label>
          <p id="phone-help" className="mt-2 text-xs text-[var(--color-text-subtle)]">
            A Bangladesh mobile number such as 01712345678, or an international number starting with +.
          </p>
          {errors.phoneNumber && (
            <p id="profile-phone-error" className="mt-2 text-sm text-[var(--color-error)]" role="alert">
              {errors.phoneNumber.message}
            </p>
          )}
          {requiresReverification ? (
            <p className="mt-3 border border-[var(--color-border)] p-3 text-sm" role="note">
              Your identity is currently verified. Changing your phone number means staff must verify your account
              again, and you will not be able to submit listings or request visits until they do.
            </p>
          ) : null}
          {phone.errorMessage && (
            <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
              {phone.errorMessage}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-11 items-center gap-2 bg-[var(--color-primary)] px-5 text-sm text-white disabled:opacity-60"
            >
              <Save size={16} aria-hidden="true" />
              {isPending ? "Saving…" : "Save phone number"}
            </button>
            <button
              type="button"
              onClick={phone.cancelEditing}
              disabled={isPending}
              className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-5 text-sm disabled:opacity-60"
            >
              <X size={16} aria-hidden="true" /> Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-border)] pt-5">
          <p className="font-medium">{user.phoneNumber ?? "No phone number yet"}</p>
          <button
            type="button"
            onClick={phone.startEditing}
            className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-5 text-sm"
          >
            <Pencil size={16} aria-hidden="true" /> {user.phoneNumber ? "Change phone number" : "Add phone number"}
          </button>
        </div>
      )}
      {!isEditing && phone.successMessage ? (
        <p className="mt-3 text-sm text-[var(--color-success)]" role="status">
          {phone.successMessage}
        </p>
      ) : null}
    </section>
  );
}

function ProfileField({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">
        <Icon size={14} aria-hidden="true" /> {label}
      </dt>
      <dd className="mt-2 break-words font-medium">{value.replaceAll("_", " ")}</dd>
    </div>
  );
}
