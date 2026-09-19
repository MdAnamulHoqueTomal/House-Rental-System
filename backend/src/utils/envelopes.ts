import type { ErrorEnvelopeDto, ResponseMetaDto, SuccessEnvelopeDto, ValidationDetailDto } from "@rental/contracts";

export function successEnvelope<TData>(data: TData, meta?: ResponseMetaDto): SuccessEnvelopeDto<TData> {
  return meta ? { data, meta } : { data };
}

export function errorEnvelope(
  code: string,
  message: string,
  requestId: string,
  details: ValidationDetailDto[] = [],
): ErrorEnvelopeDto {
  return {
    error: {
      code,
      details,
      message,
      requestId,
    },
  };
}
