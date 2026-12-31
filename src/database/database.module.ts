import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CONFIG, type Config } from "../config.js";
import { CreateUsers1767000000000 } from "./migrations/1767000000000-create-users.js";
import { CreateSessions1767000100000 } from "./migrations/1767000100000-create-sessions.js";
import { CreateWorkspaces1767000200000 } from "./migrations/1767000200000-create-workspaces.js";
import { CreateInvitations1767000300000 } from "./migrations/1767000300000-create-invitations.js";
import { AddWorkspaceDeletedAt1767000400000 } from "./migrations/1767000400000-add-workspace-deleted-at.js";
import { CreateRows1767000500000 } from "./migrations/1767000500000-create-rows.js";
import { CreateDocs1767000600000 } from "./migrations/1767000600000-create-docs.js";

/** New migrations go at the end. Never change one that is in `main`. */
export const migrations = [
  CreateUsers1767000000000,
  CreateSessions1767000100000,
  CreateWorkspaces1767000200000,
  CreateInvitations1767000300000,
  AddWorkspaceDeletedAt1767000400000,
  CreateRows1767000500000,
  CreateDocs1767000600000,
];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [CONFIG],
      useFactory: (config: Config) => ({
        type: "postgres",
        url: config.databaseUrl,
        autoLoadEntities: true,
        // Tables change only through migrations, which run when the server starts.
        synchronize: false,
        migrations,
        migrationsRun: true,
      }),
    }),
  ],
})
export class DatabaseModule {}
