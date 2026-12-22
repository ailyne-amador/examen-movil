import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { SignJWT } from "jose";
import { Prisma } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../middlewares/error-handler.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { z } from "zod";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).max(128),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$ZHVtbXktc2FsdC12YWx1ZS0xNg$bvWlpY+/HBk4yLc8kA7tBd2/j32CCoUktUEVM5cyDNk";
const jwtSecret = new TextEncoder().encode(env.jwtSecret);

function parseCredentials(body: unknown): z.infer<typeof credentialsSchema> {
  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "email") {
        fields.email = ["Ingresa un correo válido de hasta 254 caracteres."];
      } else if (field === "password") {
        fields.password = ["La contraseña debe tener entre 8 y 128 caracteres."];
      }
    }
    if (Object.keys(fields).length === 0) {
      fields.email = ["Ingresa un correo válido de hasta 254 caracteres."];
      fields.password = ["La contraseña debe tener entre 8 y 128 caracteres."];
    }
    throw new ApiError(400, "VALIDATION_ERROR", "Revisa los campos indicados.", fields);
  }
  return parsed.data;
}

function parseRefreshToken(body: unknown): string {
  const parsed = refreshTokenSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Revisa los campos indicados.", {
      refreshToken: ["El token de actualización es obligatorio."],
    });
  }
  return parsed.data.refreshToken;
}

function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// shortcut: per-process counters, switch to a shared store before running multiple API instances.
const rateLimitOptions: Parameters<typeof rateLimit>[0] = {
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, _response, next) =>
    next(
      new ApiError(
        429,
        "RATE_LIMITED",
        "Demasiados intentos. Inténtalo más tarde.",
      ),
    ),
};

async function createAccessToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(jwtSecret);
}

export const authRouter = Router();

const registerLimiter = rateLimit(rateLimitOptions);
const loginLimiter = rateLimit(rateLimitOptions);

authRouter.post("/register", registerLimiter, async (request, response) => {
  const { email, password } = parseCredentials(request.body);
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingUser) {
    throw new ApiError(409, "EMAIL_ALREADY_REGISTERED", "El correo ya está registrado.");
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  let user;
  try {
    user = await prisma.user.create({
      data: { email, passwordHash },
      select: { id: true, email: true },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ApiError(409, "EMAIL_ALREADY_REGISTERED", "El correo ya está registrado.");
    }
    throw error;
  }

  response.status(201).json(user);
});

authRouter.post("/login", loginLimiter, async (request, response) => {
  const { email, password } = parseCredentials(request.body);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true },
  });
  const passwordMatches = await argon2.verify(
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    password,
  );
  if (!user || !passwordMatches) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Correo o contraseña incorrectos.");
  }

  const refreshToken = randomBytes(32).toString("base64url");
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
    },
  });

  response.status(200).json({
    accessToken: await createAccessToken(user.id),
    refreshToken,
  });
});

authRouter.post("/refresh", async (request, response) => {
  const refreshToken = parseRefreshToken(request.body);
  const session = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { userId: true, revokedAt: true },
  });
  if (!session || session.revokedAt) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Token de actualización inválido.");
  }

  response.status(200).json({
    accessToken: await createAccessToken(session.userId),
  });
});

authRouter.post("/logout", async (request, response) => {
  const refreshToken = parseRefreshToken(request.body);
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
  response.status(204).end();
});

authRouter.get("/me", requireAuth, async (request, response) => {
  const user = await prisma.user.findUnique({
    where: { id: request.userId! },
    select: { id: true, email: true },
  });
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "No autorizado.");
  }
  response.status(200).json(user);
});
