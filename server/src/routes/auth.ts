import crypto from "crypto";
import { Router } from "express";
import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import {
  EmailRecipientBlockedError,
  getMailerConfigError,
  isMailerConfigured,
  isRecipientAllowedByMailer,
  sendPasswordChangedNotification,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../lib/mailer";
import { validatePasswordPolicy } from "../lib/passwordPolicy";
import { validateRegistrationPayload } from "../lib/registrationValidation";
import { getJwtSecret, verifyToken } from "../middleware/auth";
import {
  createKeyedRateLimiter,
  createRateLimiter,
} from "../middleware/rateLimit";

const router = Router();
const authIpLimiter = createRateLimiter(20, 15 * 60 * 1000);
const resetIpLimiter = createRateLimiter(10, 15 * 60 * 1000);
const resetAccountLimiter = createKeyedRateLimiter(3, 15 * 60 * 1000);

const GENERIC_RESET_MESSAGE =
  "If an eligible account exists for this email, a password reset link will be sent shortly.";

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function signToken(user: {
  id: string;
  email: string;
  role: string;
  tokenVersion: number;
}): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
    },
    getJwtSecret(),
    { expiresIn: "7d" }
  );
}

class ResetTokenError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

router.post(
  "/register",
  authIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const validation = validateRegistrationPayload({
        ...body,
        accountCategory: body.accountCategory || "STUDENT",
      });

      if (!validation.valid) {
        res.status(400).json({ message: validation.message });
        return;
      }

      const data = validation.data;

      const existingEmail = await prisma.user.findUnique({
        where: { email: data.email },
      });
      if (existingEmail) {
        res
          .status(409)
          .json({ message: "An account with this email already exists." });
        return;
      }

      if (data.studentProfile) {
        const dupStudent = await prisma.studentProfile.findUnique({
          where: { studentId: data.studentProfile.studentId },
        });
        if (dupStudent) {
          res
            .status(409)
            .json({ message: "This Student ID is already registered." });
          return;
        }
      }

      if (data.facultyStaffProfile?.employeeId) {
        const dupEmployee = await prisma.facultyStaffProfile.findUnique({
          where: { employeeId: data.facultyStaffProfile.employeeId },
        });
        if (dupEmployee) {
          res
            .status(409)
            .json({ message: "This Employee ID is already registered." });
          return;
        }
      }

      if (data.otherMemberProfile?.memberId) {
        const dupMember = await prisma.otherMemberProfile.findUnique({
          where: { memberId: data.otherMemberProfile.memberId },
        });
        if (dupMember) {
          res
            .status(409)
            .json({ message: "This Member ID is already registered." });
          return;
        }
      }

      const hashedPassword = await bcrypt.hash(data.password, 10);

      // Force standard STUDENT role and PENDING_VERIFICATION status regardless of category
      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            name: data.name,
            email: data.email,
            phone: data.phone,
            password: hashedPassword,
            role: "STUDENT",
            accountCategory: data.accountCategory,
            accountStatus: "PENDING_VERIFICATION",
            emailVerified: false,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            accountCategory: true,
            accountStatus: true,
            emailVerified: true,
          },
        });

        if (data.studentProfile) {
          await tx.studentProfile.create({
            data: {
              userId: createdUser.id,
              studentId: data.studentProfile.studentId,
              department: data.studentProfile.department,
              program: data.studentProfile.program,
              batch: data.studentProfile.batch,
            },
          });
        } else if (data.facultyStaffProfile) {
          await tx.facultyStaffProfile.create({
            data: {
              userId: createdUser.id,
              employeeId: data.facultyStaffProfile.employeeId,
              department: data.facultyStaffProfile.department,
              designation: data.facultyStaffProfile.designation,
            },
          });
        } else if (data.clubOrgProfile) {
          const org = await tx.organization.upsert({
            where: {
              organizationName: data.clubOrgProfile.organizationName,
            },
            update: {},
            create: {
              organizationName: data.clubOrgProfile.organizationName,
              organizationType: "CLUB",
              facultyAdvisor: data.clubOrgProfile.facultyAdvisor,
              verificationStatus: "PENDING",
            },
          });

          await tx.organizationMembership.create({
            data: {
              userId: createdUser.id,
              organizationId: org.id,
              position: data.clubOrgProfile.position,
              representativeId: data.clubOrgProfile.representativeId,
              membershipStatus: "PENDING",
            },
          });
        } else if (data.otherMemberProfile) {
          await tx.otherMemberProfile.create({
            data: {
              userId: createdUser.id,
              memberId: data.otherMemberProfile.memberId,
              departmentOrOffice: data.otherMemberProfile.departmentOrOffice,
              memberCategory: data.otherMemberProfile.memberCategory,
            },
          });
        }

        await tx.securityAuditLog.create({
          data: {
            action: "USER_REGISTERED",
            userEmail: createdUser.email,
            details: `Registered ${createdUser.accountCategory} account (status: ${createdUser.accountStatus})`,
          },
        });

        return createdUser;
      });

      const rawVerifyToken = crypto.randomBytes(32).toString("hex");
      await prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawVerifyToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      let emailSent = false;
      let emailStatus: "sent" | "blocked" | "unconfigured" | "failed" = "unconfigured";
      let emailNotice =
        "Account registered, but verification email was not sent because Resend email delivery is not configured.";

      const recipientCheck = isRecipientAllowedByMailer(user.email);
      console.info("Mailer recipient check:", {
        endpoint: "register",
        restrictedMode: recipientCheck.restrictedMode,
        hasTestRecipient: recipientCheck.hasTestRecipient,
        exactMatch: recipientCheck.exactMatch,
        allowed: recipientCheck.allowed,
        recipientLength: recipientCheck.recipientLength,
        testRecipientLength: recipientCheck.testRecipientLength,
      });
      if (!isMailerConfigured()) {
        const mailerError = getMailerConfigError();
        console.error("Verification email skipped:", mailerError);
        emailStatus = "unconfigured";
        emailNotice =
          "Account registered, but verification email was not sent because Resend email delivery is not configured on the server.";
      } else if (!recipientCheck.allowed) {
        console.warn("Verification email blocked by Resend temporary testing restriction.");
        emailStatus = "blocked";
        emailNotice =
          recipientCheck.reason ||
          "Account registered, but verification email delivery was blocked in temporary Resend testing mode.";
      } else {
        try {
          await sendVerificationEmail(user.email, rawVerifyToken);
          emailSent = true;
          emailStatus = "sent";
          emailNotice =
            "Account registered and verification email sent via Resend. Please verify your email and wait for approval.";
        } catch (mailErr) {
          if (mailErr instanceof EmailRecipientBlockedError) {
            emailStatus = "blocked";
            emailNotice = mailErr.message;
          } else {
            emailStatus = "failed";
            emailNotice =
              "Account registered, but verification email delivery failed. Please use Resend Verification to try again.";
          }
          console.error(
            "Verification email send failed:",
            mailErr instanceof Error ? mailErr.message : mailErr
          );
        }
      }

      res.status(201).json({
        user,
        emailSent,
        emailStatus,
        message: emailNotice,
      });
    } catch (err) {
      console.error("Register error:", err);
      res.status(500).json({ message: "Failed to register user" });
    }
  }
);

