import { APP_NAME } from "@rental/contracts";

export interface AppIdentity {
  name: typeof APP_NAME;
  architecture: "Separate frontend and backend · MVC enforced";
}

export function getAppIdentity(): AppIdentity {
  return {
    name: APP_NAME,
    architecture: "Separate frontend and backend · MVC enforced",
  };
}
