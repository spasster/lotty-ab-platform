import {
  IsEmail,
  IsString,
  MinLength,
  IsIn,
  IsOptional,
  IsMongoId,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateUserByAdminDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Email пользователя',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'password123',
    description: 'Пароль (минимум 6 символов)',
  })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: 'Иван Иванов', description: 'Имя пользователя' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiProperty({
    example: 'experimenter',
    enum: ['admin', 'approver', 'experimenter', 'viewer'],
    description: 'Роль пользователя',
  })
  @IsString()
  @IsIn(['admin', 'approver', 'experimenter', 'viewer'])
  role: string;

  @ApiPropertyOptional({
    description: 'ID команды для привязки пользователя',
  })
  @IsOptional()
  @IsMongoId()
  teamId?: string;
}
