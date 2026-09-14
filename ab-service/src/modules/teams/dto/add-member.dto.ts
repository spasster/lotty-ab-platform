import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class AddMemberDto {
  @ApiProperty({
    example: '507f1f77bcf86cd799439011',
    description:
      'ID пользователя (по роли попадёт в memberIds или approverIds)',
  })
  @IsString()
  userId: string;
}
