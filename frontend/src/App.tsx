import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { login } from "../frontend/src/services/authService";

type PageMode = "login" | "signup";
type SignupRole = "OWNER" | "TENANT";

export default function LoginPage() {
  const navigate = useNavigate();

  const [mode, setMode] = useState<PageMode>("login");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<SignupRole>("TENANT");

  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (mode === "signup" && password !== confirmPassword) {
  setError("The passwords do not match.");
  return;
}

    if (mode === "signup") {
      if (password !== confirmPassword) {
        setError("The passwords do not match.");
        return;
      }

      setError("The signup form is ready. We’ll connect it to the backend next.");
      return;
    }

    setLoading(true);

    try {
      const response =
  mode === "signup"
    ? await register({ firstName, lastName, email, password, role })
    : await login({ email, password });

      sessionStorage.setItem("rentflow_token", response.token);
      sessionStorage.setItem("rentflow_user", JSON.stringify(response.user));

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
          throw new Error("Unsupported user role.");
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Login failed."
      );
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode: PageMode) {
    setMode(nextMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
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
                type="text"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                autoComplete="given-name"
                maxLength={75}
                required
              />
            </label>

            <label>
              Last name
              <input
                type="text"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                autoComplete="family-name"
                maxLength={75}
                required
              />
            </label>

            <label>
              Account type
              <select
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as SignupRole)
                }
              >
                <option value="TENANT">Tenant</option>
                <option value="OWNER">Property owner</option>
              </select>
            </label>
          </>
        )}

{mode === "signup" && (
  <>
    <label>
      First name
      <input value={firstName} onChange={(event) => setFirstName(event.target.value)} required maxLength={75} />
    </label>

    <label>
      Last name
      <input value={lastName} onChange={(event) => setLastName(event.target.value)} required maxLength={75} />
    </label>

    <label>
      Account type
      <select value={role} onChange={(event) => setRole(event.target.value as SignupRole)}>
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
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            maxLength={255}
            required
          />
        </label>

        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={mode === "signup" ? 12 : 8}
            maxLength={72}
            required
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
              maxLength={72}
              required
            />
          </label>
        )}

        {error && <p role="alert">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading
            ? "Signing in..."
            : mode === "signup"
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
<button type="button" id="showSignup">Create an account</button>
<form id="signupForm" hidden>
  <h2>Create an account</h2>

  <label for="signupFirstName">First name</label>
  <input id="signupFirstName" name="firstName" required>

  <label for="signupLastName">Last name</label>
  <input id="signupLastName" name="lastName" required>

  <label for="signupEmail">Email address</label>
  <input id="signupEmail" name="email" type="email" required>

  <label for="signupRole">Account type</label>
  <select id="signupRole" name="role" required>
    <option value="TENANT">Tenant</option>
    <option value="OWNER">Property owner</option>
  </select>

  <label for="signupPassword">Password</label>
  <input id="signupPassword" name="password" type="password"
         minlength="12" maxlength="72" required>

  <label for="confirmPassword">Confirm password</label>
  <input id="confirmPassword" name="confirmPassword" type="password"
         minlength="12" maxlength="72" required>

  <button type="submit">Create account</button>
</form>
      {mode === "login" ? (
        <p>
          New to the portal?{" "}
          <button type="button" onClick={() => changeMode("signup")}>
            Create an account
          </button>
        </p>
      ) : (
        <p>
          Already have an account?{" "}
          <button type="button" onClick={() => changeMode("login")}>
            Sign in
          </button>
        </p>
      )}
    </main>
  );
}