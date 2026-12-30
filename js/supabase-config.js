/**
 * Supabase Client Configuration
 * ---------------------------------------------------------------------------
 * Replace the two placeholders below with your project credentials from:
 * Supabase Dashboard -> Project Settings -> API
 *
 * SECURITY WARNING:
 * ONLY use your project's public `anon` (publishable) key here.
 * NEVER place a `service_role` key inside frontend JavaScript files.
 */

const SUPABASE_CONFIG = Object.freeze({
  SUPABASE_URL: "https://tsfzkqtvkvizwjxsdnom.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_6LVHAfdl5hiKQQo6ds2HvA_zQnCOuy7",
  STORAGE_BUCKET: "applicant-photos",
  REALTIME_CHANNEL: "portal-updates",
});

/**
 * Checks whether real Supabase project credentials have been configured.
 * @returns {boolean}
 */
function isSupabaseConfigured() {
  const url = String(SUPABASE_CONFIG.SUPABASE_URL || "").trim();
  const key = String(SUPABASE_CONFIG.SUPABASE_ANON_KEY || "").trim();

  if (!url || !key) return false;
  if (
    url.includes("YOUR_SUPABASE_URL") ||
    key.includes("YOUR_SUPABASE_ANON_KEY")
  ) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Creates (and caches) the Supabase browser client via the official CDN global.
 * @returns {object|null}
 */
let cachedSupabaseClient = null;

function getSupabaseClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (cachedSupabaseClient) {
    return cachedSupabaseClient;
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("Supabase JavaScript client CDN failed to load.");
    return null;
  }

  cachedSupabaseClient = window.supabase.createClient(
    SUPABASE_CONFIG.SUPABASE_URL,
    SUPABASE_CONFIG.SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  );

  return cachedSupabaseClient;
}

/**
 * Validates that a URL is safe to use inside <img src> or <a href>.
 * Blocks javascript:, data:text/html, vbscript:, etc.
 * @param {string|null|undefined} rawUrl
 * @returns {string|null}
 */
function sanitizeSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith("/src/assets/") ||
    trimmed.startsWith("./src/assets/")
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Formats an ISO timestamp into a clean human-readable date string.
 * @param {string|null|undefined} isoString
 * @returns {string}
 */
function formatPortalDate(isoString) {
  if (!isoString) return "Not yet provided";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Not yet provided";
  return date.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Formats an ISO timestamp with date and time for audit logs and detail panels.
 * @param {string|null|undefined} isoString
 * @returns {string}
 */
function formatPortalDateTime(isoString) {
  if (!isoString) return "Not yet provided";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Not yet provided";
  return date.toLocaleString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Computes two-letter initials from an applicant name for avatar fallbacks.
 * @param {string|null|undefined} fullName
 * @returns {string}
 */
function getNameInitials(fullName) {
  if (!fullName || typeof fullName !== "string") return "CA";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Displays a crisp Canadian Flag inline SVG element (accurate 11-point maple leaf).
 * @param {string} extraClass
 * @returns {SVGElement}
 */
function createCanadaFlagSvg(extraClass) {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 64 32");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Flag of Canada");
  if (extraClass) svg.setAttribute("class", extraClass);

  const leftBar = document.createElementNS(svgNS, "rect");
  leftBar.setAttribute("x", "0");
  leftBar.setAttribute("y", "0");
  leftBar.setAttribute("width", "16");
  leftBar.setAttribute("height", "32");
  leftBar.setAttribute("fill", "#D80621");

  const centerBar = document.createElementNS(svgNS, "rect");
  centerBar.setAttribute("x", "16");
  centerBar.setAttribute("y", "0");
  centerBar.setAttribute("width", "32");
  centerBar.setAttribute("height", "32");
  centerBar.setAttribute("fill", "#FFFFFF");

  const rightBar = document.createElementNS(svgNS, "rect");
  rightBar.setAttribute("x", "48");
  rightBar.setAttribute("y", "0");
  rightBar.setAttribute("width", "16");
  rightBar.setAttribute("height", "32");
  rightBar.setAttribute("fill", "#D80621");

  const leaf = document.createElementNS(svgNS, "path");
  leaf.setAttribute("fill", "#D80621");
  leaf.setAttribute(
    "d",
    "M32 5.2L30.2 9.4l-1.9-.9.8 5.2-3.4-2.9-.8 1.5-2.7-.8.9 2.9-1.2.8 4.2 3.4-.5 1.5 5.4-.5-.3 5.2h1.6l-.3-5.2 5.4.5-.5-1.5 4.2-3.4-1.2-.8.9-2.9-2.7.8-.8-1.5-3.4 2.9.8-5.2-1.9.9L32 5.2z",
  );

  svg.appendChild(leftBar);
  svg.appendChild(centerBar);
  svg.appendChild(rightBar);
  svg.appendChild(leaf);
  return svg;
}

window.CanadaPortalConfig = {
  SUPABASE_CONFIG,
  isSupabaseConfigured,
  getSupabaseClient,
  sanitizeSafeUrl,
  formatPortalDate,
  formatPortalDateTime,
  getNameInitials,
  createCanadaFlagSvg,
};
