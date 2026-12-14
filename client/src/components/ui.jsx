import { useState, useEffect, useRef } from "react";
import {
  X,
  Search,
  LoaderCircle,
  Inbox,
  AlertCircle,
  ArrowRight,
  Plus,
} from "lucide-react";
import { errorMessage } from "../lib/api";
import { useUI } from "../context/UI";
export function Button({
  children,
  variant = "",
  loading = false,
  icon: Icon,
  ...props
}) {
  return (
    <button
      {...props}
      className={`btn ${variant} ${props.className || ""}`}
      disabled={loading || props.disabled}
    >
      {loading ? (
        <LoaderCircle size={17} className="spin" />
      ) : (
        Icon && <Icon size={17} />
      )}
      <span>{children}</span>
    </button>
  );
}
export function PageHeader({
  eyebrow,
  title,
  description,
  children,
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export function Badge({ children, color = "neutral" }) {
  return <span className={`badge ${color}`}>{children}</span>;
}
export function SearchBox({ value, onChange, placeholder = "Search..." }) {
  return (
    <label className="search-box">
      <Search size={18} />
      <input
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}
export function Empty({
  title = "Nothing here yet",
  description = "New items will appear here when they are available.",
  children,
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Inbox size={26} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function ErrorBox({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={18} />
      <span>{message}</span>
      {onRetry && <button onClick={onRetry}>Retry</button>}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle size={24} className="spin" />
      <span>Loading your workspace…</span>
    </div>
  );
}
export function DataState({ resource, children }) {
  if (resource.loading && !resource.data) return <Loading />;
  if (resource.error)
    return <ErrorBox message={resource.error} onRetry={resource.reload} />;
  return children;
}
export function Panel({ title, subtitle, action, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Stat({
  label,
  value,
  suffix,
  caption,
  icon: Icon,
  color = "violet",
}) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span>{label}</span>
        <div className={`icon-box ${color}`}>{Icon && <Icon size={20} />}</div>
      </div>
      <div className="stat-value">
        {value ?? "—"}
        <span>{suffix}</span>
      </div>
      <p>{caption}</p>
    </div>
  );
}
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef();
  useEffect(() => {
    const previous = document.activeElement;
    const el = ref.current;
    const focusables = () =>
      [...el.querySelectorAll("button,input,select,textarea,a[href]")].filter(
        (n) => !n.disabled,
      );
    focusables()[0]?.focus();
    function key(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const nodes = focusables();
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${wide ? "wide" : ""}`}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Field({ label, help, children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children || <input {...props} />} {help && <small>{help}</small>}
    </label>
  );
}
export function FormModal({
  title,
  fields,
  initial = {},
  onClose,
  onSubmit,
  submitLabel = "Save changes",
  children,
}) {
  const [values, setValues] = useState(() =>
      Object.fromEntries(
        fields.map((f) => [
          f.name,
          initial[f.name] ?? f.default ?? (f.type === "checkbox" ? false : ""),
        ]),
      ),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { ...values };
      for (const f of fields)
        if (body[f.name] === "" && !f.required) delete body[f.name];
      await onSubmit(body);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-fields">
          {fields.map((f) => (
            <Field key={f.name} label={f.label} help={f.help}>
              {f.type === "select" ? (
                <select
                  required={f.required}
                  value={values[f.name]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                >
                  <option value="">Select {f.label.toLowerCase()}</option>
                  {f.options?.map((o) => (
                    <option key={o.value ?? o} value={o.value ?? o}>
                      {o.label ?? o}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  required={f.required}
                  maxLength={f.maxLength || 10000}
                  rows={f.rows || 4}
                  value={values[f.name]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                />
              ) : f.type === "checkbox" ? (
                <input
                  type="checkbox"
                  checked={values[f.name]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.checked }))
                  }
                />
              ) : f.type === "file" ? (
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.txt"
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.files[0] }))
                  }
                />
              ) : (
                <input
                  type={f.type || "text"}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  maxLength={f.maxLength || 200}
                  required={f.required}
                  placeholder={f.placeholder}
                  autoComplete={f.autoComplete}
                  value={values[f.name]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                />
              )}
            </Field>
          ))}
          {children}
          <ErrorBox message={error} />
        </div>
        <div className="modal-footer">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function Confirm({ title, description, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal title={title} onClose={onClose}>
      <div className="form-fields">
        <p>{description}</p>
        <ErrorBox message={error} />
      </div>
      <div className="modal-footer">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Confirm
        </Button>
      </div>
    </Modal>
  );
}
export function Table({ headers, children }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function CourseSelect({ courses, value, onChange, all = true }) {
  return (
    <select
      className="filter-select"
      aria-label="Filter by course"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {all && <option value="">All courses</option>}
      {courses.map((c) => (
        <option key={c._id} value={c._id}>
          {c.code} · {c.title}
        </option>
      ))}
    </select>
  );
}
export function useAction() {
  const { toast } = useUI();
  return async (fn, message) => {
    try {
      await fn();
      if (message) toast(message);
      return true;
    } catch (e) {
      toast(errorMessage(e), "error");
      return false;
    }
  };
}
