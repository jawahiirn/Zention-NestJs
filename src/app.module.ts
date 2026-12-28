import { Module } from "@nestjs/common";
import { ConfigModule } from "./config.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";

@Module({ imports: [ConfigModule, DatabaseModule], controllers: [HealthController] })
export class AppModule {}
