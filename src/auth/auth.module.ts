import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "../users/user.entity.js";
import { Session } from "./session.entity.js";

@Module({ imports: [TypeOrmModule.forFeature([User, Session])] })
export class AuthModule {}
