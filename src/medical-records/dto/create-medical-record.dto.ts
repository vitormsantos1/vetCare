import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateMedicalRecordDto {
  @ApiProperty({ example: 'Otite externa bacteriana bilateral' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  diagnosis!: string;

  @ApiPropertyOptional({
    example: 'Animal apresentou prurido intenso e secreção auricular.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observations?: string;

  @ApiPropertyOptional({
    example: 'Limpeza otológica e coleta de material para citologia.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  procedures?: string;
}