router.post(
  "/login",
  authIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { email, password } = req.body as {
        email?: string;
        password?: string;
      };

      if (!email || !password) {
        res.status(400).json({ message: "Email and password are required" });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { email: email.trim().toLowerCase() },
      });

      if (!user) {
        res.status(401).json({ message: "Invalid email or password" });
        return;
      }

      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        res.status(401).json({ message: "Invalid email or password" });
        return;
      }

      if (!user.emailVerified) {
        res.status(403).json({
          message: "Please verify your email before signing in.",
          code: "EMAIL_NOT_VERIFIED",
        });
        return;
      }

      if (user.accountStatus === "SUSPENDED") {
        res.status(403).json({
          message: "Your account has been suspended. Please contact an administrator.",
          code: "ACCOUNT_SUSPENDED",
        });
        return;
      }

      if (user.accountStatus !== "ACTIVE") {
        res.status(403).json({
          message: "Your account is pending verification and approval.",
          code: "ACCOUNT_PENDING",
        });
        return;
      }

      const token = signToken({
        id: user.id,
        email: user.email,
        role: user.role,
        tokenVersion: user.tokenVersion,
      });

      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          accountCategory: user.accountCategory,
          accountStatus: user.accountStatus,
          emailVerified: user.emailVerified,
        },
      });
    } catch (err) {
      console.error("Login error:", err);
      res.status(500).json({ message: "Failed to sign in" });
    }
  }
);

