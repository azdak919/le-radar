# AGENTS — lire avant de coder

| Doc | Rôle |
|-----|------|
| **`AGENTS.md`** (ici) | Règles dures : branche et tests, interdits, non-casse |
| [`docs/agent-playbook.md`](docs/agent-playbook.md) | Architecture, banques photo, commandes, non-casse |
| [`docs/maintenance.md`](docs/maintenance.md) | Bots, CI, pipeline éditorial |

## Règles obligatoires pour les agents

- Faire uniquement ce que demande l’issue, sans remaniement non demandé. Travailler sur une branche et ouvrir une pull request vers `main` ; ne jamais pousser directement sur `main`.
- Chaque commit est signé `Azdak <azdak-qc@proton.me>`, auteur et committer, avec `git commit -s` (ligne `Signed-off-by`, exigée par la vérification DCO). Configurer ces valeurs localement pour le dépôt.
- Ne jamais mentionner le nom légal du propriétaire, son domaine personnel ni ses autres adresses de courriel dans le code, les commits (y compris leur auteur), la configuration ou la documentation. Ce projet est publié uniquement sous le pseudonyme Azdak.
- Ne jamais faire de push forcé ni réécrire un historique déjà poussé. Ajouter explicitement les fichiers voulus (`git add chemin/vers/fichier`) ; jamais `git add -A` ni `git add .`.
- Ne jamais désactiver un workflow ou un test pour faire taire un échec : corriger la cause.
- Ne toucher à aucun secret. Ne jamais versionner de jeton ni de secret.
- Quand un chantier change, mettre à jour [CHANTIERS.md](CHANTIERS.md) dans la même pull request, selon ses conventions. Chaque chantier ouvert correspond à une seule issue GitHub portant l’étiquette « chantier ».
- Rédiger l’interface et les textes en français, avec les termes de l’OQLF. Utiliser des systèmes de design libres et éprouvés plutôt que du CSS entièrement fait à la main.

## Règles propres au Radar

- Écrire le genre d’un sport au complet (« Basketball féminin »), jamais (M), (F) ni (H).
- Écrire « En cours » et « pointage ». Ne jamais employer « En direct », « non officiel », « score », « Terminé », « Final » ni « non confirmé ».

---

## ⛔ RÈGLE DURE — branche + tests avant `main`

Voir la source de vérité multi-outils :
[`../GIT-AND-TEST-SAFETY.md`](../GIT-AND-TEST-SAFETY.md) (depuis un dépôt sous `VisualCode/`)
ou `VisualCode/GIT-AND-TEST-SAFETY.md`.

**Interdit** : commit/push non testé sur `main`.  
**Obligatoire** :
1. Baseline locale sur `main` **avant** de créer la branche (repro / smoke).
2. Branche → **vérif locale** (tests + preview UI) verts → push → **PR**.
3. **Lien PR cliquable** dans la réponse (l’humain regarde, puis dit **merge and delete**).
4. Merger **seulement** sur cet ordre, **par la PR sur GitHub** (auto-merge activé :
   GitHub fusionne quand les checks CI sont verts). Le dépôt supprime la branche
   tout seul (« Automatically delete head branches »). **Pas** de merge local ni de
   `git push origin main` par un agent (les sessions cloud n’ont d’ailleurs pas le
   droit de supprimer une branche distante : HTTP 403).
   Le commit de fusion
   GitHub porte `Azdak <242694614+azdak919@users.noreply.github.com>` — accepté
   (adresse noreply déjà publique dans l’historique).

**Push ≠ livré.** Ne pas merger tout seul.  
**LE-RADAR UI/CSS** : `npm run check` + Playwright (au minimum mât/smoke) avant push.

---

## Interdit sans demande explicite

- Bulk Commons, refonte monolithe complète, nouveau Worker audio, « cleanup général »
- Ignorer blacklist / `bank:sync` pour patcher seulement le JS miroir

---

## Rappel non-casse

- **Radio Android** : un seul `<audio>`, pas de 2ᵉ son, pas de proxy audio Worker.
- **Banques** : mât ≠ pomo ≠ uni ; nations partagée ; favorites hors purge bots.
- **SW** : bump `radar-shell-vN` / `pomo-shell-vN` si le shell cache change. Plus besoin d’y penser : `npm run check` refuse un `.css`/`.js` de shell modifié sans bump, et `npm run sw:bump` bumpe + resynchronise `sw-shell-lock.json`.
- **Barre radio partagée** : `radio-barre.js` + `radio-barre.css` (Shadow DOM). Pomodoro, Solitaire et les journaux du Kiosque l'appellent en une ligne (`<script src="…/radio-barre.js" async>`). Ne pas copier ses stations, son code ou son style ailleurs : un changement ici doit arriver partout sans mise à jour des sites. Sans `radios.json`, rien ne s'affiche et le parent reçoit `data-radar-radio="off"`. Elle doit garder les mêmes informations et contrôles que la barre native (inventaire coché dans `docs/radio-barre.md`) : tout changement de la barre native se reporte dans le module. Contrat : `docs/radio-barre.md`.
- **UX** : en cas de doute, ne pas toucher — demander à l’humain.

---
