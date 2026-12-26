import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { InvitationStatus } from '../../enums/invitation-status.enum';

export class UpdateInvitationDto {
  @ApiProperty({ enum: InvitationStatus, example: InvitationStatus.ACCEPTED })
  @IsEnum(InvitationStatus)
  @IsNotEmpty()
  status: InvitationStatus;

  /** From the invite link. Needed to accept unless signed up with Google. */
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  token?: string;
}
