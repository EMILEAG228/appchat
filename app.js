// ============================================
// CONFIGURATION SUPABASE
// ============================================
const SUPABASE_URL = "https://lbfgwwbrjzpquacuzuzv.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_N1NcwKNcVmTEsUFZyNhjbg_RQqSLkcC";
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ============================================
// CONSTANTES GLOBALES
// ============================================
const MAX_MOTS_JOUR = 10000;
const STORAGE_KEY = "chatsphere_user";

// ============================================
// GESTION SESSION UTILISATEUR
// ============================================
function getCurrentUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function setCurrentUser(user) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
}

function clearCurrentUser() {
  localStorage.removeItem(STORAGE_KEY);
}

function requireAuth(redirectTo = "index.html") {
  const user = getCurrentUser();
  if (!user) {
    window.location.href = redirectTo;
    return null;
  }
  return user;
}

function requireAdmin() {
  const user = requireAuth();
  if (!user) return null;
  if (user.pseudo !== "admin" && user.role !== "admin") {
    window.location.href = "message.html";
    return null;
  }
  return user;
}

async function logout() {
  const user = getCurrentUser();
  if (user) {
    try {
      await supabaseClient.from("users").update({ is_online: false }).eq("id", user.id);
    } catch (e) {}
  }
  clearCurrentUser();
  window.location.href = "index.html";
}

