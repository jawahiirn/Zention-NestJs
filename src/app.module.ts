import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AccessLostModule } from "./access/access-lost.js";
import { AuthModule } from "./auth/auth.module.js";
import { ConfigModule } from "./config.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { OriginGuard } from "./http/origin.guard.js";
import { SyncModule } from "./sync/sync.module.js";
import { TextModule } from "./text/text.module.js";
import { WorkspacesModule } from "./workspaces/workspaces.module.js";

@Module({
  imports: [ConfigModule, DatabaseModule, AccessLostModule, AuthModule, WorkspacesModule, SyncModule, TextModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: OriginGuard }],
})
export class AppModule {}
