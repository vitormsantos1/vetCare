import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose, Transform } from 'class-transformer';
import { PaymentMethod, PaymentStatus } from '@prisma/client';

export class ResponsePaymentDto {
  @ApiProperty({ format: 'uuid' })
  @Expose()
  id!: string;

  @ApiProperty({ description: 'Valor em reais', example: 150.5 })
  @Expose()
  @Transform(({ value }) => Number(value)) 
  amount!: number;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.PIX })
  @Expose()
  method!: PaymentMethod;

  @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.PENDING })
  @Expose()
  status!: PaymentStatus;

  @ApiPropertyOptional({ nullable: true, example: 'Consulta clínica' })
  @Expose()
  description!: string | null;

  @ApiPropertyOptional({
    description: 'Link da página de pagamento (QR Code Pix)',
    nullable: true,
    example: 'https://sandbox.asaas.com/i/abc123',
  })
  @Expose()
  invoiceUrl!: string | null;

  @ApiPropertyOptional({
    description: 'Preenchido quando o pagamento é confirmado',
    nullable: true,
  })
  @Expose()
  paidAt!: Date | null;

  @ApiProperty({ format: 'uuid' })
  @Expose()
  appointmentId!: string;

  @ApiProperty()
  @Expose()
  createdAt!: Date;

  @ApiProperty()
  @Expose()
  updatedAt!: Date;
}

class PaginationMetaDto {
  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 5 })
  totalPages!: number;
}

export class ResponsePaymentListDto {
  @ApiProperty({ type: [ResponsePaymentDto] })
  data!: ResponsePaymentDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}