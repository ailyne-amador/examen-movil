import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { jwtVerify, SignJWT } from "jose";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

const testEmails: string[] = [];
const password = "12345678";

function newEmail(): string {
  const email = `auth-${randomUUID()}@example.test`;
  testEmails.push(email);
  return email;
}

function errorFields(response: request.Response): Record<string, string[]> {
  return response.body.error.fields;
}

afterEach(async () => {
  await prisma.user.deleteMany({ where: { email: { in: testEmails } } });
  testEmails.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("autenticación", () => {
  it("normaliza el correo y guarda solo el hash Argon2id", async () => {
    const email = newEmail();
    const response = await request(app)
      .post("/auth/register")
      .send({ email: ` ${email.toUpperCase()} `, password });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(String), email });
    expect(response.body).not.toHaveProperty("passwordHash");

    const savedUser = await prisma.user.findUnique({ where: { email } });
    expect(savedUser?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(savedUser?.passwordHash).not.toBe(password);

    const duplicate = await request(app)
      .post("/auth/register")
      .send({ email, password });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("accepts a 128-character password", async () => {
    const response = await request(app)
      .post("/auth/register")
      .send({ email: newEmail(), password: "p".repeat(128) });

    expect(response.status).toBe(201);
  });

  it("returns field errors for invalid or oversized credentials", async () => {
    const invalid = await request(app)
      .post("/auth/register")
      .send({ email: "not-an-email", password: "short" });
    expect(invalid.status).toBe(400);
    expect(errorFields(invalid)).toEqual({
      email: ["Ingresa un correo válido de hasta 254 caracteres."],
      password: ["La contraseña debe tener entre 8 y 128 caracteres."],
    });

    const longEmail = await request(app)
      .post("/auth/register")
      .send({ email: `${"a".repeat(249)}@example.com`, password });
    expect(longEmail.status).toBe(400);
    expect(errorFields(longEmail)).toHaveProperty("email");

    const longPassword = await request(app)
      .post("/auth/login")
      .send({ email: newEmail(), password: "p".repeat(129) });
    expect(longPassword.status).toBe(400);
    expect(errorFields(longPassword)).toHaveProperty("password");
  });

  it("does not reveal whether a login email exists", async () => {
    const existingEmail = newEmail();
    await request(app)
      .post("/auth/register")
      .send({ email: existingEmail, password });

    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ email: existingEmail, password: "87654321" });
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: newEmail(), password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(wrongPassword.body.error).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Correo o contraseña incorrectos.",
      fields: {},
    });
  });

  it("issues a 15-minute HS256 access token and stores only the refresh-token hash", async () => {
    const email = newEmail();
    const registration = await request(app)
      .post("/auth/register")
      .send({ email, password });
    const login = await request(app)
      .post("/auth/login")
      .send({ email, password });

    expect(registration.status).toBe(201);
    expect(login.status).toBe(200);
    expect(Object.keys(login.body).sort()).toEqual(["accessToken", "refreshToken"]);

    const user = await prisma.user.findUnique({ where: { email } });
    const secret = new TextEncoder().encode(env.jwtSecret);
    const { payload, protectedHeader } = await jwtVerify(
      login.body.accessToken,
      secret,
      { algorithms: ["HS256"] },
    );
    expect(protectedHeader.alg).toBe("HS256");
    expect(payload.sub).toBe(user?.id);
    expect(payload.exp! - payload.iat!).toBe(15 * 60);

    const me = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ id: user?.id, email });

    const refreshToken = login.body.refreshToken as string;
    const refreshHash = createHash("sha256").update(refreshToken).digest("hex");
    const savedToken = await prisma.refreshToken.findUnique({
      where: { tokenHash: refreshHash },
    });
    expect(savedToken?.tokenHash).toBe(refreshHash);
    expect(savedToken?.tokenHash).not.toBe(refreshToken);

    const refreshed = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.accessToken).toBe("string");

    const logout = await request(app)
      .post("/auth/logout")
      .send({ refreshToken });
    expect(logout.status).toBe(204);
    const revoked = await prisma.refreshToken.findUnique({
      where: { tokenHash: refreshHash },
    });
    expect(revoked?.revokedAt).toBeInstanceOf(Date);

    const refreshAfterLogout = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  it("rejects missing, expired, altered, and alg:none access tokens", async () => {
    const missing = await request(app).get("/auth/me");
    expect(missing.status).toBe(401);

    const secret = new TextEncoder().encode(env.jwtSecret);
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(randomUUID())
      .setIssuedAt(now - 60)
      .setExpirationTime(now - 1)
      .sign(secret);
    const valid = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(randomUUID())
      .setIssuedAt(now)
      .setExpirationTime(now + 60)
      .sign(secret);
    const signatureStart = valid.lastIndexOf(".") + 1;
    const signature = valid.slice(signatureStart);
    const altered = `${valid.slice(0, signatureStart)}${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    const unsigned = [
      Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url"),
      Buffer.from(
        JSON.stringify({ sub: randomUUID(), iat: now, exp: now + 60 }),
      ).toString("base64url"),
      "",
    ].join(".");

    for (const token of [expired, altered, unsigned]) {
      const response = await request(app)
        .get("/auth/me")
        .set("Authorization", `Bearer ${token}`);
      expect(response.status).toBe(401);
    }
  });
});