router.post(
  "/resend-verification",
  resetIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { email } = req.body as { email?: string };
      const normalizedEmail = email?.trim().toLowerCase() || "";

      if (
        !normalizedEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      ) {
        res.status(400).json({ message: "Please provide a valid email address." });
        return;
      }

      if (!resetAccountLimiter.consume(`verify:${normalizedEmail}`)) {
        await prisma.securityAuditLog.create({
          data: {
            action: "VERIFICATION_RESEND_RATE_LIMITED",
            userEmail: normalizedEmail,
            details: "Exceeded per-account verification email resend limit",
          },
        });
        res.status(429).json({
          message:
            "Too many verification requests. Please wait 15 minutes before trying again.",
        });
        return;
      }

      const mailerError = getMailerConfigError();
      if (mailerError) {
        res.status(503).json({
          emailSent: false,
          emailStatus: "unconfigured",
          message: mailerError,
        });
        return;
      }

      const recipientCheck = isRecipientAllowedByMailer(normalizedEmail);
      console.info("Mailer recipient check:", {
        endpoint: "resend-verification",
        restrictedMode: recipientCheck.restrictedMode,
        hasTestRecipient: recipientCheck.hasTestRecipient,
        exactMatch: recipientCheck.exactMatch,
        allowed: recipientCheck.allowed,
        recipientLength: recipientCheck.recipientLength,
        testRecipientLength: recipientCheck.testRecipientLength,
      });
      if (!recipientCheck.allowed) {
        res.status(403).json({
          emailSent: false,
          emailStatus: "blocked",
          message:
            recipientCheck.reason ||
            "Email delivery blocked in temporary Resend testing mode.",
        });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          emailVerified: true,
          accountStatus: true,
        },
      });

      let emailSent = false;
      if (user && !user.emailVerified && user.accountStatus !== "SUSPENDED") {
        const rawToken = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        await prisma.$transaction(async (tx) => {
          await tx.emailVerificationToken.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: new Date() },
          });

          await tx.emailVerificationToken.create({
            data: {
              userId: user.id,
              tokenHash: hashToken(rawToken),
              expiresAt,
            },
          });

          await tx.securityAuditLog.create({
            data: {
              action: "VERIFICATION_EMAIL_RESENT",
              userEmail: user.email,
              details: "Issued new single-use email verification token",
            },
          });
        });

        try {
          await sendVerificationEmail(user.email, rawToken);
          emailSent = true;
        } catch (mailErr) {
          if (mailErr instanceof EmailRecipientBlockedError) {
            res.status(403).json({
              emailSent: false,
              emailStatus: "blocked",
              message: mailErr.message,
            });
            return;
          }
          console.error(
            "Resend verification email delivery failed:",
            mailErr instanceof Error ? mailErr.message : mailErr
          );
          res.status(503).json({
            emailSent: false,
            emailStatus: "failed",
            message:
              "Unable to deliver verification email via Resend right now. Please verify RESEND_API_KEY and Resend settings.",
          });
          return;
        }
      }

      res.json({
        emailSent,
        emailStatus: emailSent ? "sent" : "skipped",
        message: emailSent
          ? "Verification email sent via Resend. Please check your inbox."
          : "If an eligible unverified account exists for this email, a verification link has been sent.",
      });
    } catch (err) {
      console.error("Resend verification error:", err);
      res.status(500).json({ message: "Failed to resend verification email" });
    }
  }
);

