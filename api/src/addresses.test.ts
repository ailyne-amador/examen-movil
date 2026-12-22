import { randomUUID } from "node:crypto";
import { jest } from "@jest/globals";
import request from "supertest";
import { SignJWT } from "jose";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

const testUserIds: string[] = [];
const jwtSecret = new TextEncoder().encode(env.jwtSecret);

async function createUser(): Promise<{ id: string; token: string }> {
  const user = await prisma.user.create({
    data: {
      email: `addresses-${randomUUID()}@example.test`,
      passwordHash: "test-only-hash",
    },
    select: { id: true },
  });
  testUserIds.push(user.id);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("1m")
    .sign(jwtSecret);
  return { id: user.id, token };
}

afterEach(async () => {
  jest.restoreAllMocks();
  await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
  testUserIds.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("autocompletado de direcciones", () => {
  it("traduce q y devuelve solo los campos públicos de Geoapify", async () => {
    const user = await createUser();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              formatted: "Santiago, Chile",
              lat: -33.4,
              lon: -70.6,
              place_id: "geo-place",
              name: "Dato que no se debe devolver",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const response = await request(app)
      .get("/addresses/autocomplete")
      .query({ q: "  Santiago  " })
      .set("Authorization", `Bearer ${user.token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        address: "Santiago, Chile",
        latitude: -33.4,
        longitude: -70.6,
        placeId: "geo-place",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const upstreamUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(upstreamUrl.origin + upstreamUrl.pathname).toBe(
      "https://api.geoapify.com/v1/geocode/autocomplete",
    );
    expect(upstreamUrl.searchParams.get("text")).toBe("Santiago");
    expect(upstreamUrl.searchParams.get("lang")).toBe("es");
    expect(upstreamUrl.searchParams.get("limit")).toBe("5");
    expect(upstreamUrl.searchParams.get("format")).toBe("json");
    expect(upstreamUrl.searchParams.get("bias")).toBe("countrycode:cl");
    expect(upstreamUrl.searchParams.get("apiKey")).toBeTruthy();
  });

  it("rechaza búsquedas menores de 3 o mayores de 200 caracteres", async () => {
    const user = await createUser();
    const shortQuery = await request(app)
      .get("/addresses/autocomplete")
      .query({ q: "ab" })
      .set("Authorization", `Bearer ${user.token}`);
    const longQuery = await request(app)
      .get("/addresses/autocomplete")
      .query({ q: "a".repeat(201) })
      .set("Authorization", `Bearer ${user.token}`);

    expect(shortQuery.status).toBe(400);
    expect(shortQuery.body.error.fields).toHaveProperty("q");
    expect(longQuery.status).toBe(400);
    expect(longQuery.body.error.fields).toHaveProperty("q");
  });

  it("oculta los errores y la respuesta inválida del proveedor", async () => {
    const user = await createUser();
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("private upstream details", { status: 401 }))
      .mockResolvedValueOnce(new Response("{", { status: 200 }));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request(app)
        .get("/addresses/autocomplete")
        .query({ q: "Santiago" })
        .set("Authorization", `Bearer ${user.token}`);
      expect(response.status).toBe(502);
      expect(JSON.stringify(response.body)).not.toContain("private upstream details");
    }
  });

  it("limita a 60 búsquedas por usuario y mantiene presupuestos separados", async () => {
    const user = await createUser();
    const other = await createUser();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    let lastResponse: request.Response | undefined;
    for (let attempt = 0; attempt < 61; attempt += 1) {
      lastResponse = await request(app)
        .get("/addresses/autocomplete")
        .query({ q: "abc" })
        .set("Authorization", `Bearer ${user.token}`);
    }
    expect(lastResponse?.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(60);

    const otherResponse = await request(app)
      .get("/addresses/autocomplete")
      .query({ q: "abc" })
      .set("Authorization", `Bearer ${other.token}`);
    expect(otherResponse.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(61);
  });
});
