import { createApp } from "./app.js";
import { envSchema } from "./config/env.js";
import pino from "pino";
const env = envSchema.parse(process.env);
const app = createApp();
const server = app.listen(env.PORT, env.HOST, () =>
  pino().info({ port: env.PORT }, "POM Flow API listening"),
);
const shutdown = () =>
  server.close(() => {
    void app.locals.closeDatabase();
  });
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
