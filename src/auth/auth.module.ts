import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "../users/user.entity.js";
import { UsersService } from "../users/users.service.js";
import { AccessTokens } from "./access-tokens.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { Google, googleKeys } from "./google.js";
import { MeController } from "./me.controller.js";
import { Session } from "./session.entity.js";
import { SessionsService } from "./sessions.service.js";

@Module({
  imports: [TypeOrmModule.forFeature([User, Session])],
  controllers: [AuthController, MeController],
  providers: [
    Google,
    googleKeys,
    UsersService,
    AccessTokens,
    SessionsService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
