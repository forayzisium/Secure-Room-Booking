import { Resend } from "resend";

const DEFAULT_TEST_SENDER = "Boshen <onboarding@resend.dev>";

function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_TEST_SENDER;
  const frontendUrl = process.env.FRONTEND_URL?.trim() || "";
  const testMode = process.env.RESEND_TEST_MODE?.trim().toLowerCase() === "true";
  const testRecipient = process.env.RESEND_TEST_RECIPIENT_EMAIL?.trim().toLowerCase() || "";
  const isProd = process.env.NODE_ENV === "production";
  const usesSandboxSender = fromEmail.toLowerCase().includes("onboarding@resend.dev");

  if (!apiKey || !frontendUrl) {
    throw new Error(
      "Email delivery is not configured (missing RESEND_API_KEY or FRONTEND_URL)."
    );
  }

  // Development-only guard: prevent sandbox sender or test mode in production
  if (isProd && (testMode || usesSandboxSender)) {
    throw new Error(
      "Resend temporary testing mode (onboarding@resend.dev / RESEND_TEST_MODE) is restricted to development only."
    );
  }

  if ((testMode || usesSandboxSender) && !testRecipient) {
    throw new Error(
      "RESEND_TEST_RECIPIENT_EMAIL is required when using Resend temporary testing mode."
    );
  }

  return {
    apiKey,
    from: fromEmail,
    frontendUrl: frontendUrl.replace(/\/+$/, ""),
    restrictToTestRecipient: testMode || usesSandboxSender,
    testRecipient,
  };
}

export function isMailerConfigured(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const frontendUrl = process.env.FRONTEND_URL?.trim();
  if (!apiKey || !frontendUrl) return false;

  const fromEmail = (process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_TEST_SENDER).toLowerCase();
  const testMode = process.env.RESEND_TEST_MODE?.trim().toLowerCase() === "true";
  const usesSandboxSender = fromEmail.includes("onboarding@resend.dev");

  if (process.env.NODE_ENV === "production" && (testMode || usesSandboxSender)) {
    return false;
  }
  if ((testMode || usesSandboxSender) && !process.env.RESEND_TEST_RECIPIENT_EMAIL?.trim()) {
    return false;
  }

  return true;
}

export async function verifySmtpConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  if (!isMailerConfigured()) {
    return {
      configured: false,
      connected: false,
      message:
        "Resend email delivery is not configured (requires RESEND_API_KEY, FRONTEND_URL, and RESEND_TEST_RECIPIENT_EMAIL in testing mode).",
    };
  }

  try {
    const cfg = getResendConfig();
    const resend = new Resend(cfg.apiKey);
    const { error } = await resend.domains.list();

    // Restricted send-only API keys may return 401/403 on domains.list();
    // treat non-auth-format errors carefully without exposing the key.
    if (error && error.message?.toLowerCase().includes("api key is invalid")) {
      return {
        configured: true,
        connected: false,
        message: "Resend API key was rejected.",
      };
    }

    return {
      configured: true,
      connected: true,
      message: cfg.restrictToTestRecipient
        ? "Resend configured (development testing mode: restricted to authorized test recipient)"
        : "Resend configured and ready",
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      message: err instanceof Error ? err.message : "Resend verification failed",
    };
  }
}

