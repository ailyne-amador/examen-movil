import express from "express";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { authRouter } from "./modules/auth/auth.router.js";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use(notFoundHandler);
app.use(errorHandler);
