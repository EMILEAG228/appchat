# NovaChat — Application de chat complète

Application web de messagerie privée 1 à 1 avec :
- Inscription / connexion par **pseudo + mot de passe** (pas d'email)
- Recherche d'amis par pseudo ou ID + invitations (accepter / refuser)
- Chat en temps réel (Supabase Realtime)
- Appels **vocaux** et **vidéo** (WebRTC + Supabase pour la signalisation)
- Quota de **10 000 mots / jour / utilisateur** avec compteur en direct
- Badges (bleu = certifié, or = premium, vert = officiel)
- Page profil (pseudo, bio, photo par lien URL uniquement)
- Page admin (utilisateurs, messages, paramètres du site, statistiques)
- Design sombre moderne, responsive mobile + PC

---

## 🧱 Stack

- **HTML + CSS + JavaScript vanilla** (aucun framework, aucun build)
- **Supabase** (Auth, Postgres, Realtime) via CDN
- **WebRTC** pour les appels audio/vidéo

---

## 📁 Fichiers (tous à la racine, aucun dossier)

| Fichier | Rôle |
|---|---|
| `supabase.sql` | Script SQL à exécuter dans Supabase |
| `app.js` | Config Supabase + helpers partagés |
| `index.html` / `index.css` / `index.js` | Page d'accueil publique + auth |
| `message.html` / `message.css` / `message.js` | Page principale du chat |
| `profil.html` / `profil.css` / `profil.js` | Page profil |
| `admin.html` / `admin.css` / `admin.js` | Page admin |

---

## 🚀 Installation

### 1) Créer le projet Supabase

1. Va sur [https://supabase.com](https://supabase.com) et crée un nouveau projet.
2. Attends que la base soit prête.

### 2) Exécuter le script SQL

1. Dans le tableau de bord Supabase, ouvre **SQL Editor**.
2. Copie tout le contenu de `supabase.sql`.
3. Colle-le et clique sur **Run**.

Cela crée :
- les tables `profiles`, `friendships`, `messages`, `settings`
- les policies RLS
- les triggers (création auto du profil à l'inscription)
- l'activation Realtime
- la ligne `settings` par défaut

### 3) Récupérer les clés

Dans Supabase : **Project Settings → API**.

- Copie **Project URL** → `SUPABASE_URL`
- Copie **anon public key** → `SUPABASE_ANON_KEY`

### 4) Configurer `app.js`

Ouvre `app.js` et remplace tout en haut :

```js
const SUPABASE_URL = "COLLE_TON_URL_ICI";
const SUPABASE_ANON_KEY = "COLLE_TA_CLE_ANON_ICI";