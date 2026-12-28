import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "../users/user.entity.js";
import { UsersService } from "../users/users.service.js";
import { AuthController } from "./auth.controller.js";
import { Google, googleKeys } from "./google.js";
import { Session } from "./session.entity.js";

@Module({
  imports: [TypeOrmModule.forFeature([User, Session])],
  controllers: [AuthController],
  providers: [Google, googleKeys, UsersService],
})
export class AuthModule {}
