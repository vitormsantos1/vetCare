import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateAppointmentDto {
  @ApiProperty({
    description:
      'Início da consulta, com fuso. Os horários são de 30 em 30 minutos e cada consulta dura 30 minutos',
    example: '2026-12-01T14:30:00-03:00',
  })
  @IsDateString()
  scheduledAt!: string;

  @ApiProperty({
    description: 'ID do animal. O tutor é obtido a partir dele',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  petId!: string;

  @ApiProperty({
    description: 'ID da ficha do veterinário (Veterinarian.id)',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @IsUUID()
  veterinarianId!: string;

  @ApiPropertyOptional({ example: 'Consulta de rotina e reforço vacinal' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}