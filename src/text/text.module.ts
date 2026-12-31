import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module.js";
import { StoredDoc } from "./doc.entity.js";
import { TextServer } from "./text.server.js";
import { TextService } from "./text.service.js";

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([StoredDoc])],
  providers: [TextService, TextServer],
  exports: [TextServer],
})
export class TextModule {}
