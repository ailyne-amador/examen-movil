import { randomUUID } from "node:crypto";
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
      email: `events-${randomUUID()}@example.test`,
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
  await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
  testUserIds.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("eventos", () => {
  it("crea con PUT una sola vez, reemplaza sin cambiar createdAt y aísla los eventos por usuario", async () => {
    const owner = await createUser();
    const other = await createUser();
    const id = randomUUID();
    const initial = {
      title: "  Charla  ",
      description: "Detalle",
      createdAt: "2099-01-01T00:00:00Z",
      userId: other.id,
    };

    const created = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send(initial);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      id,
      title: "Charla",
      description: "Detalle",
      address: null,
      latitude: null,
      longitude: null,
      placeId: null,
    });
    expect(created.body).not.toHaveProperty("userId");
    expect(new Date(created.body.createdAt).getUTCFullYear()).toBeLessThan(2099);

    const repeated = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send(initial);
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual(created.body);

    const replaced = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Actualizada", description: "", createdAt: "2020-01-01T00:00:00Z", userId: other.id });
    expect(replaced.status).toBe(200);
    expect(replaced.body.title).toBe("Actualizada");
    expect(replaced.body.description).toBeNull();
    expect(replaced.body.createdAt).toBe(created.body.createdAt);

    const olderId = randomUUID();
    const older = await request(app)
      .put(`/events/${olderId}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Anterior", createdAt: "2020-01-01T00:00:00Z" });
    expect(older.status).toBe(201);

    const ownerList = await request(app)
      .get("/events")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.map((event: { id: string }) => event.id)).toEqual([id, olderId]);

    const otherList = await request(app)
      .get("/events")
      .set("Authorization", `Bearer ${other.token}`);
    expect(otherList.body).toEqual([]);
    expect(
      (await request(app)
        .get(`/events/${id}`)
        .set("Authorization", `Bearer ${other.token}`)).status,
    ).toBe(404);
    expect(
      (await request(app)
        .put(`/events/${id}`)
        .set("Authorization", `Bearer ${other.token}`)
        .send({ title: "No autorizado" })).status,
    ).toBe(404);
    expect(
      (await request(app)
        .patch(`/events/${id}`)
        .set("Authorization", `Bearer ${other.token}`)
        .send({ title: "No autorizado" })).status,
    ).toBe(404);
    expect(
      (await request(app)
        .delete(`/events/${id}`)
        .set("Authorization", `Bearer ${other.token}`)).status,
    ).toBe(404);
    const stillOwned = await request(app)
      .get(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(stillOwned.body.title).toBe("Actualizada");
  });

  it("valida ids y actualizaciones parciales de dirección, y permite borrar solo al propietario", async () => {
    const owner = await createUser();
    const other = await createUser();
    const id = randomUUID();

    const malformedId = await request(app)
      .get("/events/not-a-uuid")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(malformedId.status).toBe(404);

    const missingTitle = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body.error.fields).toHaveProperty("title");

    const partialAddress = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Evento", address: "Santiago" });
    expect(partialAddress.status).toBe(400);
    expect(partialAddress.body.error.fields).toHaveProperty("latitude");

    const created = await request(app)
      .put(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        title: "Evento",
        address: "Santiago, Chile",
        latitude: -33.4,
        longitude: -70.6,
        placeId: "geo-place",
      });
    expect(created.status).toBe(201);

    const partialPatch = await request(app)
      .patch(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ address: null });
    expect(partialPatch.status).toBe(400);

    const invalidCoordinates = await request(app)
      .patch(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ address: "Santiago", latitude: 91, longitude: -70, placeId: "geo-place" });
    expect(invalidCoordinates.status).toBe(400);

    const cleared = await request(app)
      .patch(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        title: "Actualizado",
        description: "",
        address: null,
        latitude: null,
        longitude: null,
        placeId: null,
      });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({
      title: "Actualizado",
      description: null,
      address: null,
      latitude: null,
      longitude: null,
      placeId: null,
    });

    const otherDelete = await request(app)
      .delete(`/events/${id}`)
      .set("Authorization", `Bearer ${other.token}`);
    expect(otherDelete.status).toBe(404);
    const deleted = await request(app)
      .delete(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(204);
    const missing = await request(app)
      .get(`/events/${id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(missing.status).toBe(404);
  });
});