router.post(
  "/verify-email",
  authIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { token } = req.body as { token?: string };
      if (!token || !token.trim()) {
        res.status(400).json({ message: "Verification token is required." });
        return;
      }

      const tokenHash = hashToken(token.trim());
      const record = await prisma.emailVerificationToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: { id: true, email: true, emailVerified: true, accountStatus: true },
          },
        },
      });

      if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
        res.status(400).json({
          message: "Verification link is invalid or has expired.",
        });
        return;
      }

      await prisma.$transaction(async (tx) => {
        const consumed = await tx.emailVerificationToken.updateMany({
          where: { id: record.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        if (consumed.count === 0) {
          throw new ResetTokenError(
            400,
            "Verification link has already been used."
          );
        }

        await tx.user.update({
          where: { id: record.userId },
          data: {
            emailVerified: true,
            emailVerifiedAt: new Date(),
            ...(record.user.accountStatus === "PENDING_VERIFICATION"
              ? { accountStatus: "ACTIVE" }
              : {}),
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "EMAIL_VERIFIED",
            userEmail: record.user.email,
            details: "Email verified via single-use token",
          },
        });
      });

      res.json({
        message: "Your email has been verified. You can now sign in.",
      });
    } catch (err) {
      if (err instanceof ResetTokenError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      console.error("Verify email error:", err);
      res.status(500).json({ message: "Failed to verify email" });
    }
  }
);

router.post(
  "/forgot-password",
  resetIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { email } = req.body as { email?: string };
      const normalizedEmail = email?.trim().toLowerCase() || "";

      if (
        !normalizedEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      ) {
        res.status(400).json({ message: "Please provide a valid email address." });
        return;
      }

      if (!resetAccountLimiter.consume(normalizedEmail)) {
        await prisma.securityAuditLog.create({
          data: {
            action: "PASSWORD_RESET_RATE_LIMITED",
            userEmail: normalizedEmail,
            details: "Exceeded per-account password reset request limit",
          },
        });
        res.status(429).json({
          message:
            "Too many reset requests. Please wait 15 minutes before trying again.",
        });
        return;
      }

      const mailerError = getMailerConfigError();
      if (mailerError) {
        res.status(503).json({
          emailSent: false,
          emailStatus: "unconfigured",
          message: mailerError,
        });
        return;
      }

      const recipientCheck = isRecipientAllowedByMailer(normalizedEmail);
      console.info("Mailer recipient check:", {
        endpoint: "resend-verification",
        restrictedMode: recipientCheck.restrictedMode,
        hasTestRecipient: recipientCheck.hasTestRecipient,
        exactMatch: recipientCheck.exactMatch,
        allowed: recipientCheck.allowed,
        recipientLength: recipientCheck.recipientLength,
        testRecipientLength: recipientCheck.testRecipientLength,
      });
      if (!recipientCheck.allowed) {
        res.status(403).json({
          emailSent: false,
          emailStatus: "blocked",
          message:
            recipientCheck.reason ||
            "Email delivery blocked in temporary Resend testing mode.",
        });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true, email: true, emailVerified: true },
      });

      if (!user || !user.emailVerified) {
        res.json({ success: true, message: GENERIC_RESET_MESSAGE });
        return;
      }

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: now },
        });

        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "PASSWORD_RESET_REQUESTED",
            userEmail: user.email,
            details: "Issued 15-minute single-use password reset token",
          },
        });
      });

      try {
        await sendPasswordResetEmail(user.email, rawToken);
      } catch (mailErr) {
        console.error("Password reset email delivery failed:", mailErr);
        res.status(503).json({
          message:
            "Unable to deliver password reset email right now. Please check email server configuration.",
        });
        return;
      }

      res.json({ success: true, message: GENERIC_RESET_MESSAGE });
    } catch (err) {
      console.error("Forgot password error:", err);
      res
        .status(500)
        .json({ message: "Failed to process password reset request" });
    }
  }
);

