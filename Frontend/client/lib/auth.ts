import { AccountCategory, User } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const TOKEN_KEY = "token";
const USER_KEY = "user";

export type RegisterPayload =
  | {
      accountCategory: "STUDENT";
      name: string;
      email: string;
      phone?: string;
      password: string;
      studentId: string;
      department: string;
      program: string;
      batch: string;
    }
  | {
      accountCategory: "FACULTY_STAFF";
      name: string;
      email: string;
      phone?: string;
      password: string;
      employeeId?: string;
      department: string;
      designation: string;
    }
  | {
      accountCategory: "CLUB_ORG";
      name: string;
      email: string;
      phone?: string;
      password: string;
      organizationName: string;
      position: string;
      representativeId?: string;
      facultyAdvisor?: string;
    }
  | {
      accountCategory: "OTHER_MEMBER";
      name: string;
      email: string;
      phone?: string;
      password: string;
      memberId?: string;
      departmentOrOffice: string;
      memberCategory: string;
    };

export type { AccountCategory };

export function saveAuthSession(
  token: string,
  user: User,
  rememberMe = true,
): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);

  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function getStoredUserRaw(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
}

export function getStoredUser(): User | null {
  const raw = getStoredUserRaw();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function logoutUser(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export function getPostAuthRoute(user: User): string {
  if (user.emailVerified === false) return "/verify-email";
  if (
    user.accountStatus === "PENDING_VERIFICATION" ||
    user.status === "PENDING"
  ) {
    return "/pending-approval";
  }
  if (user.role === "ADMIN") return "/admin";
  if (user.role === "STUDENT") return "/dashboard";
  return "/login";
}

async function parseApiResponse(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data.message || data.error || `Request failed (${res.status})`,
    );
  }
  return data;
}

export async function loginUser(
  email: string,
  password: string,
  rememberMe = true,
): Promise<User> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  const data = await parseApiResponse(res);
  const user: User | undefined = data.user;
  const token: string = data.token || data.accessToken || "";

  if (!user || !token) {
    throw new Error("Invalid authentication response from server");
  }

  saveAuthSession(token, user, rememberMe);
  return user;
}

export async function registerAccount(
  payload: RegisterPayload,
): Promise<{ user: User; token?: string; requiresVerification?: boolean }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  const data = await parseApiResponse(res);
  const user: User | undefined = data.user;
  const token: string = data.token || data.accessToken || "";

  if (!user) {
    throw new Error("Invalid registration response from server");
  }

  if (token && user.emailVerified !== false && user.status !== "PENDING") {
    saveAuthSession(token, user, true);
  }

  return {
    user,
    token: token || undefined,
    requiresVerification: user.emailVerified === false,
  };
}

export async function requestPasswordReset(email: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  if (res.status === 404) {
    throw new Error(
      "Password reset endpoint (/api/auth/forgot-password) is not yet enabled on the server.",
    );
  }

  const data = await parseApiResponse(res);
  return (
    data.message ||
    "If an account exists for that email address, reset instructions have been sent."
  );
}

export async function resendVerificationEmail(email: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  if (res.status === 404) {
    throw new Error(
      "Email verification endpoint (/api/auth/resend-verification) is not yet enabled on the server.",
    );
  }

  const data = await parseApiResponse(res);
  return data.message || "Verification email sent.";
}

export async function verifyEmailToken(token: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  if (res.status === 404) {
    throw new Error(
      "Email verification endpoint (/api/auth/verify-email) is not yet enabled on the server.",
    );
  }

  const data = await parseApiResponse(res);
  return data.message || "Your university email has been verified.";
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, newPassword }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  if (res.status === 404) {
    throw new Error(
      "Password reset endpoint (/api/auth/reset-password) is not yet enabled on the server.",
    );
  }

  const data = await parseApiResponse(res);
  return data.message || "Your password has been successfully updated.";
}

export async function fetchProfile(): Promise<User> {
  const token = getStoredToken();
  if (!token) {
    throw new Error("Not authenticated");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  const data = await parseApiResponse(res);
  return data.user as User;
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<string> {
  const token = getStoredToken();
  if (!token) {
    throw new Error("Not authenticated");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/change-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  } catch {
    throw new Error(`Unable to reach authentication server at ${API_BASE}`);
  }

  const data = await parseApiResponse(res);
  if (data.token && typeof window !== "undefined") {
    const rememberMe = Boolean(localStorage.getItem(TOKEN_KEY));
    const currentUser = getStoredUser();
    if (currentUser) {
      saveAuthSession(data.token, currentUser, rememberMe);
    }
  }
  return data.message || "Your password has been updated successfully.";
}
