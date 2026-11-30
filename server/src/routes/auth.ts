import crypto from "crypto";
import { Router } from "express";
import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import {
  getMailerConfigError,
  isRecipientAllowedByMailer,
  sendPasswordChangedNotification,
  sendPasswordResetEmail,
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

      // Force standard STUDENT role and ACTIVE status regardless of category
      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            name: data.name,
            email: data.email,
            phone: data.phone,
            password: hashedPassword,
            role: "STUDENT",
            accountCategory: data.accountCategory,
            accountStatus: "ACTIVE",
            emailVerified: true,
            emailVerifiedAt: new Date(),
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            accountCategory: true,
            accountStatus: true,
            emailVerified: true,
            tokenVersion: true,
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

      const token = signToken({
        id: user.id,
        email: user.email,
        role: user.role,
        tokenVersion: user.tokenVersion,
      });

      res.status(201).json({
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
        message: "Account registered successfully.",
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

      if (user.accountStatus === "SUSPENDED") {
        res.status(403).json({
          message: "Your account has been suspended. Please contact an administrator.",
          code: "ACCOUNT_SUSPENDED",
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
          mustChangePassword: user.mustChangePassword,
        },
      });
    } catch (err) {
      console.error("Login error:", err);
      res.status(500).json({ message: "Failed to sign in" });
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
        endpoint: "forgot-password",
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
        select: { id: true, email: true, accountStatus: true },
      });

      if (!user || user.accountStatus === "SUSPENDED") {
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
              select: { id: true, email: true, accountStatus: true },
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

        if (record.user.accountStatus === "SUSPENDED") {
          throw new ResetTokenError(
            403,
            "Account is suspended and not eligible for password recovery."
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

router.post(
  "/force-change-password",
  verifyToken,
  resetIpLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const { newPassword, confirmPassword } = req.body as {
        newPassword?: string;
        confirmPassword?: string;
      };

      if (!newPassword || !confirmPassword) {
        res.status(400).json({
          message: "New password and confirmation password are required.",
        });
        return;
      }

      if (newPassword !== confirmPassword) {
        res.status(400).json({ message: "Passwords do not match." });
        return;
      }

      const policy = validatePasswordPolicy(newPassword);
      if (!policy.valid) {
        res.status(400).json({
          message: policy.message || "Password does not meet security policy.",
        });
        return;
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      const userId = req.user.id;
      const userEmail = req.user.email;

      const updatedUser = await prisma.$transaction(async (tx) => {
        const saved = await tx.user.update({
          where: { id: userId },
          data: {
            password: hashedPassword,
            mustChangePassword: false,
            tokenVersion: { increment: 1 },
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            accountCategory: true,
            accountStatus: true,
            emailVerified: true,
            mustChangePassword: true,
            tokenVersion: true,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "USER_FORCED_PASSWORD_CHANGED",
            userEmail,
            details: "User completed forced password change after admin reset",
          },
        });

        return saved;
      });

      const token = signToken({
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
        tokenVersion: updatedUser.tokenVersion,
      });

      res.json({
        token,
        user: {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role,
          accountCategory: updatedUser.accountCategory,
          accountStatus: updatedUser.accountStatus,
          emailVerified: updatedUser.emailVerified,
          mustChangePassword: updatedUser.mustChangePassword,
        },
        message: "Password updated successfully.",
      });
    } catch (err) {
      console.error("Force change password error:", err);
      res.status(500).json({ message: "Failed to update password" });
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
        mustChangePassword: true,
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
