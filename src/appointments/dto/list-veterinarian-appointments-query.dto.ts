import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { AppointmentStatus } from '@prisma/client';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ListVeterinarianAppointmentsQueryDto {
  @ApiPropertyOptional({ description: 'Página', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Itens por página', default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Dia inicial (AAAA-MM-DD). Padrão: hoje. Use uma data passada para ver o histórico',
    example: '2026-12-01',
  })
  @IsOptional()
  @Matches(DAY, { message: 'from deve estar no formato AAAA-MM-DD' })
  from?: string;

  @ApiPropertyOptional({
    description: 'Dia final, inclusivo (AAAA-MM-DD). Sem ele, traz tudo a partir de from',
    example: '2026-12-07',
  })
  @IsOptional()
  @Matches(DAY, { message: 'to deve estar no formato AAAA-MM-DD' })
  to?: string;

  @ApiPropertyOptional({ description: 'Filtrar por status', enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}