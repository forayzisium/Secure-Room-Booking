export interface PasswordValidationResult {
  valid: boolean;
  message?: string;
}

export function validatePasswordPolicy(password: string): PasswordValidationResult {
  if (!password) {
    return { valid: false, message: "Password is required." };
  }
  if (password.length < 8) {
    return {
      valid: false,
      message: "Password must be at least 8 characters long.",
    };
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigitOrSpecial = /[\d\W_]/.test(password);

  if (!hasUpper || !hasLower || !hasDigitOrSpecial) {
    return {
      valid: false,
      message:
        "Password must include uppercase, lowercase, and at least one number or special character.",
    };
  }
  return { valid: true };
}

export function getPasswordStrength(password: string): {
  label: string;
  score: number;
  barClass: string;
  textClass: string;
} {
  if (!password) {
    return {
      label: "",
      score: 0,
      barClass: "bg-[#E4DBD0]",
      textClass: "text-[#74665C]",
    };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    return {
      label: "Weak",
      score: 1,
      barClass: "bg-[#A43D2D]",
      textClass: "text-[#A43D2D]",
    };
  }
  if (score <= 3) {
    return {
      label: "Fair",
      score: 2,
      barClass: "bg-[#74665C]",
      textClass: "text-[#74665C]",
    };
  }
  return {
    label: "Strong",
    score: 3,
    barClass: "bg-[#245B3C]",
    textClass: "text-[#245B3C]",
  };
}
