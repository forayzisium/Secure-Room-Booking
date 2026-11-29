import nodemailer from "nodemailer";

function getMailerConfig() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const frontendUrl = process.env.FRONTEND_URL;

  if (!host || !user || !pass || !from || !frontendUrl) {
    throw new Error(
      "Email delivery is not configured (missing SMTP_HOST, SMTP_USER, SMTP_PASS, or FRONTEND_URL)."
    );
  }

  return {
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    from,
    frontendUrl: frontendUrl.replace(/\/+$/, ""),
  };
}

export async function sendPasswordResetEmail(
  toEmail: string,
  rawToken: string
): Promise<void> {
  const cfg = getMailerConfig();
  const resetUrl = `${cfg.frontendUrl}/reset-password?token=${encodeURIComponent(
    rawToken
  )}`;

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.auth,
  });

  await transporter.sendMail({
    from: cfg.from,
    to: toEmail,
    subject: "Reset Your PU RoomVault Password",
    text: [
      "Hello,",
      "",
      "We received a request to reset your PU RoomVault account password.",
      `Open the secure link below to create a new password:`,
      resetUrl,
      "",
      "This link expires in 15 minutes and can only be used once.",
      "If you did not request this change, you can safely ignore this email.",
      "",
      "Regards,",
      "PU RoomVault Security Team",
    ].join("\n"),
    html: `
      <div style="font-family: Inter, Arial, sans-serif; color: #30251F; background-color: #F5F2EC; padding: 32px 16px;">
        <div style="max-width: 520px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E4DBD0; border-radius: 16px; padding: 32px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #30251F;">Reset Your PU RoomVault Password</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #74665C;">
            Hello,<br/><br/>
            We received a request to reset your PU RoomVault account password.
            Click the secure button below to create a new password.
          </p>
          <p style="margin: 24px 0;">
            <a href="${resetUrl}" style="display: inline-block; background-color: #30251F; color: #FFFFFF; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 10px;">
              Reset My Password
            </a>
          </p>
          <p style="margin: 0 0 12px; font-size: 13px; line-height: 1.6; color: #74665C;">
            This link expires in 15 minutes and can only be used once.
          </p>
          <p style="margin: 0 0 20px; font-size: 13px; line-height: 1.6; color: #74665C;">
            If you did not request this change, you can safely ignore this email.
          </p>
          <p style="margin: 0; font-size: 13px; color: #30251F; font-weight: 600;">
            Regards,<br/>PU RoomVault Security Team
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendPasswordChangedNotification(
  toEmail: string
): Promise<void> {
  const cfg = getMailerConfig();
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.auth,
  });

  await transporter.sendMail({
    from: cfg.from,
    to: toEmail,
    subject: "PU RoomVault Password Changed",
    text: [
      "Hello,",
      "",
      "Your PU RoomVault account password was recently changed.",
      "All previous active sessions have been signed out for your security.",
      "If you did not perform this change, please contact University IT Security immediately.",
      "",
      "Regards,",
      "PU RoomVault Security Team",
    ].join("\n"),
  });
}
