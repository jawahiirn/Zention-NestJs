import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { StoredRow } from "./row.entity.js";
import { SyncController } from "./sync.controller.js";
import { SyncService } from "./sync.service.js";

@Module({
  imports: [TypeOrmModule.forFeature([StoredRow])],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
