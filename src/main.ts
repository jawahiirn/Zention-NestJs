import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { CONFIG, type Config } from "./config.js";
import { configureApp } from "./http/configure-app.js";

const app = await NestFactory.create<NestExpressApplication>(AppModule);
configureApp(app, app.get<Config>(CONFIG).proxies);
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
