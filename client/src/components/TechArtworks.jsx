import { useEffect, useRef } from "react";

/**
 * Full-bleed interactive Deep Space Canvas:
 * Multi-depth twinkling starfield, orbital meteor trails, subtle nebula bloom,
 * interactive cursor constellation lines, and glowing planetary limb arc.
 */
export function DeepCosmosCanvas({ className = "", showLimb = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || navigator.userAgent?.includes("jsdom")) return;
    let ctx;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!ctx) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let raf = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    const stars = Array.from({ length: 170 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.35 + Math.random() * 0.9,
      r: i % 11 === 0 ? 1.9 : 0.55 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      hue: i % 9 === 0 ? "gold" : i % 4 === 0 ? "cyan" : "ice",
    }));

    const satellites = [
      { angle: 0.4, speed: 0.0022, rX: 0.42, rY: 0.14, tilt: -0.18, color: "#2DD4BF" },
      { angle: 2.8, speed: 0.0015, rX: 0.52, rY: 0.19, tilt: 0.12, color: "#FBD784" },
    ];

    const meteors = [
      { x: 0.15, y: 0.12, life: 40, period: 320 },
      { x: 0.65, y: 0.08, life: 190, period: 360 },
    ];

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", resize);

    function onMove(e) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    }
    function onLeave() {
      pointer.active = false;
    }

    const host = canvas.parentElement;
    host?.addEventListener("mousemove", onMove);
    host?.addEventListener("mouseleave", onLeave);

    let t = 0;
    function frame() {
      t += 0.015;
      ctx.clearRect(0, 0, width, height);

      // Ambient cosmic nebula glow
      const neb1 = ctx.createRadialGradient(
        width * 0.72,
        height * 0.24,
        10,
        width * 0.72,
        height * 0.24,
        Math.max(width, height) * 0.55,
      );
      neb1.addColorStop(0, "rgba(34, 211, 238, 0.10)");
      neb1.addColorStop(0.45, "rgba(99, 102, 241, 0.05)");
      neb1.addColorStop(1, "rgba(5, 9, 17, 0)");
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, width, height);

      const neb2 = ctx.createRadialGradient(
        width * 0.25,
        height * 0.42,
        10,
        width * 0.25,
        height * 0.42,
        Math.max(width, height) * 0.45,
      );
      neb2.addColorStop(0, "rgba(57, 211, 83, 0.07)");
      neb2.addColorStop(1, "rgba(5, 9, 17, 0)");
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, width, height);

      // Stars & interactive cursor constellation web
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!reduced) {
          s.y = (s.y - 0.00008 * s.z + 1) % 1;
        }
        const px = s.x * width;
        const py = s.y * height;
        const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.4 + s.phase));

        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fillStyle =
          s.hue === "gold"
            ? `rgba(251, 215, 132, ${alpha})`
            : s.hue === "cyan"
              ? `rgba(45, 212, 191, ${alpha})`
              : `rgba(226, 232, 240, ${alpha * 0.85})`;
        ctx.fill();

        if (pointer.active) {
          const dist = Math.hypot(px - pointer.x, py - pointer.y);
          if (dist < 145) {
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle =
              s.hue === "gold"
                ? `rgba(251, 215, 132, ${(1 - dist / 145) * 0.35})`
                : `rgba(45, 212, 191, ${(1 - dist / 145) * 0.32})`;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }
      }

      // Glowing planetary limb arc at the lower horizon (SpaceX / Earth-from-orbit effect)
      if (showLimb) {
        const cx = width * 0.5;
        const radius = Math.max(width * 0.92, 900);
        const cy = height * 0.72 + radius;

        // Atmospheric rim glow
        const limbGrad = ctx.createRadialGradient(
          cx,
          cy,
          radius - 28,
          cx,
          cy,
          radius + 65,
        );
        limbGrad.addColorStop(0, "rgba(5, 9, 17, 1)");
        limbGrad.addColorStop(0.32, "rgba(45, 212, 191, 0.32)");
        limbGrad.addColorStop(0.55, "rgba(56, 189, 248, 0.14)");
        limbGrad.addColorStop(1, "rgba(5, 9, 17, 0)");

        ctx.beginPath();
        ctx.arc(cx, cy, radius + 65, Math.PI * 1.15, Math.PI * 1.85);
        ctx.fillStyle = limbGrad;
        ctx.fill();

        // Crisp glowing horizon line
        ctx.beginPath();
        ctx.arc(cx, cy, radius, Math.PI * 1.18, Math.PI * 1.82);
        ctx.strokeStyle = "rgba(94, 234, 212, 0.45)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Orbiting telemetry nodes above the horizon
        for (const sat of satellites) {
          if (!reduced) sat.angle += sat.speed;
          const ox = width * 0.5 + Math.cos(sat.angle) * (width * sat.rX);
          const oy =
            height * 0.38 +
            Math.sin(sat.angle) * (height * sat.rY) +
            Math.cos(sat.angle) * sat.tilt * 60;
          if (oy < height * 0.72) {
            ctx.beginPath();
            ctx.arc(ox, oy, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = sat.color;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(ox, oy, 7, 0, Math.PI * 2);
            ctx.strokeStyle =
              sat.color === "#FBD784"
                ? "rgba(251, 215, 132, 0.28)"
                : "rgba(45, 212, 191, 0.28)";
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }

      // Shooting meteors
      if (!reduced) {
        for (const m of meteors) {
          m.life = (m.life + 1) % m.period;
          if (m.life < 58) {
            const p = m.life / 58;
            const sx = (m.x + p * 0.24) * width;
            const sy = (m.y + p * 0.14) * height;
            const tx = sx - 72;
            const ty = sy - 38;
            const g = ctx.createLinearGradient(tx, ty, sx, sy);
            g.addColorStop(0, "rgba(45, 212, 191, 0)");
            g.addColorStop(1, `rgba(226, 248, 255, ${Math.sin(p * Math.PI) * 0.9})`);
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(sx, sy);
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      }

      if (!reduced) raf = requestAnimationFrame(frame);
    }

    frame();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      host?.removeEventListener("mousemove", onMove);
      host?.removeEventListener("mouseleave", onLeave);
    };
  }, [showLimb]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}

/**
 * Interactive 3D-Projected Rotating Wireframe Telemetry Globe + Orbital Rings
 * Used on Auth Mission Airlock & Space Lab Widgets.
 */
export function OrbitalSphereCanvas({ className = "", size = 280 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || navigator.userAgent?.includes("jsdom")) return;
    let ctx;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!ctx) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fibonacci sphere points
    const count = 90;
    const pts = Array.from({ length: count }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        x: Math.sin(phi) * Math.cos(theta),
        y: Math.cos(phi),
        z: Math.sin(phi) * Math.sin(theta),
        accent: i % 11 === 0 ? "#FBD784" : i % 5 === 0 ? "#39D353" : "#2DD4BF",
      };
    });

    let rot = 0.4;
    let raf = 0;

    function render() {
      if (!reduced) rot += 0.0055;
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const R = size * 0.32;

      // Ambient glow
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 1.45);
      glow.addColorStop(0, "rgba(45, 212, 191, 0.22)");
      glow.addColorStop(0.6, "rgba(56, 189, 248, 0.06)");
      glow.addColorStop(1, "rgba(5, 9, 17, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Tilted orbital ellipse tracks
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.35);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.38, R * 0.42, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(45, 212, 191, 0.34)";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Orbiting satellite beacon on ring 1
      const satX = Math.cos(rot * 2.1) * R * 1.38;
      const satY = Math.sin(rot * 2.1) * R * 0.42;
      ctx.beginPath();
      ctx.arc(satX, satY, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#FBD784";
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.24, R * 0.34, 0, 0, Math.PI * 2);
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = "rgba(251, 215, 132, 0.28)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Project & sort 3D sphere points
      const projected = pts.map((p) => {
        const x1 = p.x * Math.cos(rot) - p.z * Math.sin(rot);
        const z1 = p.x * Math.sin(rot) + p.z * Math.cos(rot);
        const y1 = p.y * Math.cos(0.28) - z1 * Math.sin(0.28);
        const z2 = p.y * Math.sin(0.28) + z1 * Math.cos(0.28);
        const depth = (z2 + 1.4) / 2.4;
        return {
          sx: cx + x1 * R,
          sy: cy + y1 * R,
          z: z2,
          depth,
          accent: p.accent,
        };
      });

      projected.sort((a, b) => a.z - b.z);

      // Draw subtle mesh edges on front hemisphere
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        if (a.z < -0.1) continue;
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          if (b.z < -0.1) continue;
          const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy);
          if (dist < R * 0.44) {
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.strokeStyle = `rgba(45, 212, 191, ${(1 - dist / (R * 0.44)) * 0.22})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }

      // Draw points
      for (const p of projected) {
        const alpha = Math.max(0.14, Math.min(0.95, p.depth));
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, p.z > 0.2 ? 2.1 : 1.25, 0, Math.PI * 2);
        ctx.fillStyle =
          p.accent === "#FBD784"
            ? `rgba(251, 215, 132, ${alpha})`
            : p.accent === "#39D353"
              ? `rgba(57, 211, 83, ${alpha})`
              : `rgba(45, 212, 191, ${alpha})`;
        ctx.fill();
      }

      if (!reduced) raf = requestAnimationFrame(render);
    }

    render();
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

/**
 * Clean minimal Space-Tech Course Cover Art for Dashboard Course Shelf
 */
export function CourseCoverArt({ variant = 0 }) {
  const configs = [
    { a: "#2DD4BF", b: "#39D353", bg1: "#0B1D2D", bg2: "#060F19" },
    { a: "#38BDF8", b: "#FBD784", bg1: "#0D1A2F", bg2: "#070E1A" },
    { a: "#A78BFA", b: "#2DD4BF", bg1: "#141830", bg2: "#080B16" },
  ];
  const c = configs[variant % configs.length];
  return (
    <svg viewBox="0 0 320 180" className="course-cover-svg" aria-hidden="true">
      <defs>
        <linearGradient id={`cc-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c.bg1} />
          <stop offset="100%" stopColor={c.bg2} />
        </linearGradient>
        <radialGradient id={`cg-${variant}`} cx="74%" cy="46%" r="52%">
          <stop offset="0%" stopColor={c.a} stopOpacity="0.28" />
          <stop offset="100%" stopColor={c.bg2} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#cc-${variant})`} />
      <rect width="320" height="180" fill={`url(#cg-${variant})`} />
      <g stroke={c.a} strokeOpacity="0.12" strokeWidth="1" fill="none">
        <path d="M0 45 H320 M0 90 H320 M0 135 H320 M80 0 V180 M160 0 V180 M240 0 V180" />
      </g>
      <g fill="#F1F5F9" opacity="0.6">
        <circle cx="38" cy="34" r="1.2" />
        <circle cx="114" cy="24" r="1.4" fill={c.a} />
        <circle cx="284" cy="36" r="1.3" fill={c.b} />
        <circle cx="64" cy="146" r="1.1" />
      </g>
      <g transform="translate(228, 86)">
        <ellipse
          rx="72"
          ry="21"
          transform="rotate(-18)"
          fill="none"
          stroke={c.a}
          strokeOpacity="0.45"
          strokeWidth="1.3"
        />
        <circle r="28" fill={c.bg1} stroke={c.a} strokeWidth="1.4" />
        <circle cx="48" cy="-21" r="3.5" fill={c.b} />
      </g>
      <path
        d="M22 146 Q116 124 214 54"
        fill="none"
        stroke={c.a}
        strokeWidth="1.8"
        strokeOpacity="0.72"
        strokeDasharray="4 4"
      />
    </svg>
  );
}
