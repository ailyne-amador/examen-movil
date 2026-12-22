import request from "supertest";
import { app } from "./app.js";

describe("GET /health", () => {
  it("returns the API health status", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});

describe("API error responses", () => {
  it("returns the shared not-found error format", async () => {
    const response = await request(app).get("/missing");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Recurso no encontrado.",
        fields: {},
      },
    });
  });

  it("rejects JSON bodies larger than 20 KB", async () => {
    const response = await request(app)
      .post("/missing")
      .send({ content: "x".repeat(20 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("BODY_TOO_LARGE");
    expect(response.body.error.message).toBe(
      "El cuerpo de la solicitud excede el límite permitido.",
    );
  });
});
