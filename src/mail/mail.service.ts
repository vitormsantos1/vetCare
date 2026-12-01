import { Injectable, Logger } from '@nestjs/common';
import Mailjet from 'node-mailjet';

const CLINIC_TIMEZONE = 'America/Bahia';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  async sendPasswordRecoveryEmail(to: string, code: string): Promise<void> {
    await this.send(
      to,
      'Recuperação de senha - VetCare',
      `Seu código de recuperação é ${code}. Ele expira em 15 minutos.`,
      `
        <h2>Recuperação de senha - VetCare</h2>
        <p>Seu código de recuperação é:</p>
        <h1>${code}</h1>
        <p>Ele expira em 15 minutos.</p>
        <p>Se você não solicitou essa recuperação, ignore este e-mail.</p>
      `,
    );
  }

  async sendAppointmentConfirmation(
    to: string,
    data: {
      guardianName: string;
      petName: string;
      veterinarianName: string;
      scheduledAt: Date;
    },
  ): Promise<void> {
    const when = this.formatDateTime(data.scheduledAt);

    await this.send(
      to,
      'Consulta confirmada - VetCare',
      `Olá, ${data.guardianName}! A consulta de ${data.petName} com ${data.veterinarianName} está confirmada para ${when}.`,
      `
        <h2>Consulta confirmada - VetCare</h2>
        <p>Olá, ${escapeHtml(data.guardianName)}!</p>
        <p>A consulta de <strong>${escapeHtml(data.petName)}</strong> com
           <strong>${escapeHtml(data.veterinarianName)}</strong> está confirmada para:</p>
        <h3>${escapeHtml(when)}</h3>
        <p>Em caso de imprevisto, entre em contato com a clínica.</p>
      `,
    );
  }

  async sendVaccineReminder(
    to: string,
    data: {
      guardianName: string;
      petName: string;
      vaccineName: string;
      nextDoseAt: Date;
    },
  ): Promise<void> {
    const date = this.formatDate(data.nextDoseAt);

    await this.send(
      to,
      `Lembrete de vacina - ${data.petName}`,
      `Olá, ${data.guardianName}! A próxima dose da vacina ${data.vaccineName} de ${data.petName} está prevista para ${date}. Entre em contato com a clínica para agendar.`,
      `
        <h2>Lembrete de vacina - VetCare</h2>
        <p>Olá, ${escapeHtml(data.guardianName)}!</p>
        <p>A próxima dose da vacina <strong>${escapeHtml(data.vaccineName)}</strong>
           de <strong>${escapeHtml(data.petName)}</strong> está prevista para:</p>
        <h3>${escapeHtml(date)}</h3>
        <p>Entre em contato com a clínica para agendar.</p>
      `,
    );
  }

  private async send(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<void> {
    const mailjet = new Mailjet({
      apiKey: process.env.MJ_APIKEY_PUBLIC!,
      apiSecret: process.env.MJ_APIKEY_PRIVATE!,
    });

    await mailjet.post('send', { version: 'v3.1' }).request({
      Messages: [
        {
          From: {
            Email: process.env.MAIL_FROM_EMAIL!,
            Name: process.env.MAIL_FROM_NAME || 'VetCare',
          },
          To: [{ Email: to }],
          Subject: subject,
          TextPart: text,
          HTMLPart: html,
        },
      ],
    });

    this.logger.log(`E-mail enviado: ${subject}`); // sem o endereço, para não registrar dado pessoal
  }

  private formatDateTime(date: Date): string {
    return date.toLocaleString('pt-BR', {
      timeZone: CLINIC_TIMEZONE,
      dateStyle: 'full',
      timeStyle: 'short',
    });
  }

  private formatDate(date: Date): string {
    return date.toLocaleDateString('pt-BR', {
      timeZone: CLINIC_TIMEZONE,
      dateStyle: 'long',
    });
  }
}