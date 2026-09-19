import type { ValidationDetailDto } from "@rental/contracts";

export class HttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ValidationDetailDto[];
  public readonly expose: boolean;

  public constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: ValidationDetailDto[]; expose?: boolean } = {},
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = options.details ?? [];
    this.expose = options.expose ?? status < 500;
  }
}
