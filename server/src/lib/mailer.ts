import { Resend } from "resend";

const DEFAULT_TEST_SENDER = "Boshen <onboarding@resend.dev>";
const PRODUCTION_FRONTEND_ORIGIN = "https://boshen-ashen.vercel.app";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class EmailRecipientBlockedError extends Error {
  constructor(
    message = "Email delivery blocked in temporary Resend testing mode: only the verified Resend test recipient can receive emails while using onboarding@resend.dev."
  ) {
    super(message);
    this.name = "EmailRecipientBlockedError";
  }
}

interface ResendConfig {
  apiKey: string;
  from: string;
  frontendUrl: string;
  restrictToTestRecipient: boolean;
  testRecipient: string;
}

function stripWrappingQuotes(value?: string): string {
  return (value || "").trim().replace(/^["']|["']$/g, "").trim();
}

export function normalizeEmailForComparison(value?: string): string {
  return stripWrappingQuotes(value).toLowerCase();
}

function isLocalhostHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

export function resolveEmailFrontendUrl(): string {
  const isProd = process.env.NODE_ENV === "production";
  const rawList = stripWrappingQuotes(process.env.FRONTEND_URL);
  const candidates = rawList
    .split(",")
    .map((entry) => stripWrappingQuotes(entry))
    .filter(Boolean);

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        continue;
      }
      if (isProd && isLocalhostHost(parsed.hostname)) {
        continue;
      }
      return parsed.origin;
    } catch {
      continue;
    }
  }

  return isProd ? PRODUCTION_FRONTEND_ORIGIN : "http://localhost:3000";
}

function validateResendConfig(): { config: ResendConfig | null; error: string | null } {
  const apiKey = stripWrappingQuotes(process.env.RESEND_API_KEY);
  const rawFromEmail = stripWrappingQuotes(process.env.RESEND_FROM_EMAIL);
  const fromEmail = rawFromEmail || DEFAULT_TEST_SENDER;
  const frontendUrl = resolveEmailFrontendUrl();
  const testMode =
    stripWrappingQuotes(process.env.RESEND_TEST_MODE).toLowerCase() === "true";
  const testRecipient = stripWrappingQuotes(
    process.env.RESEND_TEST_RECIPIENT_EMAIL
  ).toLowerCase();
  const usesSandboxSender = fromEmail.toLowerCase().includes("onboarding@resend.dev");
  const restrictToTestRecipient = testMode || usesSandboxSender;

  if (!apiKey) {
    return {
      config: null,
      error: "Resend email delivery is not configured on the server (missing RESEND_API_KEY).",
    };
  }

  if (restrictToTestRecipient && !testRecipient) {
    return {
      config: null,
      error:
        "RESEND_TEST_RECIPIENT_EMAIL is required when using Resend temporary testing mode (onboarding@resend.dev).",
    };
  }

  if (restrictToTestRecipient && !EMAIL_RE.test(testRecipient)) {
    return {
      config: null,
      error:
        "RESEND_TEST_RECIPIENT_EMAIL must be a valid email address when using Resend temporary testing mode.",
    };
  }

  return {
    config: {
      apiKey,
      from: fromEmail,
      frontendUrl,
      restrictToTestRecipient,
      testRecipient,
    },
    error: null,
  };
}

function getResendConfig(): ResendConfig {
  const { config, error } = validateResendConfig();
  if (!config) {
    throw new Error(error || "Resend email delivery is not configured.");
  }
  return config;
}

export function getMailerConfigError(): string | null {
  return validateResendConfig().error;
}

export function isMailerConfigured(): boolean {
  return validateResendConfig().error === null;
}

export function isRecipientAllowedByMailer(toEmail: string): {
  allowed: boolean;
  restrictedMode: boolean;
  hasTestRecipient: boolean;
  exactMatch: boolean;
  recipientLength: number;
  testRecipientLength: number;
  reason?: string;
} {
  const { config, error } = validateResendConfig();
  const normalizedTarget = normalizeEmailForComparison(toEmail);
  if (!config) {
    return {
      allowed: false,
      restrictedMode: false,
      hasTestRecipient: false,
      exactMatch: false,
      recipientLength: normalizedTarget.length,
      testRecipientLength: 0,
      reason: error || "Resend email delivery is not configured.",
    };
  }

  const hasTestRecipient = config.testRecipient.length > 0;
  const exactMatch = hasTestRecipient && normalizedTarget === config.testRecipient;

  if (config.restrictToTestRecipient && !exactMatch) {
    return {
      allowed: false,
      restrictedMode: true,
      hasTestRecipient,
      exactMatch: false,
      recipientLength: normalizedTarget.length,
      testRecipientLength: config.testRecipient.length,
      reason:
        "Email delivery blocked in temporary Resend testing mode: onboarding@resend.dev only delivers to the configured Resend test recipient.",
    };
  }

  return {
    allowed: true,
    restrictedMode: config.restrictToTestRecipient,
    hasTestRecipient,
    exactMatch,
    recipientLength: normalizedTarget.length,
    testRecipientLength: config.testRecipient.length,
  };
}

export async function verifyResendConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  const configError = getMailerConfigError();
  if (configError) {
    return {
      configured: false,
      connected: false,
      message: configError,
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
        ? "Resend configured (temporary testing mode: onboarding@resend.dev restricted to RESEND_TEST_RECIPIENT_EMAIL)"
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

export const verifySmtpConnection = verifyResendConnection;

async function sendEmailViaResend(params: {
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<void> {
  const cfg = getResendConfig();
  const normalizedTarget = params.toEmail.trim().toLowerCase();

  if (cfg.restrictToTestRecipient && normalizedTarget !== cfg.testRecipient) {
    throw new EmailRecipientBlockedError();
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
