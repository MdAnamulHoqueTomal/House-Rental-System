import { lazy } from "react";

/** Lazy landing-page module. */
export const HomePage = lazy(() => import("../views/pages/HomePage").then((module) => ({ default: module.HomePage })));
/** Lazy login-page module. */
export const LoginPage = lazy(() =>
  import("../views/pages/LoginPage").then((module) => ({ default: module.LoginPage })),
);
/** Lazy not-found-page module. */
export const NotFoundPage = lazy(() =>
  import("../views/pages/NotFoundPage").then((module) => ({ default: module.NotFoundPage })),
);
/** Lazy registration-page module. */
export const RegisterPage = lazy(() =>
  import("../views/pages/RegisterPage").then((module) => ({ default: module.RegisterPage })),
);
/** Lazy password-recovery-page module. */
export const ForgotPasswordPage = lazy(() =>
  import("../views/pages/ForgotPasswordPage").then((module) => ({ default: module.ForgotPasswordPage })),
);
/** Lazy password-reset-page module. */
export const ResetPasswordPage = lazy(() =>
  import("../views/pages/ResetPasswordPage").then((module) => ({ default: module.ResetPasswordPage })),
);
/** Lazy authenticated-overview-page module. */
export const OverviewPage = lazy(() =>
  import("../views/pages/OverviewPage").then((module) => ({ default: module.OverviewPage })),
);
/** Lazy email-verification-page module. */
export const VerifyEmailPage = lazy(() =>
  import("../views/pages/VerifyEmailPage").then((module) => ({ default: module.VerifyEmailPage })),
);
/** Lazy public-property-search-page module. */
export const PropertySearchPage = lazy(() =>
  import("../views/pages/PropertySearchPage").then((module) => ({ default: module.PropertySearchPage })),
);
/** Lazy public-property-detail-page module. */
export const PublicPropertyDetailPage = lazy(() =>
  import("../views/pages/PublicPropertyDetailPage").then((module) => ({ default: module.PublicPropertyDetailPage })),
);
/** Lazy Owner-property-workspace-page module. */
export const OwnerPropertiesPage = lazy(() =>
  import("../views/pages/OwnerPropertiesPage").then((module) => ({ default: module.OwnerPropertiesPage })),
);
/** Lazy property-review-page module. */
export const PropertyReviewPage = lazy(() =>
  import("../views/pages/PropertyReviewPage").then((module) => ({ default: module.PropertyReviewPage })),
);
/** Lazy permission-scoped property safety moderation page. */
export const PropertyModerationPage = lazy(() =>
  import("../views/pages/PropertyModerationPage").then((module) => ({ default: module.PropertyModerationPage })),
);
/** Lazy verification-submission-page module. */
export const VerificationPage = lazy(() =>
  import("../views/pages/VerificationPage").then((module) => ({ default: module.VerificationPage })),
);
/** Lazy verification-review-page module. */
export const VerificationReviewPage = lazy(() =>
  import("../views/pages/VerificationReviewPage").then((module) => ({ default: module.VerificationReviewPage })),
);
/** Lazy Super Admin platform-analytics-page module. */
export const SuperAdminAnalyticsPage = lazy(() =>
  import("../views/pages/SuperAdminAnalyticsPage").then((module) => ({ default: module.SuperAdminAnalyticsPage })),
);
/** Lazy Super Admin reports-and-export-page module. */
export const SuperAdminReportsPage = lazy(() =>
  import("../views/pages/SuperAdminReportsPage").then((module) => ({ default: module.SuperAdminReportsPage })),
);
/** Lazy participant visit-history page module. */
export const MyVisitsPage = lazy(() =>
  import("../views/pages/MyVisitsPage").then((module) => ({ default: module.MyVisitsPage })),
);
/** Lazy participant Deal-progress page module. */
export const MyDealsPage = lazy(() =>
  import("../views/pages/MyDealsPage").then((module) => ({ default: module.MyDealsPage })),
);
/** Lazy SSLCommerz redirect-landing page module. */
export const PaymentResultPage = lazy(() =>
  import("../views/pages/PaymentResultPage").then((module) => ({ default: module.PaymentResultPage })),
);
/** Lazy permission-scoped staff visit-operations page module. */
export const StaffVisitsPage = lazy(() =>
  import("../views/pages/StaffVisitsPage").then((module) => ({ default: module.StaffVisitsPage })),
);
/** Lazy recipient-scoped notification page module. */
export const NotificationsPage = lazy(() =>
  import("../views/pages/NotificationsPage").then((module) => ({ default: module.NotificationsPage })),
);
/** Lazy safe authenticated profile page module. */
export const ProfilePage = lazy(() =>
  import("../views/pages/ProfilePage").then((module) => ({ default: module.ProfilePage })),
);
/** Lazy Super Admin account-management page module. */
export const AdminManagementPage = lazy(() =>
  import("../views/pages/AdminManagementPage").then((module) => ({ default: module.AdminManagementPage })),
);
/** Lazy permission-scoped Agent-directory page module. */
export const AgentManagementPage = lazy(() =>
  import("../views/pages/AgentManagementPage").then((module) => ({ default: module.AgentManagementPage })),
);
/** Lazy one-time Admin invitation acceptance page module. */
export const AcceptAdminInvitationPage = lazy(() =>
  import("../views/pages/AcceptAdminInvitationPage").then((module) => ({
    default: module.AcceptAdminInvitationPage,
  })),
);
