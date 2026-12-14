import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { readImage } from "../lib/image";
import {
  UserRound,
  ShieldCheck,
  Sun,
  Moon,
  LockKeyhole,
  Save,
  Mail,
  GraduationCap,
  Compass,
} from "lucide-react";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import { api, useApi, errorMessage, setCsrf } from "../lib/api";
import { initials } from "../lib/format";
import {
  PageHeader,
  Panel,
  Field,
  Button,
  Badge,
  ErrorBox,
  DataState,
} from "../components/ui";
import ActivityTracker from "../components/ActivityTracker";
import { clearResumeDrafts } from "../career/useResumeDraft";
export default function Account({ settings = false }) {
  const { user, setUser } = useAuth(),
    { theme, toggleTheme, toast } = useUI(),
    me = useApi("/auth/me"),
    config = useApi("/settings"),
    navigate = useNavigate();
  const [name, setName] = useState(user.name),
    [bio, setBio] = useState(user.bio || ""),
    [photo, setPhoto] = useState(user.photo || ""),
    [processing, setProcessing] = useState(false),
    [passwords, setPasswords] = useState({ currentPassword: "", password: "" }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <PageHeader
        title={settings ? "Make yourself at home." : "A little about you."}
        description={
          settings
            ? "Personalize your workspace and keep your account secure."
            : "Your campus identity, all in one place."
        }
      />
      <div className="account-layout">
        <Panel className="profile-card">
          <span className="avatar large">
            {photo ? (
              <img src={photo} alt="Profile photo preview" />
            ) : (
              initials(user.name)
            )}
          </span>
          <h2>{user.name}</h2>
          <p className="profile-email">{user.email}</p>
          <Badge color="violet">{user.role}</Badge>
          {user.bio && <p className="prewrap profile-bio">{user.bio}</p>}
          {user.role === "student" && (
            <Link
              className="btn secondary small profile-pref-btn"
              to="/guidance?edit=1"
            >
              <Compass size={15} />
              <span>Edit learning preferences</span>
            </Link>
          )}
          <div className="profile-facts">
            <span>
              <ShieldCheck size={17} />
              Role managed by your college
            </span>
            <span>
              <Mail size={17} />
              College account
            </span>
            <span>
              <GraduationCap size={17} />
              {me.data?.profile?.department?.name || "Campus workspace"}
            </span>
            {me.data?.profile?.rollNumber && (
              <span>Roll number: {me.data.profile.rollNumber}</span>
            )}
            {me.data?.profile?.employeeId && (
              <span>Employee ID: {me.data.profile.employeeId}</span>
            )}
          </div>
        </Panel>
        <div className="account-forms">
          {!settings ? (
            <>
              <Panel
                title="Profile information"
                subtitle="Update how you appear in your workspace."
              >
                <form
                  className="form-fields"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError("");
                    try {
                      const r = await api.patch("/auth/profile", {
                        name,
                        bio,
                        photo,
                      });
                      setUser(r.data.user);
                      toast("Your profile is updated.");
                    } catch (e) {
                      setError(errorMessage(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Field
                    label="Full name"
                    required
                    value={name}
                    maxLength={100}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Field
                    label="College email"
                    value={user.email}
                    disabled
                    help="Contact your college administrator for account changes."
                  />
                  <label className="guide-field">
                    Bio
                    <textarea
                      rows={3}
                      maxLength={360}
                      value={bio}
                      placeholder="Tell us a little about yourself"
                      onChange={(e) => setBio(e.target.value)}
                    />
                    <small>{bio.length}/360</small>
                  </label>
                  <label className="guide-field">
                    Profile photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={processing || busy}
                      onChange={async (e) => {
                        const file = e.target.files[0];
                        e.target.value = "";
                        if (!file) return;
                        setProcessing(true);
                        setError("");
                        try {
                          setPhoto(await readImage(file));
                        } catch (err) {
                          setError(errorMessage(err));
                        } finally {
                          setProcessing(false);
                        }
                      }}
                    />
                    <small>JPG, PNG or WebP · up to 5 MB</small>
                  </label>
                  {photo && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={processing || busy}
                      onClick={() => setPhoto("")}
                    >
                      Remove photo
                    </Button>
                  )}
                  <ErrorBox message={error} />
                  <Button
                    type="submit"
                    loading={busy || processing}
                    icon={Save}
                  >
                    Save profile
                  </Button>
                </form>
              </Panel>
              <ActivityTracker compact />
            </>
          ) : (
            <>
              <Panel
                title="Appearance"
                subtitle="A comfortable space for your best work"
              >
                <div className="setting-row">
                  <div>
                    <h3>{theme === "light" ? "Light" : "Dark"} mode</h3>
                    <p className="muted">Saved on this device.</p>
                  </div>
                  <Button
                    variant="secondary"
                    icon={theme === "light" ? Moon : Sun}
                    onClick={toggleTheme}
                  >
                    Switch to {theme === "light" ? "dark" : "light"}
                  </Button>
                </div>
              </Panel>
              <Panel
                title="Change password"
                subtitle="Changing your password signs you out on every device"
              >
                <form
                  className="form-fields"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError("");
                    try {
                      await api.post("/auth/change-password", passwords);
                      setCsrf("");
                      setUser(null);
                      navigate("/login");
                      toast(
                        "Password changed. Sign in with your new password.",
                      );
                    } catch (e) {
                      setError(errorMessage(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Field
                    label="Current password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={passwords.currentPassword}
                    onChange={(e) =>
                      setPasswords({
                        ...passwords,
                        currentPassword: e.target.value,
                      })
                    }
                  />
                  <Field
                    label="New password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={72}
                    help="12–72 characters, including a letter and a number."
                    value={passwords.password}
                    onChange={(e) =>
                      setPasswords({ ...passwords, password: e.target.value })
                    }
                  />
                  <ErrorBox message={error} />
                  <Button type="submit" loading={busy} icon={LockKeyhole}>
                    Update password
                  </Button>
                </form>
              </Panel>
              <Panel title="Workspace features">
                <div className="setting-row">
                  <span>AI study assistant</span>
                  <Badge color={config.data?.aiEnabled ? "teal" : "neutral"}>
                    {config.data?.aiEnabled ? "Enabled" : "Not enabled"}
                  </Badge>
                </div>
                <div className="setting-row">
                  <span>Attachment size limit</span>
                  <span>{config.data?.uploadLimitMB || 10} MB</span>
                </div>
              </Panel>
              {user.role === "student" && (
                <Panel title="Career data">
                  <p>
                    Imports and PDF downloads expire after 24 hours. Saved
                    resumes, audits and skill projects stay private until you
                    delete them. A published review snapshot keeps its own copy.
                  </p>
                  <button
                    className="btn secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        !window.confirm(
                          "Delete all your career resumes and revisions, downloads, audits, applications, skill projects, career chats, discussions and shared snapshots? Your campus account and academic records will be retained.",
                        )
                      )
                        return;
                      setBusy(true);
                      try {
                        await api.delete("/career/my-data");
                        clearResumeDrafts();
                        toast("Your career data was deleted.");
                      } catch (e) {
                        toast(errorMessage(e), "error");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Delete my career data
                  </button>
                </Panel>
              )}
              {user.role === "admin" && <CareerOperations />}
            </>
          )}
        </div>
      </div>
    </>
  );
}
function CareerOperations() {
  const r = useApi("/career/operations");
  return (
    <Panel
      title="Career service health"
      action={<button onClick={r.reload}>Refresh</button>}
    >
      <DataState resource={r}>
        {r.data && (
          <>
            <p>
              Last 24 hours ·{" "}
              {Object.entries(r.data.queue)
                .map(([k, n]) => k + " " + n)
                .join(" · ") || "No document jobs"}
            </p>
            <p>Oldest queued · {Math.round(r.data.oldestQueuedMs / 1000)} s</p>
            {r.data.completedSample > 0 && (
              <p>
                Completion time across {r.data.completedSample} tasks · median{" "}
                {r.data.p50Ms} ms · p95 {r.data.p95Ms} ms
              </p>
            )}
            {r.data.ai && (
              <p>
                AI usage for {r.data.ai.month} · {r.data.ai.responses} responses
                · {r.data.ai.reportedTokens} provider-reported tokens ·{" "}
                {r.data.ai.reservedTokens} of {r.data.ai.tokenLimit} budget
                units reserved · {r.data.ai.webSearchReservations} public
                searches reserved
              </p>
            )}
            {r.data.sources.map((s) => (
              <p key={s.key}>
                {s.key} · {s.status} ·{" "}
                {s.successAt
                  ? new Date(s.successAt).toLocaleString()
                  : "Awaiting a successful check"}
              </p>
            ))}
          </>
        )}
      </DataState>
    </Panel>
  );
}
