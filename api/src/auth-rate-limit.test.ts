import request from "supertest";
import { app } from "./app.js";

describe("límites de autenticación", () => {
  it.each(["/auth/login", "/auth/register"])(
    "limita %s a 10 intentos por 15 minutos e IP",
    async (path) => {
      for (let attempt = 0; attempt < 11; attempt += 1) {
        const response = await request(app).post(path).send({});
        expect(response.status).toBe(attempt < 10 ? 400 : 429);
      }
    },
  );
});
