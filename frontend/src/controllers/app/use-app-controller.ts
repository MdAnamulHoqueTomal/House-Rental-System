import { getAppIdentity } from "../../models/app/app.model";

export function useAppController() {
  return getAppIdentity();
}
