import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { StoredRow } from "./row.entity.js";

@Module({ imports: [TypeOrmModule.forFeature([StoredRow])] })
export class SyncModule {}
