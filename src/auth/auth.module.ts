import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "../users/user.entity.js";
import { UsersService } from "../users/users.service.js";
import { WorkspacesModule } from "../workspaces/workspaces.module.js";
import { AccessTokens } from "./access-tokens.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { Google, googleKeys } from "./google.js";
import { MeController } from "./me.controller.js";
import { Session } from "./session.entity.js";
import { SessionsService } from "./sessions.service.js";
import { SocketTickets } from "./socket-tickets.js";

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Session]),
    WorkspacesModule,
    // Counted in memory, which is enough while there is one server.
    ThrottlerModule.forRoot({
      throttlers: [{ limit: 10, ttl: 60_000 }],
      errorMessage: "Too many attempts. Please wait a minute.",
    }),
  ],
  controllers: [AuthController, MeController],
  exports: [SessionsService],
  providers: [
    Google,
    googleKeys,
    UsersService,
    AccessTokens,
    SessionsService,
    SocketTickets,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
