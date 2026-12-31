(function () {
  const user = ChatSphere.requireAuth();
  if (!user) return;

  const sb = ChatSphere.supabase;

  // ===== STATE =====
  let myUser = user;
  let friends = [];
  let friendRequests = [];
  let sentRequests = [];
  let activeFriend = null;
  let messagesCache = [];
  let unreadCounts = {};
  let lastMessages = {};
  let realtimeChannels = [];
  let currentCall = null;
  let localStream = null;
  let remoteStream = null;
  let peerConnection = null;
  let callDocId = null;
  let callStartTime = null;
  let callTimerInterval = null;
  let micEnabled = true;
  let camEnabled = true;
  let isCaller = false;

  const $ = id => document.getElementById(id);

  // ===== INIT =====
  async function init() {
    // 1. FORCER les overlays d'appel à être cachés au démarrage
    forceHideCallOverlays();

    await ChatSphere.initTheme();
    await ChatSphere.refreshWordQuota(myUser);
    myUser = ChatSphere.getCurrentUser();

    renderMyProfile();
    renderQuota();
    setupTabs();
    setupSearch();
    setupProfileButtons();
    setupChatControls();
    setupCallControls();

    // 2. NETTOYER les vieux appels avant tout
    await cleanupStaleCalls();

    await loadAllData();
    setupRealtime();

    // Marquer en ligne
    await sb.from("users").update({ is_online: true }).eq("id", myUser.id);
  }

  function forceHideCallOverlays() {
    const incoming = $("incoming-call");
    const active = $("active-call");
    if (incoming) { incoming.classList.add("hidden"); incoming.style.display = "none"; }
    if (active) { active.classList.add("hidden"); active.style.display = "none"; }
  }

  async function cleanupStaleCalls() {
    try {
      await sb.from("calls")
        .update({ status: "ended" })
        .or(`caller_id.eq.${myUser.id},receiver_id.eq.${myUser.id}`)
        .in("status", ["calling", "accepted"]);
    } catch (e) {
      console.warn("Nettoyage appels:", e);
    }
  }

  // ===== MON PROFIL =====
  function renderMyProfile() {
    $("my-avatar").innerHTML = ChatSphere.getAvatarHtml(myUser, 44);
    $("my-name").textContent = myUser.nom;
    $("my-badge").innerHTML = ChatSphere.getBadgeHtml(myUser.badge);
    $("my-pseudo").textContent = "@" + myUser.pseudo;
    $("my-public-id").textContent = myUser.public_id;
  }

  function renderQuota() {
    const restants = ChatSphere.getMotsRestants(myUser);
    $("quota-text").textContent = `${restants} / ${ChatSphere.MAX_MOTS_JOUR}`;
    const pct = (restants / ChatSphere.MAX_MOTS_JOUR) * 100;
    const fill = $("quota-fill");
    fill.style.width = pct + "%";
    fill.classList.remove("warning", "danger");
    if (pct <= 10) fill.classList.add("danger");
    else if (pct <= 30) fill.classList.add("warning");
  }

  // ===== TABS =====
  function setupTabs() {
    document.querySelectorAll(".s-tab").forEach(tab => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".s-tab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        document.querySelectorAll(".panel").forEach(p => p.classList.add("hidden"));
        $("panel-" + tab.dataset.panel).classList.remove("hidden");
      });
    });
  }

  // ===== BOUTONS PROFIL =====
  function setupProfileButtons() {
    $("btn-profile").addEventListener("click", () => { window.location.href = "profil.html"; });
    $("btn-logout").addEventListener("click", async () => {
      if (confirm("Voulez-vous vraiment vous déconnecter ?")) {
        await ChatSphere.logout();
      }
    });
  }

  // ===== CHARGEMENT DES DONNÉES =====
  async function loadAllData() {
    await Promise.all([loadFriends(), loadRequests(), loadSentRequests()]);
    renderFriendsList();
    renderRequestsList();
    renderSentList();
    updateRequestsBadge();
  }

  async function loadFriends() {
    const { data: rels } = await sb
      .from("friend_requests")
      .select("*")
      .eq("status", "accepted")
      .or(`sender_id.eq.${myUser.id},receiver_id.eq.${myUser.id}`);

    if (!rels) { friends = []; return; }

    const friendIds = rels.map(r => r.sender_id === myUser.id ? r.receiver_id : r.sender_id);
    if (friendIds.length === 0) { friends = []; return; }

    const { data: users } = await sb.from("users").select("*").in("id", friendIds);
    friends = users || [];

    await loadLastMessagesAndUnread();
  }

  async function loadLastMessagesAndUnread() {
    lastMessages = {};
    unreadCounts = {};
    for (const f of friends) {
      const { data: last } = await sb
        .from("messages")
        .select("*")
        .or(`and(sender_id.eq.${myUser.id},receiver_id.eq.${f.id}),and(sender_id.eq.${f.id},receiver_id.eq.${myUser.id})`)
        .order("created_at", { ascending: false })
        .limit(1);
      if (last && last.length) lastMessages[f.id] = last[0];

      const { count } = await sb
        .from("messages")
        .select("*", { count: "exact", head: true })
        .eq("sender_id", f.id)
        .eq("receiver_id", myUser.id)
        .eq("is_read", false);
      unreadCounts[f.id] = count || 0;
    }
  }

  async function loadRequests() {
    const { data } = await sb
      .from("friend_requests")
      .select("*")
      .eq("receiver_id", myUser.id)
      .eq("status", "pending");
    if (!data) { friendRequests = []; return; }
    const senderIds = data.map(r => r.sender_id);
    let users = [];
    if (senderIds.length) {
      const { data: u } = await sb.from("users").select("*").in("id", senderIds);
      users = u || [];
    }
    friendRequests = data.map(r => ({
      request: r,
      user: users.find(u => u.id === r.sender_id) || { nom: "Inconnu", pseudo: "?", id: r.sender_id }
    }));
  }

  async function loadSentRequests() {
    const { data } = await sb
      .from("friend_requests")
      .select("*")
      .eq("sender_id", myUser.id)
      .eq("status", "pending");
    if (!data) { sentRequests = []; return; }
    const receiverIds = data.map(r => r.receiver_id);
    let users = [];
    if (receiverIds.length) {
      const { data: u } = await sb.from("users").select("*").in("id", receiverIds);
      users = u || [];
    }
    sentRequests = data.map(r => ({
      request: r,
      user: users.find(u => u.id === r.receiver_id) || { nom: "Inconnu", pseudo: "?", id: r.receiver_id }
    }));
  }

  // ===== RENDU LISTES =====
  function renderFriendsList() {
    const container = $("friends-list");
    if (friends.length === 0) {
      container.innerHTML = `<div class="list-empty"><i class="fa-solid fa-user-group"></i>Aucun ami pour l'instant.<br>Recherchez quelqu'un par pseudo ou ID.</div>`;
      return;
    }
    const sorted = [...friends].sort((a, b) => {
      if (a.is_online !== b.is_online) return b.is_online ? 1 : -1;
      const la = lastMessages[a.id]?.created_at || "";
      const lb = lastMessages[b.id]?.created_at || "";
      return lb.localeCompare(la);
    });

    container.innerHTML = sorted.map(f => {
      const lm = lastMessages[f.id];
      const unread = unreadCounts[f.id] || 0;
      const preview = lm ? (lm.sender_id === myUser.id ? "Vous: " : "") + ChatSphere.escapeHtml(lm.content).substring(0, 40) : "Aucun message";
      const time = lm ? ChatSphere.formatTime(lm.created_at) : "";
      const active = activeFriend && activeFriend.id === f.id ? "active" : "";
      return `
        <div class="list-item ${active}" data-friend-id="${f.id}">
          <div class="avatar-wrap">
            ${ChatSphere.getAvatarHtml(f, 48)}
            <span class="online-dot ${f.is_online ? 'on' : ''}"></span>
          </div>
          <div class="li-info">
            <div class="li-top">
              <div class="li-name-row">
                <span>${ChatSphere.escapeHtml(f.nom)}</span>
                ${ChatSphere.getBadgeHtml(f.badge)}
              </div>
              <span class="li-time">${time}</span>
            </div>
            <div class="li-bottom">
              <span class="li-preview">${preview}</span>
              ${unread > 0 ? `<span class="unread-badge">${unread}</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".list-item").forEach(el => {
      el.addEventListener("click", () => {
        const f = friends.find(x => x.id === el.dataset.friendId);
        if (f) openChat(f);
      });
    });
  }

  function renderRequestsList() {
    const container = $("requests-list");
    if (friendRequests.length === 0) {
      container.innerHTML = `<div class="list-empty"><i class="fa-solid fa-inbox"></i>Aucune invitation reçue.</div>`;
      return;
    }
    container.innerHTML = friendRequests.map(r => `
      <div class="list-item">
        ${ChatSphere.getAvatarHtml(r.user, 48)}
        <div class="li-info">
          <div class="li-name-row">
            <span>${ChatSphere.escapeHtml(r.user.nom || r.user.pseudo)}</span>
            ${ChatSphere.getBadgeHtml(r.user.badge)}
          </div>
          <div class="li-pseudo">@${ChatSphere.escapeHtml(r.user.pseudo)}</div>
        </div>
        <div class="li-actions">
          <button class="li-btn accept" data-accept="${r.request.id}">Accepter</button>
          <button class="li-btn refuse" data-refuse="${r.request.id}">Refuser</button>
        </div>
      </div>
    `).join("");

    container.querySelectorAll("[data-accept]").forEach(b => {
      b.addEventListener("click", () => respondRequest(b.dataset.accept, true));
    });
    container.querySelectorAll("[data-refuse]").forEach(b => {
      b.addEventListener("click", () => respondRequest(b.dataset.refuse, false));
    });
  }

  function renderSentList() {
    const container = $("sent-list");
    if (sentRequests.length === 0) {
      container.innerHTML = `<div class="list-empty"><i class="fa-solid fa-paper-plane"></i>Aucune invitation envoyée.</div>`;
      return;
    }
    container.innerHTML = sentRequests.map(r => `
      <div class="list-item">
        ${ChatSphere.getAvatarHtml(r.user, 48)}
        <div class="li-info">
          <div class="li-name-row">
            <span>${ChatSphere.escapeHtml(r.user.nom || r.user.pseudo)}</span>
            ${ChatSphere.getBadgeHtml(r.user.badge)}
          </div>
          <div class="li-pseudo">@${ChatSphere.escapeHtml(r.user.pseudo)}</div>
        </div>
        <div class="li-actions">
          <button class="li-btn cancel" data-cancel="${r.request.id}">Annuler</button>
        </div>
      </div>
    `).join("");

    container.querySelectorAll("[data-cancel]").forEach(b => {
      b.addEventListener("click", () => cancelRequest(b.dataset.cancel));
    });
  }

  function updateRequestsBadge() {
    const badge = $("req-count");
    if (friendRequests.length > 0) {
      badge.textContent = friendRequests.length;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  // ===== RÉPONDRE AUX INVITATIONS =====
  async function respondRequest(requestId, accept) {
    const { error } = await sb
      .from("friend_requests")
      .update({ status: accept ? "accepted" : "refused" })
      .eq("id", requestId);

    if (error) { ChatSphere.showToast("Erreur", "error"); return; }

    ChatSphere.showToast(accept ? "Invitation acceptée !" : "Invitation refusée", accept ? "success" : "info");
    await loadAllData();
  }

  async function cancelRequest(requestId) {
    await sb.from("friend_requests").delete().eq("id", requestId);
    ChatSphere.showToast("Invitation annulée", "info");
    await loadAllData();
  }

  // ===== RECHERCHE =====
  function setupSearch() {
    const input = $("search-input");
    const clearBtn = $("btn-clear-search");
    const results = $("search-results");
    let debounce;

    input.addEventListener("input", () => {
      clearBtn.style.display = input.value.trim() ? "flex" : "none";
      clearTimeout(debounce);
      debounce = setTimeout(() => doSearch(input.value.trim()), 350);
    });

    clearBtn.addEventListener("click", () => {
      input.value = "";
      clearBtn.style.display = "none";
      results.classList.add("hidden");
      results.innerHTML = "";
    });
  }

  async function doSearch(query) {
    const results = $("search-results");
    if (!query) { results.classList.add("hidden"); results.innerHTML = ""; return; }

    const isId = query.startsWith("#");
    let data;
    if (isId) {
      const { data: d } = await sb.from("users").select("*").eq("public_id", query.toUpperCase()).limit(5);
      data = d;
    } else {
      const { data: d } = await sb.from("users").select("*").eq("pseudo", query.toLowerCase()).limit(5);
      data = d;
    }

    const filtered = (data || []).filter(u => u.id !== myUser.id);

    if (filtered.length === 0) {
      results.innerHTML = `<div class="list-empty"><i class="fa-solid fa-user-slash"></i>Aucun utilisateur trouvé.</div>`;
      results.classList.remove("hidden");
      return;
    }

    results.innerHTML = filtered.map(u => {
      const isFriend = friends.some(f => f.id === u.id);
      const hasSent = sentRequests.some(r => r.user.id === u.id);
      const hasReceived = friendRequests.some(r => r.user.id === u.id);
      let btn;
      if (isFriend) btn = `<button class="sr-btn pending" disabled>Déjà ami</button>`;
      else if (hasSent) btn = `<button class="sr-btn pending" disabled>Envoyée</button>`;
      else if (hasReceived) btn = `<button class="sr-btn pending" disabled>À accepter</button>`;
      else btn = `<button class="sr-btn" data-invite="${u.id}">Inviter</button>`;

      return `
        <div class="search-result-item">
          ${ChatSphere.getAvatarHtml(u, 44)}
          <div class="sr-info">
            <div class="sr-name-row">
              <span>${ChatSphere.escapeHtml(u.nom)}</span>
              ${ChatSphere.getBadgeHtml(u.badge)}
            </div>
            <div class="sr-pseudo">@${ChatSphere.escapeHtml(u.pseudo)} · ${ChatSphere.escapeHtml(u.public_id)}</div>
          </div>
          ${btn}
        </div>
      `;
    }).join("");

    results.classList.remove("hidden");

    results.querySelectorAll("[data-invite]").forEach(b => {
      b.addEventListener("click", () => sendInvite(b.dataset.invite));
    });
  }

  // ===== ENVOI D'INVITATION (CORRIGÉ : gère les invitations refusées) =====
  async function sendInvite(receiverId) {
    // 1. Chercher une invitation existante entre les deux utilisateurs (peu importe le sens)
    const { data: existing, error: existErr } = await sb
      .from("friend_requests")
      .select("*")
      .or(`and(sender_id.eq.${myUser.id},receiver_id.eq.${receiverId}),and(sender_id.eq.${receiverId},receiver_id.eq.${myUser.id})`)
      .maybeSingle();

    if (existErr) {
      ChatSphere.showToast("Erreur de vérification", "error");
      return;
    }

    // 2. Si une invitation est déjà en attente ou acceptée → bloquer
    if (existing && (existing.status === "pending" || existing.status === "accepted")) {
      if (existing.status === "accepted") {
        ChatSphere.showToast("Vous êtes déjà amis", "info");
      } else {
        ChatSphere.showToast("Une invitation est déjà en attente", "warning");
      }
      return;
    }

    // 3. Si une invitation refusée existe → la supprimer pour pouvoir réinviter
    if (existing && existing.status === "refused") {
      const { error: delErr } = await sb.from("friend_requests").delete().eq("id", existing.id);
      if (delErr) {
        ChatSphere.showToast("Erreur lors de la réinitialisation", "error");
        return;
      }
    }

    // 4. Insérer la nouvelle invitation
    const { error } = await sb.from("friend_requests").insert({
      sender_id: myUser.id,
      receiver_id: receiverId,
      status: "pending"
    });

    if (error) {
      ChatSphere.showToast("Erreur lors de l'envoi", "error");
      console.error("sendInvite error:", error);
      return;
    }

    ChatSphere.showToast("Invitation envoyée !", "success");

    // 5. Rafraîchir les listes locales et les résultats de recherche
    await loadSentRequests();
    renderSentList();
    await loadAllData();
    doSearch($("search-input").value.trim());
  }

  // ===== OUVRIR UN CHAT =====
  async function openChat(friend) {
    activeFriend = friend;
    $("empty-chat").classList.add("hidden");
    $("chat-view").classList.remove("hidden");

    if (window.innerWidth <= 860) {
      $("sidebar").classList.add("hidden-mobile");
      $("chat-area").classList.remove("hidden-mobile");
    }

    $("chat-avatar").innerHTML = ChatSphere.getAvatarHtml(friend, 44);
    $("chat-name").textContent = friend.nom;
    $("chat-badge").innerHTML = ChatSphere.getBadgeHtml(friend.badge);
    const status = $("chat-status");
    status.textContent = friend.is_online ? "En ligne" : "Hors ligne";
    status.classList.toggle("online", !!friend.is_online);

    await loadMessages(friend.id);
    await markAsRead(friend.id);
    unreadCounts[friend.id] = 0;
    renderFriendsList();

    document.querySelectorAll(".list-item").forEach(el => {
      el.classList.toggle("active", el.dataset.friendId === friend.id);
    });
  }

  async function loadMessages(friendId) {
    const { data } = await sb
      .from("messages")
      .select("*")
      .or(`and(sender_id.eq.${myUser.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${myUser.id})`)
      .order("created_at", { ascending: true });

    messagesCache = data || [];
    renderMessages();
    scrollToBottom();
  }

  function renderMessages() {
    const container = $("messages");
    if (messagesCache.length === 0) {
      container.innerHTML = `<div class="list-empty"><i class="fa-solid fa-comment-dots"></i>Commencez la conversation avec ${ChatSphere.escapeHtml(activeFriend.nom)}.</div>`;
      return;
    }
    container.innerHTML = messagesCache.map(m => {
      const mine = m.sender_id === myUser.id;
      const readIcon = mine ? `<span class="msg-read ${m.is_read ? 'read' : ''}">${m.is_read ? '<i class="fa-solid fa-check-double"></i> Vu' : '<i class="fa-solid fa-check"></i>'}</span>` : "";
      return `
        <div class="msg-row ${mine ? 'mine' : ''}">
          <div class="msg-bubble">
            <div>${ChatSphere.escapeHtml(m.content)}</div>
            <div class="msg-meta">
              <span>${ChatSphere.formatTime(m.created_at)}</span>
              ${readIcon}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function scrollToBottom() {
    const c = $("messages");
    c.scrollTop = c.scrollHeight;
  }

  async function markAsRead(friendId) {
    await sb
      .from("messages")
      .update({ is_read: true })
      .eq("sender_id", friendId)
      .eq("receiver_id", myUser.id)
      .eq("is_read", false);
  }

  // ===== ENVOI DE MESSAGE =====
  function setupChatControls() {
    const input = $("message-input");
    const btn = $("btn-send");

    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 120) + "px";
    });

    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    btn.addEventListener("click", sendMessage);

    $("btn-back").addEventListener("click", () => {
      if (window.innerWidth <= 860) {
        $("sidebar").classList.remove("hidden-mobile");
        $("chat-area").classList.add("hidden-mobile");
      }
    });
  }

  async function sendMessage() {
    if (!activeFriend) return;
    const input = $("message-input");
    const content = input.value.trim();
    if (!content) return;

    const words = ChatSphere.countWords(content);
    const restants = ChatSphere.getMotsRestants(myUser);
    if (words > restants) {
      ChatSphere.showToast("Limite de 10 000 mots atteinte pour aujourd'hui. Reviens demain.", "error");
      return;
    }

    input.disabled = true;

    const { data: inserted, error } = await sb.from("messages").insert({
      sender_id: myUser.id,
      receiver_id: activeFriend.id,
      content,
      word_count: words,
      is_read: false
    }).select().single();

    if (error) {
      ChatSphere.showToast("Erreur d'envoi", "error");
      input.disabled = false;
      return;
    }

    const newUsed = (myUser.mots_utilises || 0) + words;
    await sb.from("users").update({ mots_utilises: newUsed }).eq("id", myUser.id);
    myUser.mots_utilises = newUsed;
    ChatSphere.setCurrentUser(myUser);
    renderQuota();

    input.value = "";
    input.style.height = "auto";
    input.disabled = false;
    input.focus();

    if (!messagesCache.find(m => m.id === inserted.id)) {
      messagesCache.push(inserted);
      renderMessages();
      scrollToBottom();
    }
  }

  // ===== REALTIME =====
  function setupRealtime() {
    // Messages
    const msgChannel = sb.channel("messages-channel")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, payload => {
        const m = payload.new;
        if (activeFriend && ((m.sender_id === myUser.id && m.receiver_id === activeFriend.id) || (m.sender_id === activeFriend.id && m.receiver_id === myUser.id))) {
          if (!messagesCache.find(x => x.id === m.id)) {
            messagesCache.push(m);
            renderMessages();
            scrollToBottom();
          }
          if (m.sender_id === activeFriend.id) markAsRead(activeFriend.id);
        } else {
          const otherId = m.sender_id === myUser.id ? m.receiver_id : m.sender_id;
          lastMessages[otherId] = m;
          if (m.sender_id !== myUser.id) {
            unreadCounts[otherId] = (unreadCounts[otherId] || 0) + 1;
          }
          renderFriendsList();
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, payload => {
        const m = payload.new;
        if (activeFriend && (m.sender_id === myUser.id && m.receiver_id === activeFriend.id)) {
          const idx = messagesCache.findIndex(x => x.id === m.id);
          if (idx !== -1) { messagesCache[idx] = m; renderMessages(); }
        }
      })
      .subscribe();
    realtimeChannels.push(msgChannel);

    // Friend requests
    const reqChannel = sb.channel("requests-channel")
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_requests" }, async payload => {
        const r = payload.new || payload.old;
        if (r && (r.sender_id === myUser.id || r.receiver_id === myUser.id)) {
          await loadAllData();
        }
      })
      .subscribe();
    realtimeChannels.push(reqChannel);

    // Users
    const usersChannel = sb.channel("users-channel")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "users" }, payload => {
        const u = payload.new;
        const friend = friends.find(f => f.id === u.id);
        if (friend) {
          friend.is_online = u.is_online;
          friend.badge = u.badge;
          friend.nom = u.nom;
          if (activeFriend && activeFriend.id === u.id) {
            activeFriend = friend;
            const status = $("chat-status");
            status.textContent = friend.is_online ? "En ligne" : "Hors ligne";
            status.classList.toggle("online", !!friend.is_online);
          }
          renderFriendsList();
        }
        if (u.id === myUser.id) {
          myUser = { ...myUser, ...u };
          ChatSphere.setCurrentUser(myUser);
          renderQuota();
        }
      })
      .subscribe();
    realtimeChannels.push(usersChannel);

    // Calls — UNIQUEMENT les nouveaux appels récents et pas déjà en cours
    const callsChannel = sb.channel("calls-channel")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "calls" }, payload => {
        const c = payload.new;
        // GARDE-FOU : ignorer si déjà en appel, si pas pour moi, ou si pas "calling"
        if (currentCall) return;
        if (c.receiver_id !== myUser.id) return;
        if (c.status !== "calling") return;
        // GARDE-FOU TEMPOREL : ignorer les appels de plus de 30 secondes (vieux appels)
        const created = new Date(c.created_at).getTime();
        if (Date.now() - created > 30000) {
          sb.from("calls").update({ status: "ended" }).eq("id", c.id);
          return;
        }
        handleIncomingCall(c);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls" }, payload => {
        const c = payload.new;
        if (callDocId && c.id === callDocId) {
          handleCallUpdate(c);
        }
      })
      .subscribe();
    realtimeChannels.push(callsChannel);
  }

  // ================= APPELS WEBRTC =================
  function setupCallControls() {
    $("btn-call-audio").addEventListener("click", () => startCall("audio"));
    $("btn-call-video").addEventListener("click", () => startCall("video"));
    $("btn-accept-call").addEventListener("click", acceptIncomingCall);
    $("btn-refuse-call").addEventListener("click", refuseIncomingCall);
    $("btn-hangup").addEventListener("click", hangup);
    $("btn-toggle-mic").addEventListener("click", toggleMic);
    $("btn-toggle-cam").addEventListener("click", toggleCam);
  }

  async function startCall(type) {
    if (!activeFriend) return;
    if (currentCall) { ChatSphere.showToast("Un appel est déjà en cours", "warning"); return; }
    if (!activeFriend.is_online) {
      ChatSphere.showToast(`${activeFriend.nom} est hors ligne`, "warning");
      return;
    }
    isCaller = true;

    const { data: callRow, error } = await sb.from("calls").insert({
      caller_id: myUser.id,
      receiver_id: activeFriend.id,
      type,
      status: "calling"
    }).select().single();

    if (error) {
      ChatSphere.showToast("Impossible de lancer l'appel", "error");
      return;
    }

    callDocId = callRow.id;
    currentCall = { id: callRow.id, type, friend: activeFriend, status: "calling" };

    try {
      await setupLocalMedia(type);
    } catch (err) {
      ChatSphere.showToast("Accès caméra/micro refusé", "error");
      await sb.from("calls").update({ status: "ended" }).eq("id", callDocId);
      cleanupCall();
      return;
    }

    await preparePeerConnection(type, callDocId, activeFriend.id);

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    await sb.from("calls").update({ offer }).eq("id", callDocId);

    showActiveCallUI(type, activeFriend);

    setTimeout(async () => {
      if (currentCall && currentCall.status === "calling") {
        ChatSphere.showToast("Aucune réponse", "warning");
        await sb.from("calls").update({ status: "ended" }).eq("id", callDocId);
        cleanupCall();
      }
    }, 30000);
  }

  async function setupLocalMedia(type) {
    const constraints = {
      audio: true,
      video: type === "video" ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false
    };
    localStream = await navigator.mediaDevices.getUserMedia(constraints);
    const lv = $("local-video");
    lv.srcObject = localStream;
    if (type === "audio") lv.style.display = "none";
    else lv.style.display = "block";
  }

  async function preparePeerConnection(type, callId, friendId) {
    peerConnection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));

    peerConnection.ontrack = event => {
      remoteStream = event.streams[0];
      const rv = $("remote-video");
      rv.srcObject = remoteStream;
      if (type === "audio") rv.style.display = "none";
      else rv.style.display = "block";
    };

    peerConnection.onicecandidate = async event => {
      if (event.candidate) {
        const { data } = await sb.from("calls").select("answer").eq("id", callId).maybeSingle();
        const answer = data?.answer || {};
        const candidates = answer.candidates || [];
        candidates.push(event.candidate);
        await sb.from("calls").update({
          answer: { ...(answer.sdp ? answer : { sdp: answer }), candidates }
        }).eq("id", callId);
      }
    };
  }

  async function handleIncomingCall(callRow) {
    if (currentCall) return;
    const { data: caller } = await sb.from("users").select("*").eq("id", callRow.caller_id).maybeSingle();
    if (!caller) return;

    callDocId = callRow.id;
    currentCall = { id: callRow.id, type: callRow.type, friend: caller, status: "calling" };

    $("incoming-avatar").innerHTML = ChatSphere.getAvatarHtml(caller, 100);
    $("incoming-name").textContent = caller.nom;
    $("incoming-badge").innerHTML = ChatSphere.getBadgeHtml(caller.badge);
    $("incoming-pseudo").textContent = "@" + caller.pseudo;
    $("incoming-type").textContent = callRow.type === "video" ? "Appel vidéo entrant..." : "Appel vocal entrant...";

    const el = $("incoming-call");
    el.classList.remove("hidden");
    el.style.display = "flex";
  }

  async function acceptIncomingCall() {
    const el = $("incoming-call");
    el.classList.add("hidden");
    el.style.display = "none";
    if (!currentCall) return;

    const { data: callRow } = await sb.from("calls").select("*").eq("id", callDocId).single();
    if (!callRow || !callRow.offer) { cleanupCall(); return; }

    isCaller = false;
    try {
      await setupLocalMedia(currentCall.type);
    } catch (err) {
      ChatSphere.showToast("Accès caméra/micro refusé", "error");
      await sb.from("calls").update({ status: "refused" }).eq("id", callDocId);
      cleanupCall();
      return;
    }
    await preparePeerConnection(currentCall.type, callDocId, currentCall.friend.id);

    await peerConnection.setRemoteDescription(new RTCSessionDescription(callRow.offer));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    await sb.from("calls").update({
      status: "accepted",
      answer: { ...(callRow.answer || {}), sdp: answer }
    }).eq("id", callDocId);

    currentCall.status = "accepted";
    showActiveCallUI(currentCall.type, currentCall.friend);
  }

  async function refuseIncomingCall() {
    const el = $("incoming-call");
    el.classList.add("hidden");
    el.style.display = "none";
    if (callDocId) {
      await sb.from("calls").update({ status: "refused" }).eq("id", callDocId);
    }
    cleanupCall();
  }

  async function handleCallUpdate(callRow) {
    if (!currentCall) return;

    if (callRow.status === "refused") {
      ChatSphere.showToast("Appel refusé", "warning");
      cleanupCall();
      return;
    }

    if (callRow.status === "ended") {
      cleanupCall();
      return;
    }

    if (callRow.status === "accepted" && isCaller && !currentCall.acceptedHandled) {
      currentCall.acceptedHandled = true;
      currentCall.status = "accepted";
      if (callRow.answer) {
        const answer = callRow.answer.sdp || callRow.answer;
        await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
      }
      if (callRow.answer && callRow.answer.candidates) {
        for (const c of callRow.answer.candidates) {
          try { await peerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {}
        }
      }
    }

    if (!isCaller && callRow.answer && callRow.answer.candidates) {
      for (const c of callRow.answer.candidates) {
        try { await peerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {}
      }
    }
  }

  function showActiveCallUI(type, friend) {
    $("active-avatar").innerHTML = ChatSphere.getAvatarHtml(friend, 130);
    $("active-name").textContent = friend.nom;
    $("active-pseudo").textContent = "@" + friend.pseudo;

    const el = $("active-call");
    el.classList.remove("hidden");
    el.style.display = "flex";

    const audioView = $("audio-call-view");
    const remoteVideo = $("remote-video");
    const localVideo = $("local-video");

    if (type === "video") {
      audioView.style.display = "none";
      remoteVideo.style.display = "block";
      localVideo.style.display = "block";
    } else {
      audioView.style.display = "flex";
      remoteVideo.style.display = "none";
      localVideo.style.display = "none";
    }

    callStartTime = Date.now();
    clearInterval(callTimerInterval);
    callTimerInterval = setInterval(() => {
      const sec = Math.floor((Date.now() - callStartTime) / 1000);
      const mm = String(Math.floor(sec / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      $("call-duration").textContent = `${mm}:${ss}`;
    }, 500);
  }

  async function hangup() {
    if (callDocId) {
      await sb.from("calls").update({ status: "ended" }).eq("id", callDocId);
    }
    cleanupCall();
  }

  function cleanupCall() {
    const active = $("active-call");
    const incoming = $("incoming-call");
    if (active) { active.classList.add("hidden"); active.style.display = "none"; }
    if (incoming) { incoming.classList.add("hidden"); incoming.style.display = "none"; }

    clearInterval(callTimerInterval);
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    remoteStream = null;
    callDocId = null;
    currentCall = null;
    callStartTime = null;
    isCaller = false;
    micEnabled = true;
    camEnabled = true;
    $("btn-toggle-mic").classList.remove("off");
    $("btn-toggle-cam").classList.remove("off");
    $("btn-toggle-mic").innerHTML = '<i class="fa-solid fa-microphone"></i>';
    $("btn-toggle-cam").innerHTML = '<i class="fa-solid fa-video"></i>';
  }

  function toggleMic() {
    if (!localStream) return;
    const audio = localStream.getAudioTracks()[0];
    if (!audio) return;
    micEnabled = !micEnabled;
    audio.enabled = micEnabled;
    $("btn-toggle-mic").classList.toggle("off", !micEnabled);
    $("btn-toggle-mic").innerHTML = micEnabled ? '<i class="fa-solid fa-microphone"></i>' : '<i class="fa-solid fa-microphone-slash"></i>';
  }

  function toggleCam() {
    if (!localStream) return;
    const video = localStream.getVideoTracks()[0];
    if (!video) return;
    camEnabled = !camEnabled;
    video.enabled = camEnabled;
    $("btn-toggle-cam").classList.toggle("off", !camEnabled);
    $("btn-toggle-cam").innerHTML = camEnabled ? '<i class="fa-solid fa-video"></i>' : '<i class="fa-solid fa-video-slash"></i>';
  }

  window.addEventListener("beforeunload", async () => {
    try { await sb.from("users").update({ is_online: false }).eq("id", myUser.id); } catch (e) {}
  });

  init();
})();
