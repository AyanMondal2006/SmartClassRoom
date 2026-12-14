import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  AlertTriangle,
  Check,
  Flame,
  Compass,
  QrCode,
  Sparkles,
} from "lucide-react";
import { Brand } from "../components/Layout";
import { Button, Field, ErrorBox } from "../components/ui";
import { AppearanceSwitch } from "../context/UI";
import { useAuth } from "../context/Auth";
import { api, errorMessage } from "../lib/api";
import { DeepCosmosCanvas, OrbitalSphereCanvas } from "../components/TechArtworks";

export default function AuthPage({ mode = "login" }) {
  const { user, signIn } = useAuth(),
    navigate = useNavigate(),
    location = useLocation(),
    [params] = useSearchParams();
  const [values, setValues] = useState({ name: "", email: "", password: "" }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [show, setShow] = useState(false),
    [capsLock, setCapsLock] = useState(false);

  useEffect(() => {
    setError("");
    setSuccess("");
    setShow(false);
    setCapsLock(false);
    setValues((v) => ({ ...v, password: "" }));
  }, [mode]);

  const requested=location.state?.from;
  const destination=typeof requested==="string" && /^\/(?!\/)/.test(requested) && !/^\/(login|register|forgot-password|reset-password)/.test(requested)?requested:"/classroom";
  if (user && ["login", "register"].includes(mode))
    return <Navigate to={destination} replace />;

  const labels = {
    login: [
      "Welcome back.",
      "Sign in with your college email to open your study graph, courses, and schedule.",
      "Sign in",
    ],
    register: [
      "Create your student account.",
      "Pick your engineering or academic track next — we’ll build your adaptive weekly plan and 365-day tracker.",
      "Launch account",
    ],
    forgot: [
      "Reset your password.",
      "Enter your college email and we’ll send you a secure password reset link.",
      "Send reset link",
    ],
    reset: [
      "Choose a new password.",
      "Set a strong password of at least 12 characters for your workspace.",
      "Reset password",
    ],
  };

  const [title, desc, cta] = labels[mode];
  const hasLetter = /[A-Za-z]/.test(values.password);
  const hasNumber = /[0-9]/.test(values.password);
  const hasLen = values.password.length >= 12 && values.password.length <= 72;

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (
      (mode === "register" || mode === "reset") &&
      (!hasLen || !hasLetter || !hasNumber)
    ) {
      setError(
        "Use 12–72 characters, including at least one letter and one number.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (mode === "login" || mode === "register") {
        await signIn(
          `/auth/${mode}`,
          mode === "login"
            ? { email: values.email.trim(), password: values.password }
            : {
                name: values.name.trim(),
                email: values.email.trim(),
                password: values.password,
              },
        );
        navigate(destination, { replace: true });
      } else {
        const { data } = await api.post(
          `/auth/${mode === "forgot" ? "forgot-password" : "reset-password"}`,
          mode === "forgot"
            ? { email: values.email.trim() }
            : { token: params.get("token") || "", password: values.password },
        );
        setSuccess(data.message);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const handleKeyState = (e) => {
    if (typeof e.getModifierState === "function") {
      setCapsLock(e.getModifierState("CapsLock"));
    }
  };

  return (
    <div className="nx-auth-shell">
      {/* Left Cosmic Observatory Panel */}
      <aside className="nx-auth-cosmos">
        <DeepCosmosCanvas className="nx-auth-bg" showLimb={false} />
        <div className="nx-auth-cosmos-top">
          <Brand />
          <Link to="/" className="nx-back-pill">
            <ArrowLeft size={14} /> Home
          </Link>
        </div>

        <div className="nx-auth-center">
          <div className="nx-globe-frame">
            <OrbitalSphereCanvas size={230} />
          </div>
          <span className="nx-kicker">
            {mode === "register"
              ? "LAUNCH SEQUENCE"
              : mode === "login"
                ? "MISSION CONTROL"
                : "KEYSTONE RECOVERY"}
          </span>
          <h2>
            {mode === "register"
              ? "Build your skills in orbit."
              : "Pick up right where you left off."}
          </h2>
          <p>
            Track daily study sprints like GitHub commits, verify class
            attendance with rotating QR codes, and ship portfolio projects.
          </p>

          <div className="nx-auth-highlights">
            <div>
              <Flame size={15} />
              <span>365-Day Study Graph</span>
            </div>
            <div>
              <Compass size={15} />
              <span>Adaptive Roadmaps</span>
            </div>
            <div>
              <QrCode size={15} />
              <span>60s QR Attendance</span>
            </div>
            <div>
              <Sparkles size={15} />
              <span>Grounded AI Mentor</span>
            </div>
          </div>
        </div>

        <div className="nx-auth-foot">
          <span>Encrypted HttpOnly Sessions · Role-Isolated Workspace</span>
        </div>
      </aside>

      {/* Right Workspace Form Panel */}
      <main className="nx-auth-main">
        <header className="nx-auth-topbar">
          <div className="nx-auth-mobile-brand">
            <Brand />
          </div>
          <div className="nx-auth-top-actions">
            <Link to="/" className="nx-mobile-home">
              <ArrowLeft size={14} /> Home
            </Link>
            <AppearanceSwitch />
          </div>
        </header>

        <div className="nx-auth-card-wrap">
          <div className="nx-auth-card">
            {(mode === "login" || mode === "register") && (
              <div
                className="auth-mode-tabs"
                role="tablist"
                aria-label="Authentication mode"
              >
                <Link
                  to="/login"
                  role="tab"
                  aria-selected={mode === "login"}
                  className={mode === "login" ? "active" : ""}
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  role="tab"
                  aria-selected={mode === "register"}
                  className={mode === "register" ? "active" : ""}
                >
                  Create student account
                </Link>
              </div>
            )}

            <h1>{title}</h1>
            <p className="nx-auth-desc">{desc}</p>

            {success ? (
              <div className="success-block">
                <ShieldCheck size={28} />
                <h3>
                  {mode === "forgot" ? "Check your email" : "Password updated"}
                </h3>
                <p>{success}</p>
                <Link className="btn" to="/login">
                  Back to sign in <ArrowRight size={17} />
                </Link>
              </div>
            ) : (
              <form className="nx-auth-form" onSubmit={submit}>
                {mode === "register" && (
                  <Field
                    label="Full name"
                    required
                    autoComplete="name"
                    maxLength={100}
                    placeholder="Your full name"
                    value={values.name}
                    onChange={(e) => {
                      setError("");
                      setValues({ ...values, name: e.target.value });
                    }}
                  />
                )}
                {mode !== "reset" && (
                  <Field
                    label="College email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@college.edu"
                    value={values.email}
                    onChange={(e) => {
                      setError("");
                      setValues({ ...values, email: e.target.value });
                    }}
                  />
                )}
                {mode !== "forgot" && (
                  <Field label={mode === "reset" ? "New password" : "Password"}>
                    <div className="password-input">
                      <input
                        required
                        minLength={mode === "login" ? 1 : 12}
                        maxLength={72}
                        autoComplete={
                          mode === "login" ? "current-password" : "new-password"
                        }
                        type={show ? "text" : "password"}
                        value={values.password}
                        onKeyUp={handleKeyState}
                        onKeyDown={handleKeyState}
                        onChange={(e) => {
                          setError("");
                          setValues({ ...values, password: e.target.value });
                        }}
                        placeholder={
                          mode === "login"
                            ? "Enter your password"
                            : "Create a strong password"
                        }
                      />
                      <button
                        type="button"
                        aria-label={show ? "Hide password" : "Show password"}
                        onClick={() => setShow(!show)}
                      >
                        {show ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {capsLock && (
                      <small className="caps-warning">
                        <AlertTriangle size={12} /> Caps Lock is on
                      </small>
                    )}
                    {mode !== "login" && (
                      <div className="pwd-rules" aria-live="polite">
                        <span className={hasLen ? "ok" : ""}>
                          <Check size={12} /> 12+ chars
                        </span>
                        <span className={hasLetter ? "ok" : ""}>
                          <Check size={12} /> Letter
                        </span>
                        <span className={hasNumber ? "ok" : ""}>
                          <Check size={12} /> Number
                        </span>
                      </div>
                    )}
                  </Field>
                )}

                {mode === "login" && (
                  <div className="form-aside">
                    <span>HttpOnly signed session</span>
                    <Link to="/forgot-password">Forgot password?</Link>
                  </div>
                )}

                <ErrorBox message={error} />

                <Button
                  type="submit"
                  className="full"
                  loading={busy}
                  icon={ArrowRight}
                >
                  {cta}
                </Button>

                {mode === "register" && (
                  <p className="form-note">
                    Faculty and staff can sign in directly with the account
                    provided by their college.
                  </p>
                )}
              </form>
            )}

            <div className="auth-switch">
              {mode === "login" ? (
                <>
                  New to SmartClassroom?{" "}
                  <Link to="/register">Create a student account</Link>
                </>
              ) : mode === "register" ? (
                <>
                  Already have an account? <Link to="/login">Sign in</Link>
                </>
              ) : (
                <Link to="/login">Back to sign in</Link>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
