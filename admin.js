(function () {
  const admin = ChatSphere.requireAdmin();
  if (!admin) return;

  const sb = ChatSphere.supabase;
  const $ = id => document.getElementById(id);
  let allUsers = [];
  let allMessages = [];
  let allRequests = [];

  async function init() {
    await ChatSphere.initTheme();
    setupNav();
    setupEvents();
    await loadDashboard();
    await loadUsers();
    await loadMessages();
    await loadRequests();
    await loadSettingsForm();
  }

  // ===== NAV =====
  function setupNav() {
    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        document.querySelectorAll(".admin-section").forEach(s => s.classList.remove("active"));
        $("section-" + btn.dataset.section).classList.add("active");
      });
    });
  }

  function setupEvents() {
    $("btn-logout").addEventListener("click", async () => {
      if (confirm("Se déconnecter ?")) await ChatSphere.logout();
    });
    $("user-search").addEventListener("input", e => renderUsers(e.target.value.trim().toLowerCase()));

    // Modal
    $("modal-close").addEventListener("click", closeModal);
    $("modal-cancel").addEventListener("click", closeModal);
    $("form-user-edit").addEventListener("submit", saveUserEdit);
    $("user-modal").addEventListener("click", e => {
      if (e.target.id === "user-modal") closeModal();
    });

    // Settings
    $("s-primary_color_picker").addEventListener("input", e => { $("s-primary_color").value = e.target.value; });
    $("s-secondary_color_picker").addEventListener("input", e => { $("s-secondary_color").value = e.target.value; });
    $("s-primary_color").addEventListener("input", e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) $("s-primary_color_picker").value = e.target.value; });
    $("s-secondary_color").addEventListener("input", e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) $("s-secondary_color_picker").value = e.target.value; });
    $("form-settings").addEventListener("submit", saveSettings);
  }

  // ===== DASHBOARD =====
  async function loadDashboard() {
    const { count: usersCount } = await sb.from("users").select("*", { count: "exact", head: true });
    const { count: messagesCount } = await sb.from("messages").select("*", { count: "exact", head: true });
    const today = new Date().toISOString().split("T")[0];
    const { count: todayCount } = await sb.from("messages").select("*", { count: "exact", head: true }).gte("created_at", today);
    const { count: pendingCount } = await sb.from("friend_requests").select("*", { count: "exact", head: true }).eq("status", "pending");

    $("stat-users").textContent = usersCount || 0;
    $("stat-messages").textContent = messagesCount || 0;
    $("stat-today").textContent = todayCount || 0;
    $("stat-pending").textContent = pendingCount || 0;
  }

  // ===== USERS =====
  async function loadUsers() {
    const { data } = await sb.from("users").select("*").order("created_at", { ascending: false });
    allUsers = data || [];
    renderUsers("");
  }

  function renderUsers(search) {
    let list = allUsers;
    if (search) {
      list = allUsers.filter(u =>
        (u.nom || "").toLowerCase().includes(search) ||
        (u.pseudo || "").toLowerCase().includes(search) ||
        (u.public_id || "").toLowerCase().includes(search)
      );
    }
    const tbody = $("users-tbody");
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-dim);">Aucun utilisateur.</td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(u => `
      <tr>
        <td class="tbl-avatar">${ChatSphere.getAvatarHtml(u, 36)}</td>
        <td>${ChatSphere.escapeHtml(u.nom)}${u.is_banned ? ' <span class="status-tag refused">Banni</span>' : ''}</td>
        <td>@${ChatSphere.escapeHtml(u.pseudo)}</td>
        <td><span style="color:var(--primary);font-weight:600;">${ChatSphere.escapeHtml(u.public_id)}</span></td>
        <td><span class="badge-tag ${u.badge || 'aucun'}">${ChatSphere.getBadgeLabel(u.badge)}</span></td>
        <td>${ChatSphere.formatDate(u.created_at)}</td>
        <td>${u.mots_utilises || 0} / ${ChatSphere.MAX_MOTS_JOUR}</td>
        <td>
          <div class="action-btns">
            <button class="act-btn edit" title="Modifier" data-edit="${u.id}"><i class="fa-solid fa-pen"></i></button>
            <button class="act-btn reset" title="Réinitialiser mots" data-reset="${u.id}"><i class="fa-solid fa-rotate"></i></button>
            <button class="act-btn ban" title="${u.is_banned ? 'Débannir' : 'Bannir'}" data-ban="${u.id}" data-banned="${u.is_banned}"><i class="fa-solid fa-${u.is_banned ? 'unlock' : 'ban'}"></i></button>
            <button class="act-btn delete" title="Supprimer" data-delete="${u.id}"><i class="fa-solid fa-trash"></i></button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => openUserEdit(b.dataset.edit)));
    tbody.querySelectorAll("[data-reset]").forEach(b => b.addEventListener("click", () => resetUserWords(b.dataset.reset)));
    tbody.querySelectorAll("[data-ban]").forEach(b => b.addEventListener("click", () => toggleBan(b.dataset.ban, b.dataset.banned === "true")));
    tbody.querySelectorAll("[data-delete]").forEach(b => b.addEventListener("click", () => deleteUser(b.dataset.delete)));
  }

  function openUserEdit(userId) {
    const u = allUsers.find(x => x.id === userId);
    if (!u) return;
    $("mu-id").value = u.id;
    $("mu-nom").value = u.nom || "";
    $("mu-pseudo").value = u.pseudo || "";
    $("mu-password").value = u.password || "";
    $("mu-photo").value = u.photo_profil || "";
    $("mu-bio").value = u.bio || "";
    $("mu-badge").value = u.badge || "aucun";
    $("mu-mots").value = u.mots_utilises || 0;
    $("user-modal").classList.remove("hidden");
  }

  function closeModal() {
    $("user-modal").classList.add("hidden");
  }

  async function saveUserEdit(e) {
    e.preventDefault();
    const id = $("mu-id").value;
    const payload = {
      nom: $("mu-nom").value.trim(),
      pseudo: $("mu-pseudo").value.trim().toLowerCase(),
      password: $("mu-password").value,
      photo_profil: $("mu-photo").value.trim(),
      bio: $("mu-bio").value.trim(),
      badge: $("mu-badge").value,
      mots_utilises: parseInt($("mu-mots").value) || 0
    };

    if (!payload.nom || !payload.pseudo || !payload.password) {
      ChatSphere.showToast("Nom, pseudo et mot de passe requis", "error");
      return;
    }

    const { error } = await sb.from("users").update(payload).eq("id", id);
    if (error) {
      ChatSphere.showToast("Erreur : " + error.message, "error");
      return;
    }
    ChatSphere.showToast("Utilisateur mis à jour", "success");
    closeModal();
    await loadUsers();
    await loadDashboard();
  }

  async function resetUserWords(userId) {
    if (!confirm("Réinitialiser les mots utilisés aujourd'hui à 0 ?")) return;
    const today = new Date().toISOString().split("T")[0];
    await sb.from("users").update({ mots_utilises: 0, date_reset_mots: today }).eq("id", userId);
    ChatSphere.showToast("Compteur réinitialisé", "success");
    await loadUsers();
  }

  async function toggleBan(userId, currentlyBanned) {
    const action = currentlyBanned ? "débannir" : "bannir";
    if (!confirm(`Voulez-vous ${action} cet utilisateur ?`)) return;
    await sb.from("users").update({ is_banned: !currentlyBanned }).eq("id", userId);
    ChatSphere.showToast(currentlyBanned ? "Utilisateur débanni" : "Utilisateur banni", "success");
    await loadUsers();
  }

  async function deleteUser(userId) {
    if (!confirm("Supprimer DÉFINITIVEMENT cet utilisateur et toutes ses données ?")) return;
    const { error } = await sb.from("users").delete().eq("id", userId);
    if (error) {
      ChatSphere.showToast("Erreur suppression", "error");
      return;
    }
    ChatSphere.showToast("Utilisateur supprimé", "success");
    await loadUsers();
    await loadDashboard();
  }

  // ===== MESSAGES =====
  async function loadMessages() {
    const { data } = await sb.from("messages").select("*").order("created_at", { ascending: false }).limit(200);
    allMessages = data || [];
    await renderMessages();
  }

  async function renderMessages() {
    const tbody = $("messages-tbody");
    if (allMessages.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;color:var(--text-dim);">Aucun message.</td></tr>`;
      return;
    }
    // Charger les noms d'utilisateurs
    const userIds = [...new Set(allMessages.flatMap(m => [m.sender_id, m.receiver_id]))];
    const { data: users } = await sb.from("users").select("id,nom,pseudo,public_id").in("id", userIds);
    const userMap = {};
    (users || []).forEach(u => userMap[u.id] = u);

    tbody.innerHTML = allMessages.map(m => {
      const s = userMap[m.sender_id];
      const r = userMap[m.receiver_id];
      const sName = s ? `${ChatSphere.escapeHtml(s.nom)} (@${ChatSphere.escapeHtml(s.pseudo)})` : "Utilisateur supprimé";
      const rName = r ? `${ChatSphere.escapeHtml(r.nom)} (@${ChatSphere.escapeHtml(r.pseudo)})` : "Utilisateur supprimé";
      return `
        <tr>
          <td>${sName}</td>
          <td>${rName}</td>
          <td><div class="msg-preview" title="${ChatSphere.escapeHtml(m.content)}">${ChatSphere.escapeHtml(m.content)}</div></td>
          <td>${ChatSphere.formatDate(m.created_at)}</td>
          <td>
            <button class="act-btn delete" title="Supprimer" data-delmsg="${m.id}"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("[data-delmsg]").forEach(b => {
      b.addEventListener("click", async () => {
        if (!confirm("Supprimer ce message ?")) return;
        await sb.from("messages").delete().eq("id", b.dataset.delmsg);
        ChatSphere.showToast("Message supprimé", "success");
        await loadMessages();
        await loadDashboard();
      });
    });
  }

  // ===== REQUESTS =====
  async function loadRequests() {
    const { data } = await sb.from("friend_requests").select("*").order("created_at", { ascending: false });
    allRequests = data || [];
    await renderRequests();
  }

  async function renderRequests() {
    const tbody = $("requests-tbody");
    if (allRequests.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;color:var(--text-dim);">Aucune invitation.</td></tr>`;
      return;
    }
    const userIds = [...new Set(allRequests.flatMap(r => [r.sender_id, r.receiver_id]))];
    const { data: users } = await sb.from("users").select("id,nom,pseudo,public_id").in("id", userIds);
    const userMap = {};
    (users || []).forEach(u => userMap[u.id] = u);

    tbody.innerHTML = allRequests.map(r => {
      const s = userMap[r.sender_id];
      const rec = userMap[r.receiver_id];
      const sName = s ? `${ChatSphere.escapeHtml(s.nom)} (@${ChatSphere.escapeHtml(s.pseudo)})` : "Utilisateur supprimé";
      const rName = rec ? `${ChatSphere.escapeHtml(rec.nom)} (@${ChatSphere.escapeHtml(rec.pseudo)})` : "Utilisateur supprimé";
      return `
        <tr>
          <td>${sName}</td>
          <td>${rName}</td>
          <td><span class="status-tag ${r.status}">${r.status}</span></td>
          <td>${ChatSphere.formatDate(r.created_at)}</td>
          <td>
            <button class="act-btn delete" title="Supprimer" data-delreq="${r.id}"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("[data-delreq]").forEach(b => {
      b.addEventListener("click", async () => {
        if (!confirm("Supprimer cette invitation ?")) return;
        await sb.from("friend_requests").delete().eq("id", b.dataset.delreq);
        ChatSphere.showToast("Invitation supprimée", "success");
        await loadRequests();
        await loadDashboard();
      });
    });
  }

  // ===== SETTINGS =====
  async function loadSettingsForm() {
    const s = await ChatSphere.loadSettings(true);
    $("s-app_name").value = s.app_name || "";
    $("s-logo_url").value = s.logo_url || "";
    $("s-hero_title").value = s.hero_title || "";
    $("s-hero_text").value = s.hero_text || "";
    $("s-hero_image").value = s.hero_image || "";
    $("s-primary_color").value = s.primary_color || "#6366f1";
    $("s-primary_color_picker").value = s.primary_color || "#6366f1";
    $("s-secondary_color").value = s.secondary_color || "#ec4899";
    $("s-secondary_color_picker").value = s.secondary_color || "#ec4899";
    $("s-footer_text").value = s.footer_text || "";
  }

  async function saveSettings(e) {
    e.preventDefault();
    const payload = {
      app_name: $("s-app_name").value.trim(),
      logo_url: $("s-logo_url").value.trim(),
      hero_title: $("s-hero_title").value.trim(),
      hero_text: $("s-hero_text").value.trim(),
      hero_image: $("s-hero_image").value.trim(),
      primary_color: $("s-primary_color").value.trim() || "#6366f1",
      secondary_color: $("s-secondary_color").value.trim() || "#ec4899",
      footer_text: $("s-footer_text").value.trim()
    };
    // Upsert sur id=1
    payload.id = 1;
    const { error } = await sb.from("settings").upsert(payload, { onConflict: "id" });
    if (error) {
      ChatSphere.showToast("Erreur : " + error.message, "error");
      return;
    }
    ChatSphere.showToast("Réglages enregistrés !", "success");
    await ChatSphere.loadSettings(true);
    await ChatSphere.initTheme();
  }

  init();
})();