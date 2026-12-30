(async function () {
  // ============================================================
  // 0. PONT DE COMPATIBILITÉ
  //    Si app.js expose encore "ChatSphere", on le mappe sur "Uchat"
  // ============================================================
  if (!window.Uchat && window.ChatSphere) {
    window.Uchat = window.ChatSphere;
  }

  if (!window.Uchat) {
    console.error("Uchat introuvable : vérifiez que app.js est chargé avant index.js.");
    return;
  }

  const Uchat = window.Uchat;

  // ============================================================
  // 0.b FORCER LE NOM "Uchat" PARTOUT
  // ============================================================
  function forceUchatBranding() {
    // 1. Forcer tous les éléments data-app-name
    document.querySelectorAll('[data-app-name]').forEach(el => {
      el.textContent = "Uchat";
    });

    // 2. Forcer le titre de l'onglet
    document.title = document.title.replace(/ChatSphere/gi, "Uchat");

    // 3. Forcer les textes qui contiennent encore ChatSphere
    document.querySelectorAll('h1, h2, h3, p, span, a, div, footer').forEach(el => {
      if (el.children.length === 0 && el.textContent.includes("ChatSphere")) {
        el.textContent = el.textContent.replace(/ChatSphere/gi, "Uchat");
      }
    });

    // 4. Forcer le texte du footer
    const footerText = document.querySelector('[data-footer-text]');
    if (footerText) {
      footerText.textContent = "© 2024 Uchat - Tous droits réservés";
    }

    // 5. Forcer les images de logo (alt)
    document.querySelectorAll('[data-app-logo]').forEach(img => {
      img.alt = "Logo Uchat";
    });
  }

  // Appliquer immédiatement
  forceUchatBranding();

  // Réappliquer après le chargement complet (car app.js peut écraser plus tard)
  window.addEventListener("DOMContentLoaded", forceUchatBranding);
  window.addEventListener("load", forceUchatBranding);

  // Réappliquer après un court délai (au cas où app.js fait des requêtes async)
  setTimeout(forceUchatBranding, 300);
  setTimeout(forceUchatBranding, 1000);
  setTimeout(forceUchatBranding, 2000);

  // ============================================================
  // 1. REDIRECTION SI DÉJÀ CONNECTÉ
  // ============================================================
  if (Uchat.redirectIfLoggedIn()) return;

  // ============================================================
  // 2. INITIALISATION DU THÈME + SETTINGS
  // ============================================================
  const settings = await Uchat.initTheme();

  const heroTitle = document.getElementById("hero-title");
  const heroSubtitle = document.getElementById("hero-subtitle");
  const heroBg = document.getElementById("hero-bg");

  if (settings) {
    if (heroTitle && settings.hero_title) {
      // On garde le span gradient si présent
      const span = heroTitle.querySelector(".gradient-text");
      if (span) {
        heroTitle.innerHTML = `${Uchat.escapeHtml(settings.hero_title)} <span class="gradient-text">en temps réel</span>`;
      } else {
        heroTitle.textContent = settings.hero_title;
      }
    }
    if (heroSubtitle && settings.hero_text) {
      heroSubtitle.textContent = settings.hero_text;
    }
    if (heroBg && settings.hero_image) {
      heroBg.style.backgroundImage = `url('${settings.hero_image}')`;
    }
  }

  // ============================================================
  // 3. GESTION DES ONGLETS (slider animé)
  // ============================================================
  const tabs = document.querySelectorAll(".auth-tab");
  const formLogin = document.getElementById("form-login");
  const formSignup = document.getElementById("form-signup");
  const tabsContainer = document.querySelector(".auth-tabs");

  if (!formLogin || !formSignup) {
    console.error("Formulaires d'authentification introuvables dans le DOM.");
    return;
  }

  function switchTab(tab) {
    tabs.forEach(t => t.classList.toggle("active", t.dataset.tab === tab));
    formLogin.classList.toggle("hidden", tab !== "login");
    formSignup.classList.toggle("hidden", tab !== "signup");
    document.getElementById("login-error").textContent = "";
    document.getElementById("signup-error").textContent = "";

    if (tabsContainer) {
      tabsContainer.setAttribute("data-active", tab);
    }
  }

  // Initialiser le slider sur "login"
  if (tabsContainer) tabsContainer.setAttribute("data-active", "login");

  tabs.forEach(tab => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  document.querySelectorAll("[data-switch]").forEach(a => {
    a.addEventListener("click", e => {
      e.preventDefault();
      switchTab(a.dataset.switch);
    });
  });

  const btnShowLogin = document.getElementById("btn-show-login");
  const btnShowSignup = document.getElementById("btn-show-signup");
  const btnStart = document.getElementById("btn-start");
  const btnLearn = document.getElementById("btn-learn");
  const authSection = document.getElementById("auth-section");
  const featuresSection = document.querySelector(".features");

  if (btnShowLogin) {
    btnShowLogin.addEventListener("click", () => {
      switchTab("login");
      if (authSection) authSection.scrollIntoView({ behavior: "smooth" });
    });
  }
  if (btnShowSignup) {
    btnShowSignup.addEventListener("click", () => {
      switchTab("signup");
      if (authSection) authSection.scrollIntoView({ behavior: "smooth" });
    });
  }
  if (btnStart) {
    btnStart.addEventListener("click", () => {
      switchTab("signup");
      if (authSection) authSection.scrollIntoView({ behavior: "smooth" });
    });
  }
  if (btnLearn) {
    btnLearn.addEventListener("click", () => {
      if (featuresSection) featuresSection.scrollIntoView({ behavior: "smooth" });
    });
  }

  // ============================================================
  // 4. TOGGLE PASSWORD (voir / masquer)
  // ============================================================
  document.querySelectorAll(".toggle-pwd").forEach(btn => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const isPassword = input.type === "password";
      input.type = isPassword ? "text" : "password";
      btn.innerHTML = isPassword
        ? '<i class="fa-solid fa-eye-slash"></i>'
        : '<i class="fa-solid fa-eye"></i>';
    });
  });

  // ============================================================
  // 5. ANTI BRUTE-FORCE (5 tentatives → 1 minute de blocage)
  // ============================================================
  const loginAttempts = { count: 0, blockedUntil: 0 };

  function checkLoginBlock() {
    const now = Date.now();
    if (loginAttempts.blockedUntil > now) {
      const sec = Math.ceil((loginAttempts.blockedUntil - now) / 1000);
      return `Trop de tentatives. Réessayez dans ${sec} secondes.`;
    }
    return null;
  }

  function recordFailedAttempt() {
    loginAttempts.count++;
    if (loginAttempts.count >= 5) {
      loginAttempts.blockedUntil = Date.now() + 60000;
      loginAttempts.count = 0;
    }
  }

  // ============================================================
  // 6. INSCRIPTION
  // ============================================================
  formSignup.addEventListener("submit", async e => {
    e.preventDefault();
    const errEl = document.getElementById("signup-error");
    errEl.textContent = "";

    const nom = document.getElementById("signup-nom").value.trim();
    const pseudo = document.getElementById("signup-pseudo").value.trim().toLowerCase();
    const password = document.getElementById("signup-password").value;

    // Validations
    if (!nom || !pseudo || !password) {
      errEl.textContent = "Tous les champs sont obligatoires.";
      return;
    }
    if (pseudo.length < 3 || pseudo.length > 20 || /\s/.test(pseudo)) {
      errEl.textContent = "Le pseudo doit faire 3 à 20 caractères sans espace.";
      return;
    }
    if (password.length < 4) {
      errEl.textContent = "Le mot de passe doit faire au moins 4 caractères.";
      return;
    }

    const submitBtn = formSignup.querySelector("button[type=submit]");
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Création...';

    try {
      // Vérifier unicité du pseudo
      const { data: existing, error: existErr } = await Uchat.supabase
        .from("users")
        .select("id")
        .eq("pseudo", pseudo)
        .maybeSingle();

      if (existErr) {
        console.error("Erreur check pseudo:", existErr);
        errEl.textContent = "Erreur base de données: " + existErr.message;
        return;
      }
      if (existing) {
        errEl.textContent = "Ce pseudo existe déjà. Choisissez-en un autre.";
        return;
      }

      // Générer un public_id unique (30 tentatives)
      let publicId = null;
      for (let i = 0; i < 30; i++) {
        const candidate = Uchat.generatePublicId();
        const { data: dup, error: dupErr } = await Uchat.supabase
          .from("users")
          .select("id")
          .eq("public_id", candidate)
          .maybeSingle();
        if (dupErr) {
          console.error("Erreur check public_id:", dupErr);
          errEl.textContent = "Erreur base de données: " + dupErr.message;
          return;
        }
        if (!dup) { publicId = candidate; break; }
      }
      if (!publicId) {
        errEl.textContent = "Impossible de générer un ID unique. Réessayez.";
        return;
      }

      const today = new Date().toISOString().split("T")[0];

      // Insertion
      const { data: newUser, error: insErr } = await Uchat.supabase
        .from("users")
        .insert({
          nom,
          pseudo,
          password,
          public_id: publicId,
          date_reset_mots: today,
          is_online: true
        })
        .select()
        .single();

      if (insErr || !newUser) {
        console.error("ERREUR INSERT:", insErr);
        const msg = insErr?.message || "";
        if (msg.includes("row-level security")) {
          errEl.textContent = "Erreur de configuration : RLS activée sur la table users.";
        } else if (msg.includes("duplicate key")) {
          errEl.textContent = "Ce pseudo ou cet ID existe déjà. Réessayez.";
        } else if (msg.includes("does not exist")) {
          errEl.textContent = "La base de données n'est pas initialisée (table manquante).";
        } else {
          errEl.textContent = "Erreur : " + (msg || "création impossible");
        }
        return;
      }

      Uchat.setCurrentUser(newUser);
      Uchat.showToast("Compte créé sur Uchat ! Bienvenue " + nom, "success");

      setTimeout(() => {
        if (newUser.role === "admin" || newUser.pseudo === "admin") {
          window.location.href = "admin.html";
        } else {
          window.location.href = "message.html";
        }
      }, 800);

    } catch (err) {
      console.error("Exception inscription:", err);
      errEl.textContent = "Erreur inattendue : " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-user-plus"></i> S\'inscrire';
    }
  });

  // ============================================================
  // 7. CONNEXION (vérification uniquement en base)
  // ============================================================
  formLogin.addEventListener("submit", async e => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    errEl.textContent = "";

    // Bloquer si trop de tentatives
    const blockMsg = checkLoginBlock();
    if (blockMsg) { errEl.textContent = blockMsg; return; }

    const pseudo = document.getElementById("login-pseudo").value.trim().toLowerCase();
    const password = document.getElementById("login-password").value;

    if (!pseudo || !password) {
      errEl.textContent = "Veuillez remplir tous les champs.";
      return;
    }

    const submitBtn = formLogin.querySelector("button[type=submit]");
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Connexion...';

    try {
      const { data: user, error } = await Uchat.supabase
        .from("users")
        .select("*")
        .eq("pseudo", pseudo)
        .maybeSingle();

      if (error) {
        console.error("Erreur login:", error);
        errEl.textContent = "Erreur de connexion: " + error.message;
        recordFailedAttempt();
        return;
      }
      if (!user) {
        recordFailedAttempt();
        errEl.textContent = "Pseudo ou mot de passe incorrect.";
        return;
      }
      if (user.password !== password) {
        recordFailedAttempt();
        errEl.textContent = "Pseudo ou mot de passe incorrect.";
        return;
      }
      if (user.is_banned) {
        errEl.textContent = "Votre compte a été banni.";
        return;
      }

      // Succès
      loginAttempts.count = 0;
      loginAttempts.blockedUntil = 0;

      await Uchat.supabase.from("users").update({ is_online: true }).eq("id", user.id);
      user.is_online = true;
      await Uchat.refreshWordQuota(user);

      Uchat.setCurrentUser(user);
      Uchat.showToast("Connexion réussie sur Uchat !", "success");

      setTimeout(() => {
        if (user.role === "admin" || user.pseudo === "admin") {
          window.location.href = "admin.html";
        } else {
          window.location.href = "message.html";
        }
      }, 600);

    } catch (err) {
      console.error("Exception login:", err);
      errEl.textContent = "Erreur inattendue : " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Se connecter';
    }
  });

})();