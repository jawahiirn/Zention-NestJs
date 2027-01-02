import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { EraseDeleted } from "./erase-deleted.js";
import { Invitation } from "./invitation.entity.js";
import { InvitationsController } from "./invitations.controller.js";
import { InvitationsService } from "./invitations.service.js";
import { Member } from "./member.entity.js";
import { MembersController } from "./members.controller.js";
import { MembersService } from "./members.service.js";
import { MyInvitationsController } from "./my-invitations.controller.js";
import { Workspace } from "./workspace.entity.js";
import { WorkspacesController } from "./workspaces.controller.js";
import { WorkspacesService } from "./workspaces.service.js";

@Module({
  imports: [TypeOrmModule.forFeature([Workspace, Member, Invitation])],
  controllers: [WorkspacesController, MembersController, InvitationsController, MyInvitationsController],
  providers: [EraseDeleted, WorkspacesService, MembersService, InvitationsService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
