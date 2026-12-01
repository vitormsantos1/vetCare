import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentsRepository } from './payments.repository';
import { AppointmentsModule } from 'src/appointments/appointments.module';
import { GuardiansModule } from 'src/guardians/guardians.module';
import { MailModule } from 'src/mail/mail.module';

@Module({
  imports: [AppointmentsModule, GuardiansModule, MailModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentsRepository],
})
export class PaymentsModule {}

