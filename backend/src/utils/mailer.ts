import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const hasSmtp = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

const transporter = hasSmtp
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    })
  : null;

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail({ to, subject, text, html }: SendMailOptions): Promise<boolean> {
  if (!transporter || env.NODE_ENV === 'test') {
    return false;
  }

  const from = env.SMTP_FROM || env.SMTP_USER;
  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    ...(html ? { html } : {}),
  });
  logger.info({ to, subject }, 'Email sent');
  return true;
}

export async function verifySmtp(): Promise<boolean> {
  if (!transporter) return false;
  await transporter.verify();
  return true;
}
