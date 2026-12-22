import { Router } from "express";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../middlewares/error-handler.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { z } from "zod";

const eventSelect = {
  id: true,
  title: true,
  description: true,
  address: true,
  latitude: true,
  longitude: true,
  placeId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EventSelect;

type EventRecord = Prisma.EventGetPayload<{ select: typeof eventSelect }>;
type EventValues = Pick<
  EventRecord,
  "title" | "description" | "address" | "latitude" | "longitude" | "placeId"
>;

const addressFields = ["address", "latitude", "longitude", "placeId"] as const;
const validationMessages: Record<string, string> = {
  title: "El título debe tener entre 1 y 120 caracteres.",
  description: "La descripción puede tener hasta 2000 caracteres.",
  address: "La dirección debe tener entre 1 y 500 caracteres y enviarse junto con sus coordenadas y placeId.",
  latitude: "La latitud debe estar entre -90 y 90 y enviarse junto con la dirección y placeId.",
  longitude: "La longitud debe estar entre -180 y 180 y enviarse junto con la dirección y placeId.",
  placeId: "El placeId debe tener entre 1 y 1000 caracteres y enviarse junto con la dirección y coordenadas.",
  createdAt: "createdAt debe ser una fecha y hora ISO 8601 válida.",
};

const titleSchema = z.string().trim().min(1).max(120);
const descriptionSchema = z.string().max(2000).nullable().optional();
const addressSchema = z.string().min(1).max(500).nullable().optional();
const latitudeSchema = z.number().min(-90).max(90).nullable().optional();
const longitudeSchema = z.number().min(-180).max(180).nullable().optional();
const placeIdSchema = z.string().min(1).max(1000).nullable().optional();

const putEventSchema = z.object({
  title: titleSchema,
  description: descriptionSchema,
  address: addressSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  placeId: placeIdSchema,
  createdAt: z.iso.datetime({ offset: true }).optional(),
});

const patchEventSchema = z.object({
  title: titleSchema.optional(),
  description: descriptionSchema,
  address: addressSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  placeId: placeIdSchema,
});

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const field = typeof issue.path[0] === "string" ? issue.path[0] : "body";
      (fields[field] ??= []).push(
        validationMessages[field] ?? "El cuerpo de la solicitud no es válido.",
      );
    }
    throw new ApiError(400, "VALIDATION_ERROR", "Revisa los campos indicados.", fields);
  }
  return parsed.data;
}

function validateAddressGroup(event: object): void {
  const supplied = addressFields.filter((field) => Object.hasOwn(event, field));
  if (supplied.length === 0) return;

  const values = event as Record<string, unknown>;
  const allPresent = supplied.length === addressFields.length;
  const allNull = addressFields.every((field) => values[field] === null);
  const allValues = addressFields.every(
    (field) => values[field] !== null && values[field] !== undefined,
  );
  if (allPresent && (allNull || allValues)) return;

  const message = "Envía dirección, latitud, longitud y placeId con valor, o los cuatro en null.";
  throw new ApiError(
    400,
    "VALIDATION_ERROR",
    "Revisa los campos indicados.",
    Object.fromEntries(addressFields.map((field) => [field, [message]])),
  );
}

function parseId(value: unknown): string {
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) {
    throw new ApiError(404, "NOT_FOUND", "Evento no encontrado.");
  }
  return parsed.data;
}


function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function notFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Evento no encontrado.");
}

async function replaceEvent(
  id: string,
  current: EventRecord,
  values: EventValues,
): Promise<EventRecord> {
  if (
    current.title === values.title &&
    current.description === values.description &&
    current.address === values.address &&
    current.latitude === values.latitude &&
    current.longitude === values.longitude &&
    current.placeId === values.placeId
  ) {
    return current;
  }
  try {
    return await prisma.event.update({ where: { id }, data: values, select: eventSelect });
  } catch (error) {
    if (isPrismaError(error, "P2025")) throw notFound();
    throw error;
  }
}

export const eventsRouter = Router();

eventsRouter.get("/", requireAuth, async (request, response) => {
  const events = await prisma.event.findMany({
    where: { userId: request.userId! },
    orderBy: { createdAt: "desc" },
    select: eventSelect,
  });
  response.status(200).json(events);
});

eventsRouter.put("/:id", requireAuth, async (request, response) => {
  const id = parseId(request.params.id);
  const body = parseBody(putEventSchema, request.body);
  validateAddressGroup(body);
  const userId = request.userId!;
  const values: EventValues = {
    title: body.title,
    description: body.description || null,
    address: body.address ?? null,
    latitude: body.latitude ?? null,
    longitude: body.longitude ?? null,
    placeId: body.placeId ?? null,
  };
  const current = await prisma.event.findFirst({
    where: { id, userId },
    select: eventSelect,
  });

  if (current) {
    response.status(200).json(await replaceEvent(id, current, values));
    return;
  }

  const now = new Date();
  const requestedCreatedAt = body.createdAt ? new Date(body.createdAt) : now;
  const createdAt = requestedCreatedAt > now ? now : requestedCreatedAt;
  try {
    const event = await prisma.event.create({
      data: { id, userId, ...values, createdAt },
      select: eventSelect,
    });
    response.status(201).json(event);
  } catch (error) {
    if (!isPrismaError(error, "P2002")) throw error;
    const racedEvent = await prisma.event.findFirst({
      where: { id, userId },
      select: eventSelect,
    });
    if (!racedEvent) throw notFound();
    response.status(200).json(await replaceEvent(id, racedEvent, values));
  }
});

eventsRouter.get("/:id", requireAuth, async (request, response) => {
  const id = parseId(request.params.id);
  const event = await prisma.event.findFirst({
    where: { id, userId: request.userId! },
    select: eventSelect,
  });
  if (!event) throw notFound();
  response.status(200).json(event);
});

eventsRouter.patch("/:id", requireAuth, async (request, response) => {
  const id = parseId(request.params.id);
  const body = parseBody(patchEventSchema, request.body);
  if (Object.keys(body).length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Indica al menos un campo para actualizar.", {
      body: ["Indica al menos un campo para actualizar."],
    });
  }
  validateAddressGroup(body);

  const userId = request.userId!;
  const current = await prisma.event.findFirst({
    where: { id, userId },
    select: eventSelect,
  });
  if (!current) throw notFound();

  const data: Prisma.EventUncheckedUpdateInput = {};
  if (body.title !== undefined) data.title = body.title;
  if (body.description !== undefined) data.description = body.description || null;
  if (Object.hasOwn(body, "address")) {
    data.address = body.address ?? null;
    data.latitude = body.latitude ?? null;
    data.longitude = body.longitude ?? null;
    data.placeId = body.placeId ?? null;
  }

  try {
    const event = await prisma.event.update({ where: { id }, data, select: eventSelect });
    response.status(200).json(event);
  } catch (error) {
    if (isPrismaError(error, "P2025")) throw notFound();
    throw error;
  }
});

eventsRouter.delete("/:id", requireAuth, async (request, response) => {
  const id = parseId(request.params.id);
  const result = await prisma.event.deleteMany({
    where: { id, userId: request.userId! },
  });
  if (result.count === 0) throw notFound();
  response.status(204).end();
});
