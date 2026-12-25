export type UserRole =
  | "ADMIN"
  | "OWNER"
  | "TENANT";

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}
export type SignupRole = "OWNER" | "TENANT";

export interface SignupRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: SignupRole;
}
export type SignupRole = "OWNER" | "TENANT";

export interface SignupRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: SignupRole;
}