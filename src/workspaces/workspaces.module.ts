import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Member } from "./member.entity.js";
import { MembersController } from "./members.controller.js";
import { MembersService } from "./members.service.js";
import { Workspace } from "./workspace.entity.js";
import { WorkspacesController } from "./workspaces.controller.js";
import { WorkspacesService } from "./workspaces.service.js";

@Module({
  imports: [TypeOrmModule.forFeature([Workspace, Member])],
  controllers: [WorkspacesController, MembersController],
  providers: [WorkspacesService, MembersService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
