import type { HealthResponseDto, VersionResponseDto } from "@rental/contracts";

import type { HealthSnapshot } from "../services/health.service.js";
import { successEnvelope } from "../utils/envelopes.js";

export function presentHealth(snapshot: HealthSnapshot): HealthResponseDto {
  return successEnvelope({
    application: snapshot.application,
    version: snapshot.version,
    service: snapshot.service,
    status: snapshot.status,
    timestamp: snapshot.timestamp.toISOString(),
  });
}

export function presentVersion(snapshot: { application: "Rental Platform"; version: "v1" }): VersionResponseDto {
  return successEnvelope(snapshot);
}
