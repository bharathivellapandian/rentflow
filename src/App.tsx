import {
  //type FormEvent,
  type SubmitEvent,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import {
  login,
  register,
} from "../frontend/src/services/authService";
type SignupRole = "OWNER" | "TENANT";
//from "..//frontend/tests/auth.test";

export default function LoginPage() {

  const navigate = useNavigate();

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");
const [mode, setMode] = useState<"login" | "signup">("login");
const [firstName, setFirstName] = useState("");
const [lastName, setLastName] = useState("");
const [role, setRole] = useState<SignupRole>("TENANT");
const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  async function handleSubmit(
    event: SubmitEvent
  ) {

event.preventDefault();
setError("");

if (mode === "signup" && password !== confirmPassword) {
  setError("The passwords do not match.");
  return;
}

setLoading(true);

try {
  const response =
    mode === "signup"
      ? await register({ firstName, lastName, email, password, role })
      : await login({ email, password });

      sessionStorage.setItem(
        "rentflow_token",
        response.token
      );

      sessionStorage.setItem(
        "rentflow_user",
        JSON.stringify(response.user)
      );

      switch (response.user.role) {

        case "ADMIN":
          navigate("/admin/dashboard");
          break;

        case "OWNER":
          navigate("/owner/dashboard");
          break;

        case "TENANT":
          navigate("/tenant/dashboard");
          break;

        default:
          throw new Error(
            "Unsupported user role."
          );
      }

    } catch (error) {

      setError(
        error instanceof Error
          ? error.message
          : "Login failed."
      );

    } finally {

      setLoading(false);
    }
  }

  return (
    <main>
      <h1>RentFlow</h1>

      <h2>{mode === "login" ? "Sign in" : "Create your account"}</h2>

      <form onSubmit={handleSubmit}>
{mode === "signup" && (
  <>
    <label>
      First name
      <input
        value={firstName}
        onChange={(event) => setFirstName(event.target.value)}
        required
        maxLength={75}
      />
    </label>

    <label>
      Last name
      <input
        value={lastName}
        onChange={(event) => setLastName(event.target.value)}
        required
        maxLength={75}
      />
    </label>

    <label>
      Account type
      <select
        value={role}
        onChange={(event) => setRole(event.target.value as SignupRole)}
      >
        <option value="TENANT">Tenant</option>
        <option value="OWNER">Property owner</option>
      </select>
    </label>
  </>
)}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            required
            autoComplete="email"
          />
        </label>

        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            required
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
minLength={mode === "signup" ? 12 : 8}
maxLength={72}
          />
        </label>
        {mode === "signup" && (
  <label>
    Confirm password
    <input
      type="password"
      value={confirmPassword}
      onChange={(event) => setConfirmPassword(event.target.value)}
      autoComplete="new-password"
      required
      maxLength={72}
    />
  </label>
)}

        {error && (
          <p role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
        >
          {loading
            ? "Signing in..."
            : "Sign in"}
        </button>

      </form>
      <button
  type="button"
  onClick={() => {
    setMode(mode === "login" ? "signup" : "login");
    setError("");
    setPassword("");
    setConfirmPassword("");
  }}
>
  {mode === "login" ? "Create an account" : "Back to sign in"}
</button>
    </main>
  );
}