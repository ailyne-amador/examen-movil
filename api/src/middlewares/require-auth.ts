import type { RequestHandler } from "express";
import { jwtVerify } from "jose";
import { env } from "../config/env.js";
import { ApiError } from "./error-handler.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

const jwtSecret = new TextEncoder().encode(env.jwtSecret);

export const requireAuth: RequestHandler = async (request, _response, next) => {
  const match = /^Bearer ([^\s]+)$/i.exec(request.get("authorization") ?? "");
  const token = match?.[1];
  if (!token) {
    next(new ApiError(401, "UNAUTHORIZED", "No autorizado."));
    return;
  }

  let userId: string;
  try {
    const { payload } = await jwtVerify(token, jwtSecret, {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "sub"],
    });
    if (typeof payload.sub !== "string") {
      throw new Error("El token no contiene un sujeto válido.");
    }
    userId = payload.sub;
  } catch {
    next(new ApiError(401, "UNAUTHORIZED", "No autorizado."));
    return;
  }

  request.userId = userId;
  next();
};
