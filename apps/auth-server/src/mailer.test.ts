import net from 'node:net';
import type { AddressInfo } from 'node:net';

import nodemailer from 'nodemailer';

import type { AuthServerConfig } from './config.js';
import { logger } from './logger.js';
import { createMailer } from './mailer.js';

/** A real SMTP conversation on a loopback port, recording what the client sends. No TLS is offered. */
interface Smtp {
  port: number;
  connections: number;
  commands: string[];
  messages: string[];
  close(): Promise<void>;
}

const REFUSED = 'refused@example.test';

async function startSmtp(): Promise<Smtp> {
  const sockets = new Set<net.Socket>();
  const smtp: Smtp = {
    port: 0,
    connections: 0,
    commands: [],
    messages: [],
    close: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
      }),
  };
  const server = net.createServer((socket) => {
    sockets.add(socket);
    smtp.connections += 1;
    let buffer = '';
    let inData = false;
    const reply = (line: string) => socket.write(`${line}\r\n`);
    socket.setEncoding('utf8');
    socket.on('error', () => {});
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const end = buffer.indexOf(inData ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const piece = buffer.slice(0, end);
        buffer = buffer.slice(end + (inData ? 5 : 2));
        if (inData) {
          smtp.messages.push(piece);
          inData = false;
          reply('250 queued');
          continue;
        }
        smtp.commands.push(piece);
        const verb = piece.split(' ')[0].toUpperCase();
        if (verb === 'EHLO') socket.write('250-loopback\r\n250 AUTH PLAIN\r\n');
        else if (verb === 'AUTH') reply('235 accepted');
        else if (verb === 'RCPT' && piece.includes(REFUSED)) reply('550 no such mailbox');
        else if (verb === 'DATA') {
          inData = true;
          reply('354 go ahead');
        } else if (verb === 'QUIT') {
          reply('221 bye');
          socket.end();
        } else reply('250 ok');
      }
    });
    reply('220 loopback ready');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  smtp.port = (server.address() as AddressInfo).port;
  return smtp;
}

const message = {
  to: 'player@example.test',
  subject: 'Verify your address',
  text: 'Open the verification link.',
  html: '<p>Open the verification link.</p>',
};

describe('createMailer', () => {
  let smtp: Smtp;

  const config = (over: Partial<AuthServerConfig> = {}) =>
    ({
      smtpHost: '127.0.0.1',
      smtpPort: smtp.port,
      publicOrigin: 'https://auth.example.test:8443/',
      ...over,
    }) as AuthServerConfig;

  beforeEach(async () => {
    smtp = await startSmtp();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await smtp.close();
  });

  it('without an SMTP host prints the message and opens no connection', async () => {
    const info = jest.spyOn(logger, 'info').mockImplementation(() => logger);

    await expect(createMailer(config({ smtpHost: undefined })).sendMail(message)).resolves.toBeUndefined();

    expect(smtp.connections).toBe(0);
    expect(info).toHaveBeenCalledTimes(1);
    // winston types `info` by its one-argument overload; the mailer passes a message and its fields.
    const [, fields] = info.mock.calls[0] as unknown as [string, unknown];
    expect(fields).toEqual({ to: message.to, subject: message.subject, text: message.text });
  });

  it('signs in and sends the envelope, the from address, the subject and both bodies', async () => {
    const mailer = createMailer(config({ smtpUser: 'mail-user', smtpPass: 'mail-pass' }));

    await mailer.sendMail(message);

    const credentials = Buffer.from('\u0000mail-user\u0000mail-pass').toString('base64');
    expect(smtp.commands).toContain(`AUTH PLAIN ${credentials}`);
    expect(smtp.commands).toContain('MAIL FROM:<no-reply@auth.example.test>');
    expect(smtp.commands).toContain('RCPT TO:<player@example.test>');
    expect(smtp.messages).toHaveLength(1);
    const [sent] = smtp.messages;
    expect(sent).toMatch(/^From: "?auth-server"? <no-reply@auth\.example\.test>\r$/m);
    expect(sent).toMatch(/^To: player@example\.test\r$/m);
    expect(sent).toMatch(/^Subject: Verify your address\r$/m);
    expect(sent).toContain('Content-Type: text/plain');
    expect(sent).toContain(`\r\n\r\n${message.text}\r\n`);
    expect(sent).toContain('Content-Type: text/html');
    expect(sent).toContain(`\r\n\r\n${message.html}\r\n`);
  });

  it('does not sign in when no user is configured', async () => {
    await createMailer(config()).sendMail(message);

    expect(smtp.messages).toHaveLength(1);
    expect(smtp.commands.filter((command) => command.startsWith('AUTH'))).toEqual([]);
  });

  it('falls back to auth-server.local when the public origin is not a URL', async () => {
    await createMailer(config({ publicOrigin: 'not a url' })).sendMail(message);

    expect(smtp.commands).toContain('MAIL FROM:<no-reply@auth-server.local>');
  });

  it('rejects when the server refuses the recipient, and sends no message', async () => {
    const mailer = createMailer(config());

    await expect(mailer.sendMail({ ...message, to: REFUSED })).rejects.toThrow(/550 no such mailbox/);

    expect(smtp.messages).toEqual([]);
  });

  it('uses the submission port when none is configured', () => {
    const create = jest.spyOn(nodemailer, 'createTransport');

    createMailer(config({ smtpPort: undefined }));

    expect(create).toHaveBeenCalledWith({ host: '127.0.0.1', port: 587, auth: undefined });
  });
});
