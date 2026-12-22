import type { ErrorRequestHandler, RequestHandler } from "express";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const fallbackErrors: Record<number, { code: string; message: string }> = {
  400: { code: "VALIDATION_ERROR", message: "Solicitud no válida." },
  401: { code: "UNAUTHORIZED", message: "No autorizado." },
  403: { code: "FORBIDDEN", message: "Acceso denegado." },
  404: { code: "NOT_FOUND", message: "Recurso no encontrado." },
  409: { code: "CONFLICT", message: "Conflicto con el estado actual." },
  413: {
    code: "BODY_TOO_LARGE",
    message: "El cuerpo de la solicitud excede el límite permitido.",
  },
  429: { code: "RATE_LIMITED", message: "Demasiadas solicitudes." },
  502: { code: "UPSTREAM_ERROR", message: "El servicio externo no está disponible." },
};

function statusCode(error: unknown): number {
  if (typeof error !== "object" || error === null) return 500;

  const candidate = "status" in error ? error.status : "statusCode" in error ? error.statusCode : undefined;
  return typeof candidate === "number" && candidate >= 400 && candidate <= 599
    ? candidate
    : 500;
}

export const notFoundHandler: RequestHandler = (_request, _response, next) => {
  next(new ApiError(404, "NOT_FOUND", "Recurso no encontrado."));
};

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const status = error instanceof ApiError ? error.status : statusCode(error);
  const fallback = fallbackErrors[status] ?? {
    code: "INTERNAL_ERROR",
    message: "Error interno del servidor.",
  };
  const body =
    error instanceof ApiError
      ? { code: error.code, message: error.message, fields: error.fields }
      : { ...fallback, fields: {} };

  response.status(status).json({ error: body });
};
