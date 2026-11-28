export {
  MAX_BIO_LENGTH,
  MAX_SEMESTER,
  MAX_UNIVERSITY_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_SEMESTER,
  MIN_USERNAME_LENGTH,
} from "@/lib/auth-validation";

export interface UserProfile {
  username: string;
  bio: string | null;
  semester: number | null;
  university: string | null;
  updatedAt: string;
}

export interface UserProfileInput {
  username: string;
  bio: string | null;
  semester: number | null;
  university: string | null;
}
