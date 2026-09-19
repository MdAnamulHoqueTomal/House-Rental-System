import type { AdminPermission, PublicUserDto } from "@rental/contracts";
import {
  BarChart3,
  Briefcase,
  Bell,
  Building,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  LayoutDashboard,
  MapPin,
  Search,
  ShieldCheck,
  ShieldAlert,
  UserCog,
  UsersRound,
  UserRound,
} from "lucide-react";

export interface DashboardNavLink {
  label: string;
  to: string;
  icon: React.ElementType;
  permission?: AdminPermission | AdminPermission[];
}

/** Maps user roles to planned navigation with capability metadata on protected staff queues. */
const NAV_LINKS: Record<string, DashboardNavLink[]> = {
  HOUSE_OWNER: [
    { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    { label: "Notifications", to: "/notifications", icon: Bell },
    { label: "Profile", to: "/profile", icon: UserRound },
    { label: "My Properties", to: "/my-properties", icon: Building2 },
    { label: "Verification", to: "/verification", icon: UserCog },
    { label: "Property Visits", to: "/my-visits", icon: MapPin },
    { label: "My Deals", to: "/my-deals", icon: Briefcase },
  ],
  CLIENT: [
    { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    { label: "Notifications", to: "/notifications", icon: Bell },
    { label: "Profile", to: "/profile", icon: UserRound },
    { label: "Browse", to: "/properties", icon: Search },
    { label: "Verification", to: "/verification", icon: UserCog },
    { label: "My Visits", to: "/my-visits", icon: MapPin },
    { label: "My Deals", to: "/my-deals", icon: Briefcase },
  ],
  ADMIN: [
    { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    { label: "Notifications", to: "/notifications", icon: Bell },
    { label: "Profile", to: "/profile", icon: UserRound },
    {
      label: "Verification Queue",
      to: "/admin/verification-queue",
      icon: ShieldCheck,
      permission: "USER_VERIFICATION",
    },
    { label: "Property Review", to: "/admin/apartments", icon: Building, permission: "LISTING_MANAGEMENT" },
    {
      label: "Property Safety",
      to: "/admin/property-moderation",
      icon: ShieldAlert,
      permission: "FRAUD_MODERATION",
    },
    {
      label: "Visit Operations",
      to: "/admin/visits",
      icon: CalendarClock,
      permission: ["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"],
    },
    { label: "Agent Directory", to: "/admin/agents", icon: UsersRound, permission: "AGENT_MANAGEMENT" },
  ],
  SUPER_ADMIN: [
    { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    { label: "Notifications", to: "/notifications", icon: Bell },
    { label: "Profile", to: "/profile", icon: UserRound },
    {
      label: "Verification Queue",
      to: "/admin/verification-queue",
      icon: ShieldCheck,
      permission: "USER_VERIFICATION",
    },
    { label: "Manage Admins", to: "/admin/manage-admins", icon: UserCog },
    { label: "Analytics", to: "/admin/analytics", icon: BarChart3 },
    { label: "Reports", to: "/admin/reports", icon: FileSpreadsheet },
    { label: "Property Review", to: "/admin/apartments", icon: Building, permission: "LISTING_MANAGEMENT" },
    {
      label: "Property Safety",
      to: "/admin/property-moderation",
      icon: ShieldAlert,
      permission: "FRAUD_MODERATION",
    },
    {
      label: "Visit Operations",
      to: "/admin/visits",
      icon: CalendarClock,
      permission: ["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"],
    },
    { label: "Agent Directory", to: "/admin/agents", icon: UsersRound, permission: "AGENT_MANAGEMENT" },
  ],
};

/** Returns only staff queues granted by the current live capability summary. */
export function getDashboardNavigation(user: Pick<PublicUserDto, "role" | "permissions">): DashboardNavLink[] {
  return (NAV_LINKS[user.role] ?? []).filter(
    (link) =>
      user.role === "SUPER_ADMIN" ||
      !link.permission ||
      (Array.isArray(link.permission)
        ? link.permission.some((permission) => user.permissions.includes(permission))
        : user.permissions.includes(link.permission)),
  );
}
