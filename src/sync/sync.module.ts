import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TextModule } from "../text/text.module.js";
import { PurgeController } from "./purge.controller.js";
import { StoredRow } from "./row.entity.js";
import { SyncController } from "./sync.controller.js";
import { SyncService } from "./sync.service.js";

@Module({
  imports: [TypeOrmModule.forFeature([StoredRow]), TextModule],
  controllers: [SyncController, PurgeController],
  providers: [SyncService],
})
export class SyncModule {}
