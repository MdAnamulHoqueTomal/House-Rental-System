import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMyNotifications, markNotificationRead } from "../../models/api/notification.api";
import { queryKeys } from "../../models/query-keys";

/** Owns recipient-scoped notification loading and read-state transitions. */
export function useNotificationsController() {
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: queryKeys.notifications.mine(),
    queryFn: ({ signal }) => getMyNotifications(signal),
  });
  const readNotification = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
  });

  return { notifications, readNotification };
}
