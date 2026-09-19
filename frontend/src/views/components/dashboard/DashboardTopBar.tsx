import { useAuthContext } from "../../../app/AuthContext";

export function DashboardTopBar() {
  const { user } = useAuthContext();

  return (
    <div className="flex flex-col items-start justify-between gap-4 border-b border-[#F2EEEA] px-6 py-4 sm:flex-row sm:items-center lg:px-[45px]">
      {/* Title */}
      <h1 className="w-full sm:w-[144px] shrink-0 font-serif text-[28px] leading-[1.2em] text-[#403B22]">Dashboard</h1>

      {/* User Profile Area */}
      {user ? (
        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden sm:flex flex-col items-end gap-1">
            <span className="text-[18px] text-[#322D26]">{user.name}</span>
            <span className="text-[14px] text-[#84796B]">{user.email}</span>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#403B22] text-white font-medium shadow-sm">
            {user.name.charAt(0).toUpperCase()}
          </div>
        </div>
      ) : null}
    </div>
  );
}
