import express from "express";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { authRouter } from "./modules/auth/auth.router.js";
import { eventsRouter } from "./modules/events/events.router.js";
import { addressesRouter } from "./modules/addresses/addresses.router.js";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/events", eventsRouter);
app.use("/addresses", addressesRouter);
app.use(notFoundHandler);
app.use(errorHandler);