// ============================================
// UTILITAIRES
// ============================================
function escapeHtml(text) {
  if (text == null) return "";
  const div = document.createElement("div");
  div.textContent = String(text);
  return div.innerHTML;
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now - d;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "À l'instant";
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function countWords(text) {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getInitial(name) {
  if (!name) return "?";
  return name.trim().charAt(0).toUpperCase();
}

function generatePublicId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "#";
  for (let i = 0; i < 6; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

// ============================================
// BADGES
// ============================================
function getBadgeHtml(badge) {
  if (!badge || badge === "aucun") return "";
  const map = {
    bleu: { color: "#3b82f6", icon: "fa-circle-check", label: "Vérifié" },
    or: { color: "#f59e0b", icon: "fa-crown", label: "Premium" },
    vert: { color: "#10b981", icon: "fa-shield-halved", label: "Staff" }
  };
  const b = map[badge];
  if (!b) return "";
  return `<span class="badge badge-${badge}" title="${b.label}" style="color:${b.color}"><i class="fa-solid ${b.icon}"></i></span>`;
}

function getBadgeLabel(badge) {
  const map = { bleu: "Bleu (Vérifié)", or: "Or (Premium)", vert: "Vert (Staff)", aucun: "Aucun" };
  return map[badge] || "Aucun";
}

// ============================================
// AVATAR
// ============================================
function getAvatarHtml(user, size = 44) {
  if (user && user.photo_profil && user.photo_profil.trim()) {
    return `<img src="${escapeHtml(user.photo_profil)}" alt="avatar" class="avatar" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;" onerror="this.onerror=null;this.style.display='none';this.nextElementSibling.style.display='flex';"><div class="avatar-fallback" style="display:none;width:${size}px;height:${size}px;border-radius:50%;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--primary),var(--secondary));color:#fff;font-weight:700;font-size:${Math.floor(size/2.2)}px;">${getInitial(user.nom || user.pseudo)}</div>`;
  }
  const name = user ? (user.nom || user.pseudo || "?") : "?";
  return `<div class="avatar-fallback" style="width:${size}px;height:${size}px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--primary),var(--secondary));color:#fff;font-weight:700;font-size:${Math.floor(size/2.2)}px;">${getInitial(name)}</div>`;
}

// ============================================
// SETTINGS (thème, logo, couleurs)
// ============================================
let _settingsCache = null;

async function loadSettings(force = false) {
  if (_settingsCache && !force) return _settingsCache;
  const { data, error } = await supabaseClient.from("settings").select("*").eq("id", 1).single();
  if (error || !data) {
    _settingsCache = {
      app_name: "ChatSphere",
      logo_url: "https://cdn-icons-png.flaticon.com/512/134/134914.png",
      hero_title: "Discutez avec le monde en temps réel",
      hero_text: "Une messagerie moderne, rapide et sécurisée.",
      hero_image: "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=1600",
      primary_color: "#6366f1",
      secondary_color: "#ec4899",
      footer_text: "© 2024 ChatSphere"
    };
    return _settingsCache;
  }
  _settingsCache = data;
  return data;
}

function applySettings(settings) {
  if (!settings) return;
  const root = document.documentElement;
  if (settings.primary_color) root.style.setProperty("--primary", settings.primary_color);
  if (settings.secondary_color) root.style.setProperty("--secondary", settings.secondary_color);
  // Logo & nom
  document.querySelectorAll("[data-app-name]").forEach(el => { el.textContent = settings.app_name || "ChatSphere"; });
  document.querySelectorAll("[data-app-logo]").forEach(el => {
    if (settings.logo_url) el.src = settings.logo_url;
  });
  document.querySelectorAll("[data-footer-text]").forEach(el => { el.textContent = settings.footer_text || ""; });
  document.title = settings.app_name || "ChatSphere";
}

async function initTheme() {
  const settings = await loadSettings();
  applySettings(settings);
  return settings;
}

// ============================================
// MOTS PAR JOUR
// ============================================
async function refreshWordQuota(user) {
  if (!user) return user;
  const today = new Date().toISOString().split("T")[0];
  const resetDate = user.date_reset_mots || null;
  if (resetDate !== today) {
    const { data, error } = await supabaseClient
      .from("users")
      .update({ mots_utilises: 0, date_reset_mots: today })
      .eq("id", user.id)
      .select()
      .single();
    if (!error && data) {
      setCurrentUser(data);
      return data;
    }
  }
  return user;
}

function getMotsRestants(user) {
  if (!user) return MAX_MOTS_JOUR;
  const used = user.mots_utilises || 0;
  return Math.max(0, MAX_MOTS_JOUR - used);
}

// ============================================
// REDIRECTION INDEX SI CONNECTÉ
// ============================================
function redirectIfLoggedIn() {
  const user = getCurrentUser();
  if (!user) return false;
  if (user.pseudo === "admin" || user.role === "admin") {
    window.location.href = "admin.html";
  } else {
    window.location.href = "message.html";
  }
  return true;
}

// ============================================
// NOTIFICATIONS TOAST
// ============================================
function showToast(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.style.cssText = "position:fixed;top:20px;right:20px;z-index:99999;display:flex;flex-direction:column;gap:10px;";
    document.body.appendChild(container);
  }
  const colors = {
    info: "linear-gradient(135deg,#6366f1,#8b5cf6)",
    success: "linear-gradient(135deg,#10b981,#059669)",
    error: "linear-gradient(135deg,#ef4444,#dc2626)",
    warning: "linear-gradient(135deg,#f59e0b,#d97706)"
  };
  const toast = document.createElement("div");
  toast.style.cssText = `background:${colors[type] || colors.info};color:#fff;padding:14px 20px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.3);font-family:inherit;font-size:14px;font-weight:500;max-width:340px;animation:slideIn .3s ease;`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(20px)";
    toast.style.transition = "all .3s";
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

// Inject toast animation
const _toastStyle = document.createElement("style");
_toastStyle.textContent = `@keyframes slideIn{from{transform:translateX(40px);opacity:0}to{transform:translateX(0);opacity:1}}`;
document.head.appendChild(_toastStyle);

// ============================================
// CALL MANAGER GLOBAL (partagé entre pages)
// ============================================
window.ChatSphere = {
  supabase: supabaseClient,
  getCurrentUser,
  setCurrentUser,
  clearCurrentUser,
  requireAuth,
  requireAdmin,
  logout,
  escapeHtml,
  formatDate,
  formatTime,
  countWords,
  getInitial,
  generatePublicId,
  getBadgeHtml,
  getBadgeLabel,
  getAvatarHtml,
  loadSettings,
  applySettings,
  initTheme,
  refreshWordQuota,
  getMotsRestants,
  redirectIfLoggedIn,
  showToast,
  MAX_MOTS_JOUR
};