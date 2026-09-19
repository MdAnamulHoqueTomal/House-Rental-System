/**
 * Application router configuration.
 *
 * Route structure:
 * RootLayout (AuthContext provider — must be inside router for useNavigate)
 * ├── / ............................  HomePage (public)
 * ├── /login .......................  LoginPage (public)
 * ├── /register ....................  RegisterPage (public)
 * ├── (ProtectedRoute) ─────────────  Requires authentication
 * │   └── (AppLayout) ──────────────  Authenticated shell with nav
 * │       └── /dashboard ...........  Placeholder (Phase 5+)
 * └── * ............................  NotFoundPage
 *
 * The backend is the authoritative access control layer.
 * Frontend route guards provide UX-level protection only.
 */

import { Suspense, type ComponentType, type LazyExoticComponent } from "react";
import { createBrowserRouter } from "react-router-dom";

import { RootLayout } from "./RootLayout";
import { DashboardLayout } from "../views/layouts/DashboardLayout";
import { GuestRoute } from "../routes/GuestRoute";
import { ProtectedRoute } from "../routes/ProtectedRoute";
import { RoleRoute } from "../routes/RoleRoute";
import { PermissionRoute } from "../routes/PermissionRoute";
import { LoadingIndicator } from "../views/components/shared/AsyncFeedback";
import { RouteErrorPage } from "../views/pages/RouteErrorPage";
import {
  AcceptAdminInvitationPage,
  AdminManagementPage,
  AgentManagementPage,
  ForgotPasswordPage,
  HomePage,
  LoginPage,
  MyDealsPage,
  MyVisitsPage,
  NotificationsPage,
  NotFoundPage,
  OverviewPage,
  OwnerPropertiesPage,
  PaymentResultPage,
  PropertyReviewPage,
  PropertyModerationPage,
  PropertySearchPage,
  ProfilePage,
  PublicPropertyDetailPage,
  RegisterPage,
  ResetPasswordPage,
  SuperAdminAnalyticsPage,
  SuperAdminReportsPage,
  VerificationPage,
  VerificationReviewPage,
  StaffVisitsPage,
  VerifyEmailPage,
} from "./lazy-route-pages";

function routeElement(Component: LazyExoticComponent<ComponentType>) {
  return (
    <Suspense fallback={<LoadingIndicator label="Preparing this page…" />}>
      <Component />
    </Suspense>
  );
}

export const router = createBrowserRouter([
  {
    // RootLayout wraps everything — initialises auth context inside the router
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      // ── Public routes ────────────────────────────────────────────────────
      {
        path: "/",
        element: routeElement(HomePage),
      },
      { path: "/properties", element: routeElement(PropertySearchPage) },
      { path: "/properties/:propertyId", element: routeElement(PublicPropertyDetailPage) },
      { path: "/accept-admin-invitation", element: routeElement(AcceptAdminInvitationPage) },
      // ── Guest routes (Auth pages) ────────────────────────────────────────
      {
        element: <GuestRoute />,
        children: [
          {
            path: "/login",
            element: routeElement(LoginPage),
          },
          {
            path: "/register",
            element: routeElement(RegisterPage),
          },
          {
            path: "/forgot-password",
            element: routeElement(ForgotPasswordPage),
          },
          {
            path: "/reset-password",
            element: routeElement(ResetPasswordPage),
          },
          {
            path: "/verify-email",
            element: routeElement(VerifyEmailPage),
          },
        ],
      },

      // ── Authenticated routes ─────────────────────────────────────────────
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <DashboardLayout />,
            children: [
              {
                path: "/dashboard",
                element: routeElement(OverviewPage),
              },
              {
                path: "/notifications",
                element: routeElement(NotificationsPage),
              },
              {
                path: "/profile",
                element: routeElement(ProfilePage),
              },
              {
                path: "/my-properties",
                element: <RoleRoute roles={["HOUSE_OWNER"]}>{routeElement(OwnerPropertiesPage)}</RoleRoute>,
              },
              {
                path: "/verification",
                element: <RoleRoute roles={["HOUSE_OWNER", "CLIENT"]}>{routeElement(VerificationPage)}</RoleRoute>,
              },
              {
                path: "/my-visits",
                element: <RoleRoute roles={["HOUSE_OWNER", "CLIENT"]}>{routeElement(MyVisitsPage)}</RoleRoute>,
              },
              {
                path: "/my-deals",
                element: <RoleRoute roles={["HOUSE_OWNER", "CLIENT"]}>{routeElement(MyDealsPage)}</RoleRoute>,
              },
              {
                path: "/payments/result",
                element: <RoleRoute roles={["HOUSE_OWNER", "CLIENT"]}>{routeElement(PaymentResultPage)}</RoleRoute>,
              },
              {
                path: "/admin/verification-queue",
                element: (
                  <RoleRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                    <PermissionRoute permission="USER_VERIFICATION">
                      {routeElement(VerificationReviewPage)}
                    </PermissionRoute>
                  </RoleRoute>
                ),
              },
              {
                path: "/admin/analytics",
                element: <RoleRoute roles={["SUPER_ADMIN"]}>{routeElement(SuperAdminAnalyticsPage)}</RoleRoute>,
              },
              {
                path: "/admin/reports",
                element: <RoleRoute roles={["SUPER_ADMIN"]}>{routeElement(SuperAdminReportsPage)}</RoleRoute>,
              },
              {
                path: "/admin/manage-admins",
                element: <RoleRoute roles={["SUPER_ADMIN"]}>{routeElement(AdminManagementPage)}</RoleRoute>,
              },
              {
                path: "/admin/apartments",
                element: (
                  <RoleRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                    <PermissionRoute permission="LISTING_MANAGEMENT">
                      {routeElement(PropertyReviewPage)}
                    </PermissionRoute>
                  </RoleRoute>
                ),
              },
              {
                path: "/admin/property-moderation",
                element: (
                  <RoleRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                    <PermissionRoute permission="FRAUD_MODERATION">
                      {routeElement(PropertyModerationPage)}
                    </PermissionRoute>
                  </RoleRoute>
                ),
              },
              {
                path: "/admin/visits",
                element: (
                  <RoleRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                    <PermissionRoute permission={["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"]}>
                      {routeElement(StaffVisitsPage)}
                    </PermissionRoute>
                  </RoleRoute>
                ),
              },
              {
                path: "/admin/agents",
                element: (
                  <RoleRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                    <PermissionRoute permission="AGENT_MANAGEMENT">{routeElement(AgentManagementPage)}</PermissionRoute>
                  </RoleRoute>
                ),
              },
            ],
          },
        ],
      },

      // ── Fallback ─────────────────────────────────────────────────────────
      {
        path: "*",
        element: routeElement(NotFoundPage),
      },
    ],
  },
]);