router.post(
  "/reset-password",
  resetIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { token, newPassword, password } = req.body as {
        token?: string;
        newPassword?: string;
        password?: string;
      };

      const candidatePassword = newPassword ?? password ?? "";
      if (!token || typeof token !== "string") {
        res.status(400).json({
          message:
            "This password reset link is invalid. Please request a new link.",
        });
        return;
      }

      const policy = validatePasswordPolicy(candidatePassword);
      if (!policy.valid) {
        res.status(400).json({ message: policy.message });
        return;
      }

      const tokenHash = hashToken(token.trim());
      const now = new Date();
      const hashedPassword = await bcrypt.hash(candidatePassword, 10);

      const userEmail = await prisma.$transaction(async (tx) => {
        const record = await tx.passwordResetToken.findUnique({
          where: { tokenHash },
          include: {
            user: {
              select: { id: true, email: true, emailVerified: true },
            },
          },
        });

        if (!record) {
          throw new ResetTokenError(
            400,
            "This password reset link is invalid. Please request a new link."
          );
        }

        if (record.usedAt !== null) {
          throw new ResetTokenError(
            400,
            "This password reset link has already been used."
          );
        }

        if (record.expiresAt <= now) {
          throw new ResetTokenError(
            400,
            "Your password reset link has expired. Please request a new one."
          );
        }

        if (!record.user.emailVerified) {
          throw new ResetTokenError(
            403,
            "Account is not eligible for password recovery."
          );
        }

        const consumed = await tx.passwordResetToken.updateMany({
          where: { id: record.id, usedAt: null },
          data: { usedAt: now },
        });

        if (consumed.count !== 1) {
          throw new ResetTokenError(
            400,
            "This password reset link has already been used."
          );
        }

        await tx.passwordResetToken.updateMany({
          where: { userId: record.userId, usedAt: null },
          data: { usedAt: now },
        });

        await tx.user.update({
          where: { id: record.userId },
          data: {
            password: hashedPassword,
            tokenVersion: { increment: 1 },
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "PASSWORD_RESET_COMPLETED",
            userEmail: record.user.email,
            details: "Password updated and all active sessions revoked",
          },
        });

        return record.user.email;
      });

      sendPasswordChangedNotification(userEmail).catch((mailErr) => {
        console.error("Password changed notification failed:", mailErr);
      });

      res.json({
        success: true,
        message: "Your password has been successfully updated.",
      });
    } catch (err) {
      if (err instanceof ResetTokenError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      console.error("Reset password error:", err);
      res.status(500).json({ message: "Failed to reset password" });
    }
  }
);

router.get("/me", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        accountCategory: true,
        accountStatus: true,
        emailVerified: true,
        createdAt: true,
        studentProfile: {
          select: {
            studentId: true,
            department: true,
            program: true,
            batch: true,
          },
        },
        facultyStaffProfile: {
          select: {
            employeeId: true,
            department: true,
            designation: true,
          },
        },
        organizationMembership: {
          select: {
            position: true,
            representativeId: true,
            membershipStatus: true,
            organization: {
              select: {
                organizationName: true,
                facultyAdvisor: true,
                verificationStatus: true,
              },
            },
          },
        },
        otherMemberProfile: {
          select: {
            memberId: true,
            departmentOrOffice: true,
            memberCategory: true,
          },
        },
      },
    });

    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    res.json({ user });
  } catch (err) {
    console.error("Me error:", err);
    res.status(500).json({ message: "Failed to fetch user profile" });
  }
});

router.post(
  "/change-password",
  verifyToken,
  authIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };

      if (!currentPassword || !newPassword) {
        res.status(400).json({
          message: "Current password and new password are required.",
        });
        return;
      }

      if (currentPassword === newPassword) {
        res.status(400).json({
          message: "New password must be different from your current password.",
        });
        return;
      }

      const policy = validatePasswordPolicy(newPassword);
      if (!policy.valid) {
        res.status(400).json({ message: policy.message });
        return;
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          email: true,
          role: true,
          password: true,
          tokenVersion: true,
        },
      });

      if (!dbUser) {
        res.status(404).json({ message: "User not found" });
        return;
      }

      const matches = await bcrypt.compare(currentPassword, dbUser.password);
      if (!matches) {
        res.status(401).json({ message: "Current password is incorrect." });
        return;
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);

      const updatedUser = await prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id: dbUser.id },
          data: {
            password: hashedPassword,
            tokenVersion: { increment: 1 },
          },
          select: {
            id: true,
            email: true,
            role: true,
            tokenVersion: true,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "PASSWORD_CHANGED",
            userEmail: dbUser.email,
            details: "Password updated by user; prior sessions revoked",
          },
        });

        return updated;
      });

      const token = signToken(updatedUser);

      res.json({
        success: true,
        message: "Your password has been updated successfully.",
        token,
      });
    } catch (err) {
      console.error("Change password error:", err);
      res.status(500).json({ message: "Failed to update password" });
    }
  }
);

export default router;
