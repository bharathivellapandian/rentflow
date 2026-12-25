import type {
  LoginRequest,
  LoginResponse,
  SignupRequest
} from "../types/auth";

import {
  apiRequest
} from "../api/apiClient";

export async function login(
  credentials: LoginRequest
): Promise<LoginResponse> {

  return apiRequest<LoginResponse>(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify(credentials),
    }
  );
}
export async function register(
  details: SignupRequest
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify(details),
    }
  );
}