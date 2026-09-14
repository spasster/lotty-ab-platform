import {
  IsEmail,
  IsString,
  MinLength,
  IsOptional,
  IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterDto {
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

  @ApiPropertyOptional({
    example: 'Иван Иванов',
    description: 'Имя пользователя',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: 'experimenter',
    enum: ['admin', 'approver', 'experimenter', 'viewer'],
    description: 'Роль пользователя (по умолчанию: experimenter)',
  })
  @IsOptional()
  @IsIn(['admin', 'approver', 'experimenter', 'viewer'])
  role?: string;
}
