import { jwtVerify, SignJWT } from "jose";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("ESM runtime dependencies", () => {
  it("signs and verifies an HS256 token with jose", async () => {
    const secret = new TextEncoder().encode(env.jwtSecret);
    const token = await new SignJWT({ sub: "jest-smoke-test" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1m")
      .sign(secret);

    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });

    expect(payload.sub).toBe("jest-smoke-test");
  });

  it("loads generated model delegates with its PostgreSQL adapter", () => {
    expect(typeof prisma.event.findMany).toBe("function");
  });
});
