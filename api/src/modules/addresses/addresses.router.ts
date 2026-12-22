import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";
import { ApiError } from "../../middlewares/error-handler.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { z } from "zod";

const querySchema = z.object({ q: z.string().trim().min(3).max(200) });
const geoapifyResponseSchema = z.object({
  results: z.array(
    z.object({
      formatted: z.string().min(1),
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      place_id: z.string().min(1),
    }),
  ),
});

// shortcut: in-process counters; use a shared store before running multiple API instances.
const autocompleteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (request) => request.userId!,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, _response, next) =>
    next(new ApiError(429, "RATE_LIMITED", "Demasiadas búsquedas. Inténtalo más tarde.")),
});

function upstreamError(): ApiError {
  return new ApiError(502, "GEOAPIFY_ERROR", "No se pudieron obtener sugerencias de direcciones.");
}

export const addressesRouter = Router();

addressesRouter.get("/autocomplete", requireAuth, autocompleteLimiter, async (request, response) => {
  const query = querySchema.safeParse(request.query);
  if (!query.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "La búsqueda debe tener entre 3 y 200 caracteres.", {
      q: ["La búsqueda debe tener entre 3 y 200 caracteres."],
    });
  }

  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.searchParams.set("text", query.data.q);
  url.searchParams.set("apiKey", env.geoapifyApiKey);
  url.searchParams.set("lang", "es");
  url.searchParams.set("limit", "5");
  url.searchParams.set("format", "json");
  url.searchParams.set("bias", "countrycode:cl");

  let upstream: Response;
  try {
    upstream = await fetch(url);
  } catch {
    throw upstreamError();
  }
  if (!upstream.ok) throw upstreamError();

  let data: unknown;
  try {
    data = await upstream.json();
  } catch {
    throw upstreamError();
  }
  const parsed = geoapifyResponseSchema.safeParse(data);
  if (!parsed.success) throw upstreamError();

  response.status(200).json(
    parsed.data.results.map(({ formatted, lat, lon, place_id }) => ({
      address: formatted,
      latitude: lat,
      longitude: lon,
      placeId: place_id,
    })),
  );
});
