/* ============================================================
   UCHAT — PROFIL.JS
   Page Mon Profil : affichage, édition, copie ID, déconnexion
   ============================================================ */
(function () {
  "use strict";

  // ============================================================
  // 0. PONT DE COMPATIBILITÉ (app.js expose Uchat ou ChatSphere)
  // ============================================================
  if (!window.Uchat && window.ChatSphere) {
    window.Uchat = window.ChatSphere;
  }
  if (!window.Uchat) {
    console.error("Uchat introuvable : vérifiez que app.js est chargé avant profil.js.");
    return;
  }

  const Uchat = window.Uchat;
  const supabase = Uchat.supabase;

  // ============================================================
  // 1. CORRECTION SCROLL — force le scroll autorisé
  // ============================================================
  function unlockScroll() {
    document.documentElement.style.overflowY = "auto";
    document.documentElement.style.height = "auto";
    document.body.style.overflowY = "auto";
    document.body.style.height = "auto";
    document.body.style.position = "static";
  }
  unlockScroll();
  window.addEventListener("DOMContentLoaded", unlockScroll);
  window.addEventListener("load", unlockScroll);
  setTimeout(unlockScroll, 300);
  setTimeout(unlockScroll, 1000);

  // ============================================================
  // 2. ÉTAT
  // ============================================================
  let currentUser = null;

  // ============================================================
  // 3. RACCOURCIS DOM
  // ============================================================
  const $ = (id) => document.getElementById(id);

  const el = {
    btnBack: $("btn-back"),
    btnLogout: $("btn-logout"),

    profileAvatar: $("profile-avatar"),
    profileName: $("profile-name"),
    profileBadge: $("profile-badge"),
    profilePseudo: $("profile-pseudo"),
    profileId: $("profile-id"),
    btnCopyId: $("btn-copy-id"),
    profileJoined: $("profile-joined"),
    profileQuota: $("profile-quota"),
    profileBioText: $("profile-bio-text"),

    formEdit: $("form-edit"),
    editNom: $("edit-nom"),
    editBio: $("edit-bio"),
    editPhoto: $("edit-photo"),
    photoPreview: $("photo-preview"),
    editError: $("edit-error"),
    btnCancel: $("btn-cancel")
  };

  // ============================================================
  // 4. UTILITAIRES
  // ============================================================
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .map(p => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }

  function avatarHTML(user, size = 104) {
    if (!user) return "";
    if (user.avatar_url) {
      return `<img src="${esc(user.avatar_url)}" alt="${esc(user.nom || user.pseudo)}"
        style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;">`;
    }
    return `<div class="avatar-fallback" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;">
      ${esc(initials(user.nom || user.pseudo))}
    </div>`;
  }

  function badgeHTML(user) {
    if (!user) return "";
    if (user.badge === "bleu") return '<span class="badge badge-bleu"><i class="fa-solid fa-circle-check"></i></span>';
    if (user.badge === "or") return '<span class="badge badge-or"><i class="fa-solid fa-circle-check"></i></span>';
    if (user.badge === "vert") return '<span class="badge badge-vert"><i class="fa-solid fa-circle-check"></i></span>';
    return "";
  }

  function formatDate(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  }

  function toast(msg, type = "info") {
    if (Uchat.showToast) return Uchat.showToast(msg, type);
    console.log(`[${type}] ${msg}`);
  }

  // ============================================================
  // 5. INITIALISATION
  // ============================================================
  async function init() {
    currentUser = Uchat.getCurrentUser ? Uchat.getCurrentUser() : null;
    if (!currentUser) {
      window.location.href = "index.html";
      return;
    }

    // Rafraîchir quota
    if (Uchat.refreshWordQuota) {
      try { await Uchat.refreshWordQuota(currentUser); } catch (e) { console.warn(e); }
    }

    renderProfile();
    fillForm();
    bindEvents();
  }

  // ============================================================
  // 6. AFFICHAGE DU PROFIL
  // ============================================================
  function renderProfile() {
    if (!currentUser) return;

    el.profileAvatar.innerHTML = avatarHTML(currentUser, 104);
    el.profileName.textContent = currentUser.nom || currentUser.pseudo || "Utilisateur";
    el.profileBadge.innerHTML = badgeHTML(currentUser);
    el.profilePseudo.textContent = "@" + (currentUser.pseudo || "user");
    el.profileId.textContent = "#" + (currentUser.public_id || "------");
    el.profileJoined.textContent = formatDate(currentUser.created_at);

    // Quota
    const used = Number(currentUser.mots_utilises || 0);
    const max = Number(currentUser.quota_mots || 10000);
    const left = Math.max(0, max - used);
    el.profileQuota.textContent = `${left} / ${max}`;

    // Bio
    el.profileBioText.textContent = currentUser.bio && currentUser.bio.trim()
      ? currentUser.bio
      : "Aucune bio renseignée.";
  }

  // ============================================================
  // 7. REMPLIR LE FORMULAIRE
  // ============================================================
  function fillForm() {
    if (!currentUser) return;
    el.editNom.value = currentUser.nom || "";
    el.editBio.value = currentUser.bio || "";
    el.editPhoto.value = currentUser.avatar_url || "";
    updatePreview(currentUser.avatar_url || "");
  }

  function updatePreview(url) {
    if (!el.photoPreview) return;
    const trimmed = (url || "").trim();
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
      el.photoPreview.innerHTML = `<img src="${esc(trimmed)}" alt="Aperçu"
        onerror="this.style.display='none';this.parentElement.innerHTML='<span style=\\'color:#9c7570;font-size:12px;\\'>Image invalide</span>';">`;
    } else {
      el.photoPreview.innerHTML = avatarHTML(
        { nom: el.editNom.value || currentUser.nom, pseudo: currentUser.pseudo, avatar_url: null },
        56
      );
    }
  }

  // ============================================================
  // 8. ÉVÉNEMENTS
  // ============================================================
  function bindEvents() {
    // Retour
    el.btnBack.addEventListener("click", () => {
      window.location.href = "message.html";
    });

    // Déconnexion
    el.btnLogout.addEventListener("click", logout);

    // Copier ID
    el.btnCopyId.addEventListener("click", copyId);

    // Aperçu photo en direct
    el.editPhoto.addEventListener("input", () => {
      updatePreview(el.editPhoto.value);
    });

    // Annuler
    el.btnCancel.addEventListener("click", () => {
      fillForm();
      el.editError.textContent = "";
      toast("Modifications annulées", "info");
    });

    // Enregistrer
    el.formEdit.addEventListener("submit", saveProfile);
  }

  function copyId() {
    const id = currentUser.public_id ? "#" + currentUser.public_id : "";
    if (!id) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(id)
        .then(() => toast("ID copié : " + id, "success"))
        .catch(() => fallbackCopy(id));
    } else {
      fallbackCopy(id);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast("ID copié : " + text, "success");
    } catch (e) {
      toast("Impossible de copier l'ID", "error");
    }
    document.body.removeChild(ta);
  }

  async function logout() {
    if (!confirm("Se déconnecter ?")) return;
    try {
      if (supabase && currentUser) {
        await supabase.from("users").update({ is_online: false }).eq("id", currentUser.id);
      }
    } catch (e) { console.warn(e); }

    if (Uchat.clearCurrentUser) Uchat.clearCurrentUser();
    else localStorage.removeItem("currentUser");

    window.location.href = "index.html";
  }

  // ============================================================
  // 9. ENREGISTREMENT DU PROFIL
  // ============================================================
  async function saveProfile(e) {
    e.preventDefault();
    el.editError.textContent = "";

    const nom = el.editNom.value.trim();
    const bio = el.editBio.value.trim();
    const photo = el.editPhoto.value.trim();

    if (!nom) {
      el.editError.textContent = "Le nom complet est obligatoire.";
      return;
    }
    if (nom.length > 60) {
      el.editError.textContent = "Le nom ne doit pas dépasser 60 caractères.";
      return;
    }
    if (bio.length > 300) {
      el.editError.textContent = "La bio ne doit pas dépasser 300 caractères.";
      return;
    }
    if (photo && !/^https?:\/\//i.test(photo)) {
      el.editError.textContent = "Le lien de la photo doit commencer par http:// ou https://";
      return;
    }

    const submitBtn = el.formEdit.querySelector("button[type=submit]");
    submitBtn.disabled = true;
    const originalHTML = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Enregistrement...';

    try {
      const { data, error } = await supabase
        .from("users")
        .update({
          nom,
          bio: bio || null,
          avatar_url: photo || null
        })
        .eq("id", currentUser.id)
        .select()
        .single();

      if (error) {
        console.error("saveProfile:", error);
        el.editError.textContent = "Erreur : " + error.message;
        return;
      }

      // Mettre à jour l'utilisateur courant
      currentUser = { ...currentUser, ...data };
      if (Uchat.setCurrentUser) Uchat.setCurrentUser(currentUser);
      else localStorage.setItem("currentUser", JSON.stringify(currentUser));

      renderProfile();
      fillForm();
      toast("Profil mis à jour avec succès !", "success");

    } catch (err) {
      console.error("Exception saveProfile:", err);
      el.editError.textContent = "Erreur inattendue : " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;
    }
  }

  // ============================================================
  // 10. DÉMARRAGE
  // ============================================================
  init().catch(err => {
    console.error("Erreur init profil.js:", err);
    toast("Erreur d'initialisation", "error");
  });

})();