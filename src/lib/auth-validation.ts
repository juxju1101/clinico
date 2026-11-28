import { z } from "zod";

export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 30;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MIN_SEMESTER = 1;
export const MAX_SEMESTER = 24;
export const MAX_BIO_LENGTH = 280;
export const MAX_UNIVERSITY_LENGTH = 100;

export const USERNAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,29}$/;

export interface AccountUser {
  id: string;
  username: string;
  bio: string | null;
  semester: number | null;
  university: string | null;
  createdAt: string;
  updatedAt: string;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export const UsernameSchema = z
  .string()
  .trim()
  .min(
    MIN_USERNAME_LENGTH,
    `Username must be at least ${MIN_USERNAME_LENGTH} characters.`
  )
  .max(
    MAX_USERNAME_LENGTH,
    `Username must be at most ${MAX_USERNAME_LENGTH} characters.`
  )
  .regex(
    USERNAME_REGEX,
    "Username must start with a letter or number and use only letters, numbers, dots, underscores, or hyphens."
  );

export const PasswordSchema = z
  .string()
  .min(
    MIN_PASSWORD_LENGTH,
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
  )
  .max(
    MAX_PASSWORD_LENGTH,
    `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`
  )
  .refine((val) => val.trim().length > 0, {
    message: "Password cannot be only whitespace.",
  });

export const SignupSchema = z
  .object({
    username: UsernameSchema,
    password: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const LoginSchema = z.object({
  username: z.string().trim().min(1, "Please enter your username."),
  password: z.string().min(1, "Please enter your password."),
});

const OptionalTrimmedString = (maxLength: number, label: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (typeof val !== "string") return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((val) => val === null || val.length <= maxLength, {
      message: `${label} must be at most ${maxLength} characters.`,
    });

export const OptionalSemesterSchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val, ctx) => {
    if (val === null || val === undefined) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.length === 0) return null;
      const parsed = Number(trimmed);
      if (
        !Number.isFinite(parsed) ||
        !Number.isInteger(parsed) ||
        parsed < MIN_SEMESTER ||
        parsed > MAX_SEMESTER
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Semester must be a whole number between ${MIN_SEMESTER} and ${MAX_SEMESTER}.`,
        });
        return z.NEVER;
      }
      return parsed;
    }
    if (
      !Number.isFinite(val) ||
      !Number.isInteger(val) ||
      val < MIN_SEMESTER ||
      val > MAX_SEMESTER
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Semester must be a whole number between ${MIN_SEMESTER} and ${MAX_SEMESTER}.`,
      });
      return z.NEVER;
    }
    return val;
  });

export const ProfileUpdateSchema = z.object({
  username: UsernameSchema,
  bio: OptionalTrimmedString(MAX_BIO_LENGTH, "Bio"),
  semester: OptionalSemesterSchema,
  university: OptionalTrimmedString(MAX_UNIVERSITY_LENGTH, "University"),
});

export type SignupInput = z.infer<typeof SignupSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateSchema>;
