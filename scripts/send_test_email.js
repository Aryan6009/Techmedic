require('dotenv').config();
const nodemailer = require('nodemailer');

(async () => {
  try {
    const smtpHost = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = (process.env.SMTP_SECURE || 'false') === 'true' || port === 465;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, '') : null;

    if (!smtpHost) throw new Error('SMTP_HOST not set in .env');

    const transportOptions = { host: smtpHost, port, secure, tls: { rejectUnauthorized: false } };
    if (user && pass) transportOptions.auth = { user, pass };
    if (smtpHost === 'smtp.gmail.com') transportOptions.service = 'gmail';

    console.log('Transport options (redacted):', { host: transportOptions.host, port: transportOptions.port, secure: transportOptions.secure, user: user ? '(set)' : '(not set)' });

    const transporter = nodemailer.createTransport(transportOptions);

    console.log('Verifying transporter...');
    await transporter.verify();
    console.log('Transporter verified. Sending test email now...');

    const info = await transporter.sendMail({
      from: process.env.NOTIFY_FROM || user,
      to: process.env.ADMIN_NOTIFICATION_EMAIL || user,
      subject: 'Scripted Test Email',
      text: 'This is a scripted test email sent directly by scripts/send_test_email.js',
    });

    console.log('Send result:', { messageId: info.messageId, response: info.response, accepted: info.accepted, rejected: info.rejected });
    try { const preview = nodemailer.getTestMessageUrl(info); if (preview) console.log('Preview URL:', preview); }
    catch (e) {}

    process.exit(0);
  } catch (err) {
    console.error('Error sending test email:', err);
    process.exit(1);
  }
})();