async function sendEmailViaResend(params: {
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<void> {
  const cfg = getResendConfig();
  const normalizedTarget = params.toEmail.trim().toLowerCase();

  if (cfg.restrictToTestRecipient && normalizedTarget !== cfg.testRecipient) {
    throw new Error(
      "Resend temporary testing mode only allows sending to the configured RESEND_TEST_RECIPIENT_EMAIL."
    );
  }

  const resend = new Resend(cfg.apiKey);
  const { data, error } = await resend.emails.send({
    from: cfg.from,
    to: [params.toEmail.trim()],
    subject: params.subject,
    text: params.text,
    ...(params.html ? { html: params.html } : {}),
  });

  if (error || !data?.id) {
    throw new Error(error?.message || "Resend API failed to send email.");
  }
}

export async function sendPasswordResetEmail(
  toEmail: string,
  rawToken: string
): Promise<void> {
  const cfg = getResendConfig();
  const resetUrl = `${cfg.frontendUrl}/reset-password?token=${encodeURIComponent(
    rawToken
  )}`;

  await sendEmailViaResend({
    toEmail,
    subject: "Reset Your Boshen Password",
    text: [
      "Hello,",
      "",
      "We received a request to reset your Boshen account password.",
      "Open the secure link below to create a new password:",
      resetUrl,
      "",
      "This link expires in 15 minutes and can only be used once.",
      "If you did not request this change, you can safely ignore this email.",
      "",
      "Regards,",
      "Boshen Security Team",
    ].join("\n"),
    html: `
      <div style="font-family: Inter, Arial, sans-serif; color: #30251F; background-color: #F5F2EC; padding: 32px 16px;">
        <div style="max-width: 520px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E4DBD0; border-radius: 16px; padding: 32px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #30251F;">Reset Your Boshen Password</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #74665C;">
            Hello,<br/><br/>
            We received a request to reset your Boshen account password.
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
            Regards,<br/>Boshen Security Team
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendPasswordChangedNotification(
  toEmail: string
): Promise<void> {
  await sendEmailViaResend({
    toEmail,
    subject: "Boshen Password Changed",
    text: [
      "Hello,",
      "",
      "Your Boshen account password was recently changed.",
      "All previous active sessions have been signed out for your security.",
      "If you did not perform this change, please contact IT Security immediately.",
      "",
      "Regards,",
      "Boshen Security Team",
    ].join("\n"),
  });
}

export async function sendVerificationEmail(
  toEmail: string,
  rawToken: string
): Promise<void> {
  const cfg = getResendConfig();
  const verifyUrl = `${cfg.frontendUrl}/verify-email?token=${encodeURIComponent(
    rawToken
  )}&email=${encodeURIComponent(toEmail)}`;

  await sendEmailViaResend({
    toEmail,
    subject: "Verify Your Boshen Email",
    text: [
      "Hello,",
      "",
      "Please verify your email address to activate your Boshen account:",
      verifyUrl,
      "",
      "This link expires in 24 hours and can only be used once.",
      "",
      "Regards,",
      "Boshen Security Team",
    ].join("\n"),
    html: `
      <div style="font-family: Inter, Arial, sans-serif; color: #30251F; background-color: #F5F2EC; padding: 32px 16px;">
        <div style="max-width: 520px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E4DBD0; border-radius: 16px; padding: 32px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #30251F;">Verify Your Email</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #74665C;">
            Click the button below to verify your email address and activate your Boshen account.
          </p>
          <p style="margin: 24px 0;">
            <a href="${verifyUrl}" style="display: inline-block; background-color: #30251F; color: #FFFFFF; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 10px;">
              Verify Email
            </a>
          </p>
          <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #74665C;">
            This link expires in 24 hours and can only be used once.
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendBookingStatusNotification(params: {
  toEmail: string;
  roomName: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "APPROVED" | "REJECTED";
  rejectionReason?: string | null;
  checkInCode?: string | null;
}): Promise<void> {
  const isApproved = params.status === "APPROVED";
  const subject = isApproved
    ? `Boshen Booking Approved: ${params.roomName}`
    : `Boshen Booking Rejected: ${params.roomName}`;

  const lines = [
    "Hello,",
    "",
    `Your room booking request has been ${params.status}.`,
    `Room: ${params.roomName}`,
    `Date: ${params.date}`,
    `Time: ${params.startTime} - ${params.endTime} (Asia/Dhaka)`,
  ];

  if (isApproved && params.checkInCode) {
    lines.push(`Check-in OTP: ${params.checkInCode}`);
  }
  if (!isApproved && params.rejectionReason) {
    lines.push(`Reason: ${params.rejectionReason}`);
  }
  lines.push("", "Regards,", "Boshen Room Booking Team");

  await sendEmailViaResend({
    toEmail: params.toEmail,
    subject,
    text: lines.join("\n"),
    html: `
      <div style="font-family: Inter, Arial, sans-serif; color: #30251F; background-color: #F5F2EC; padding: 32px 16px;">
        <div style="max-width: 520px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E4DBD0; border-radius: 16px; padding: 32px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #30251F;">Booking ${params.status}</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #74665C;">
            Your reservation for <strong style="color: #30251F;">${params.roomName}</strong> on
            <strong style="color: #30251F;">${params.date}</strong> (${params.startTime} - ${params.endTime})
            has been <strong style="color: ${isApproved ? "#245B3C" : "#A43D2D"};">${params.status}</strong>.
          </p>
          ${
            isApproved && params.checkInCode
              ? `<p style="margin: 0 0 16px; font-size: 14px; color: #30251F;">Check-in OTP: <strong>${params.checkInCode}</strong></p>`
              : ""
          }
          ${
            !isApproved && params.rejectionReason
              ? `<p style="margin: 0 0 16px; font-size: 14px; color: #A43D2D;">Reason: ${params.rejectionReason}</p>`
              : ""
          }
          <p style="margin: 0; font-size: 13px; color: #30251F; font-weight: 600;">
            Regards,<br/>Boshen Room Booking Team
          </p>
        </div>
      </div>
    `,
  });
}
