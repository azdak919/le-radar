# La revue du matin et La revue du soir

Deux articles originaux par jour, générés à partir des données du site : `news.json` (fil des médias étudiants),
`radio-schedules.json` (grilles des radios étudiantes) et `sports-masthead.json` (résultats et matchs étudiants).
Une revue n’est **pas** une réécriture : des extraits courts, un lien vers chaque original, le média et **tous** les
auteurs crédités. Sport étudiant et médias étudiants seulement, jamais de sport professionnel.

> **Publication publique : activée le 17 novembre 2026** (décision de Charles). Éditions à 7 h et 19 h 15
> (heure de Montréal), avant La une (7 h 45 et 19 h 30). La revue n’est jamais une carte ni une image de La une, ni une story. Le texte de La une (matin et soir) peut porter, en 2e ligne, le lien daté vers l’édition du jour (`https://le-radar.ca/revue/AAAA-MM-JJ-soir/`) si la page existe déjà.
> Pour désactiver : `"publish": false` dans `data/revue/config.json` (les pages déjà publiées restent).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `data/revue/config.json` | Interrupteur `publish`, heures des éditions, fenêtres, limites (articles, radio, sport, IA). |
| `scripts/revue/revue-lib.mjs` | Fenêtres horaires (heure de Montréal, DST), sélection des articles, thèmes, radio, sport, garde anti-hallucination, validation. |
| `scripts/revue/revue-ai.mjs` | Résumés de deux ou trois phrases et amorce éditoriale : cascade d’IA à poids ouverts, forfaits gratuits seulement (Groq GPT-OSS 120B, Google Gemma 4 31B, Workers AI GPT-OSS 120B), puis chapô. |
| `scripts/revue/revue-langue.mjs` | Relecture du français des résumés par LanguageTool (libre, service Docker du workflow) : accords corrigés, mot hors du français refusé. |
| `scripts/revue/revue-textes-apercu.mjs` | Banc d’essai : les mêmes articles résumés par chaque modèle disponible, côte à côte en commentaire de PR. |
| `scripts/revue/revue-render.js` | Page (chrome du site), index des archives, JSON-LD `NewsArticle`, sitemap Google News, entrées RSS. |
| `scripts/revue/revue-weather.mjs` | Prévisions ECCC (Datamart MSC, fichiers citypage XML) lues à la production de l’édition. |
| `scripts/revue/revue-games.js` | Sudoku et mots cachés déterministes (graine = date + édition), avec solutions. |
| `scripts/revue/revue-pdf-check.mjs` | Prépresse : mots imprimés les uns sur les autres dans un PDF (`pdftotext -bbox`). |
| `scripts/revue/revue-livret.mjs` | Livret à plier de la revue de la semaine : imposition des pages Lettre sur 11 × 17, sans dépendance. |
| `tests/revue-imprimeur.mjs` | Une, sport pro, résumés redondants, plancher du matin, impression, chevauchements, livret. |
| `scripts/revue/revue-run.mjs` | CLI : `--gate`, `--edition`, `--day`, `--sample --out`, `--refresh`, `--rebuild`, `--sans-meteo`. |
| `scripts/revue/revue-sample.sh`, `revue-screenshots.mjs` | Exemples matin + soir, captures (mobile 390 px, ordinateur 1280 px, clair/sombre) et PDF d’impression Letter, Legal, Tabloid, A4, A3 (`captures/impression/`). |
| `revue.css` | Styles de la page (variables du site, mode sombre). Hors coquille du service worker. |
| `.github/workflows/revue.yml` | Cron (7 h et 19 h 15, heure de Montréal, rafraîchissement à 23 h 35) + lancement manuel. |
| `.github/workflows/revue-preview.yml` | Sur PR : exemple réel avec les données en ligne et l’IA, artéfact `exemple-revue`. |
| `tests/revue.mjs`, `tests/revue-render.spec.mjs` | Génération, garde, JSON-LD, sitemaps, RSS, crons, rendu navigateur. |
| `tests/revue-une-isolation.mjs` | La revue n’est pas un item de La une ni une publication sociale par article ; le lien texte en 2e ligne n’apparaît que si l’édition existe. |
| `tests/print-formats.spec.mjs` | Impression Letter, Legal, Tabloid, A4, A3 (portrait) : revue, accueil, fiches d’article. |

## Éditions

- **Matin** (cible 7 h, fenêtre 6 h 45 – 10 h 30) : couvre depuis la revue du soir de la veille (19 h 15) ;
  résultats de la veille et du jour ; matchs du jour aux trois jours suivants ; émissions de radio 7 h – 17 h.
- **Soir** (cible 19 h 15, fenêtre 19 h – 22 h 30) : couvre la journée depuis 7 h ; résultats du jour ; matchs du
  soir même qui commencent à 19 h 15 ou plus tard (datés en absolu), puis des trois jours suivants ; émissions 19 h 15 – minuit.
- **Rafraîchissement** (23 h – 23 h 59, cron 23 h 35) : la revue du soir reçoit seulement les nouveaux résultats du
  jour (`dateModified` mis à jour, rien d’autre ne change).
- Les crons GitHub tournent en UTC et peuvent être en retard : plusieurs déclenchements couvrent l’heure normale et
  l’heure avancée ; le `--gate` décide s’il y a une édition due, et une édition déjà publiée n’est jamais refaite.
- **Fenêtre manquée** : si le passage dans la fenêtre a échoué (21 nov. 2026, 21 h 43 : la revue du soir du 20 était
  écrite puis `generate-feed.js` plantait avant le commit), le créneau reste dû jusqu’à `maxLookbackHours` (48 h),
  après la dernière revue publiée. Le run suivant, même hors fenêtre, le reprend (`--drain`) : d’abord le matin,
  noté sauté s’il n’y a aucun article, puis le soir. Un passage qui ne laisse ni page ni saut **échoue**.
  `generate-feed.js` ne bloque plus le commit : s’il plante, la page part quand même et le run finit en erreur.
- Les PDF d’impression se génèrent avec l’identifiant complet (`AAAA-MM-JJ-matin|soir`). Un `--id matin` seul faisait
  échouer le job après la génération des pages (18 nov. 2026) et rien n’était commité ; un échec PDF ne bloque plus la publication des pages.
- **Sans nouvel article, sport et radio** (26 nov. 2026) : sans nouvel article dans la période mais avec des matchs à
  venir, des résultats ou des émissions de radio, l’édition sort quand même (`publishWithoutArticles`, vrai par défaut) :
  pas de section presse, le sport puis la radio en tête (la radio d’abord s’il n’y a ni résultat ni match), une phrase
  d’amorce qui le dit, et une photo libre de campus en couverture (banque du mât, Wikimedia Commons, miroir du site
  `assets/stock-images/` sinon vignette Commons 1280 px ; l’établissement du premier match universitaire, saison du
  jour, aucun visage). Rien du tout (ni article, ni sport, ni radio) : l’édition est
  sautée et notée dans `data/revue/state.json` (`skipWithoutArticles`). `news.json` vieux de plus de 6 h : refus.
- **Plancher d’articles** (14 déc. 2026, avis d’éditeur) : `minArticles` dans `data/revue/config.json` (matin : 3,
  soir : 0). Sous le plancher, l’édition est sautée et notée dans `state.json` ; la suivante reprend sa période
  (`periodOf` recule jusqu’à la dernière revue publiée). Le soir d’un matin sauté prend aussi les résultats de la
  veille (`edition.sportsDays = 1`, gardé dans le modèle et revalidé). 8 revues du matin sur 13 (2 au 14 déc.)
  avaient 0 ou 1 article.
- **La une** (14 déc. 2026, remplace « le plus récent ») : `pickUne` (`revue-lib.mjs`) note chaque article. Une vraie
  photo compte le plus (pas une image de la banque du site, pas une photo de moins de 800 px, lue en ligne à la
  production par `probePhotoWidth`). Ensuite : un crédit de banque d’images (Unsplash, Pexels…) est pénalisé, un sujet
  de campus (Vie de campus, Éducation, mots « étudiant », « cégep »…) passe devant une dépêche internationale, puis le
  français et un auteur nommé. La fraîcheur ne fait que départager. La une est en tête du modèle : page, PDF, amorce
  de l’IA, carrousels, vidéo et revue de la semaine montrent le même article, avec sa photo (jamais celle d’un autre).
- **Sport pro** : aussi repéré par le chapô (Victoire de Montréal, Canadiens, Alouettes, Super Bowl) sauf si
  l’article parle de sport étudiant (RSEQ, U SPORTS, équipes de campus), et par le titre (trophée Lombardi, équipes de
  la LPHF, Red Wings…).
- **Rattrapage** : lancement manuel avec une date `AAAA-MM-JJ` et l’édition `matin` ou `soir` (exemple décoché).
  L’horloge est celle de l’édition, 7 h ou 19 h 15 (heure de Montréal), même hors de la fenêtre du jour.
  Les articles sont ceux de cette fenêtre (le soir commence à 7 h, il ne reprend pas la nuit du matin).
  L’index `data/revue/index.json` reste trié par date de publication. Le PDF reçoit l’identifiant
  `AAAA-MM-JJ-matin|soir`. Une édition déjà présente n’est pas réécrite (sauf `--refresh`, mise à jour sportive).
  La météo d’une date antérieure à aujourd’hui est omise : le Datamart ne garde que le jour courant, et ce n’est jamais un échec.
  Les crons et le filet après la collecte ignorent cette date.

## Heures de publication (7 h et 19 h 15, heure de Montréal)

Choisies d’après les données du site (novembre 2026) et les habitudes de lecture des 18–25 ans :

- **Articles** (`news.json` et archives depuis sept. 2025, 4 494 articles à l’heure fiable ; les horodatages à minuit
  ou à l’heure pile sont exclus) : 24 % sont publiés avant 7 h, avec un pic à 6 h (16 %) porté par The Tribune
  (92 % avant 7 h), Le Collectif (36 %) et Le Délit (23 %). Reculer à 7 h 30 ou 8 h n’ajouterait que 3 à 6 %. Le soir,
  88,8 % des articles du jour sont en ligne à 18 h, 91,5 % à 19 h et 93,5 % à 20 h ; seuls 6,5 % arrivent après 20 h
  (The Campus, Impact Campus, The Link), repris le lendemain matin. La collecte tourne chaque heure à :20 : les
  articles de 6 h sont là à 7 h. Les jours de semaine dominent (lundi 1 116, mardi 1 368 … dimanche 126).
- **Sport** : 92 des 93 matchs de semaine commencent à 18 h ou plus tard (79 à 19 h ou plus tard, 27 à 20 h ou plus
  tard). À 19 h 15, la revue du soir annonce les matchs qui commencent à cette heure ou plus tard ; les résultats
  arrivent vers 21 h – 22 h 30, d’où le rafraîchissement à 23 h 35 ; le lendemain, la revue du matin les reprend.
- **Radio** : les émissions de semaine à partir de 19 h 15 jusqu’à minuit figurent dans la revue du soir.
- **Lecture** : chez les 16–24 ans, pics au réveil et en soirée (Reuters Digital News Report ; Pew, nouvelles sur
  téléphone le matin et en fin de journée ; suivi suisse des 18–25 ans, dont 69 % d’étudiants : 18 h – 21 h aussi
  fort que le midi, baisse après 21 h).
- **La une** (réseaux sociaux) part à 7 h 45 et 19 h 30. La revue est produite **avant** : matin à 7 h (45 min d’avance, suffisantes pour la génération et le déploiement Pages), soir à 19 h 15 (cron 19 h 02, pour laisser au déploiement le temps d’aboutir avant le cron de La une à 19 h 23). Le lien texte en 2e ligne de La une n’est ajouté que si la page de l’édition est déjà en ligne ; sinon, la ligne reste omise. L’URL est l’adresse longue datée (`https://le-radar.ca/revue/AAAA-MM-JJ-matin|soir/`).

Crons (UTC, heure normale et heure avancée) : `2 11,12 * * *` (matin 7 h 02), `17,32 11,12 * * *` (secours 7 h 17 et 7 h 32),
`37 13,14 * * *` (secours tardif), `2,17,32,47 23,0 * * *` (soir 19 h 02, 17, 32 et 47), `17 1 * * *` et `37 1,2 * * *`
(secours 20 h 17 / 21 h 37), `35 3,4 * * *` (rafraîchissement 23 h 35). Filet : à la fin de la collecte
(« Update Student News »), dont le passage :20 UTC à 19 h 20 heure de Montréal, avant La une (19 h 23).
Les crons GitHub peuvent partir en retard de plusieurs heures ou ne pas aboutir (17 nov. 2026 : 20 h 02 et 20 h 37 n’ont pas eu lieu).
Le `--gate` choisit l’édition due ; `tests/revue.mjs` vérifie que crons, `config.json` et fenêtres concordent en janvier et en juillet.

## La revue n’est pas un item de La une

Les publications sociales « La une » (images du matin et du soir, `scripts/social/une-run.mjs`) lisent `news.json`,
`sports-masthead.json` et `radio-schedules.json`, jamais les fichiers internes de la revue. `selectUne` écarte tout
lien `le-radar.ca/revue/…` (la revue n’est jamais une carte, une image ou un item de La une) et `parseFeed`
(publications par article : Bluesky, Mastodon, Tumblr, Buffer) retire les revues de `feed.xml`.

En revanche, **dans le texte seulement**, si la page publique de l’édition du même créneau existe déjà
(`revue/AAAA-MM-JJ-matin|soir/index.html`), une 2e ligne s’ajoute sous l’accroche, sans couper celle-ci ni les
mentions d’auteurs :

> Consultez notre revue du soir, à imprimer avec sudoku et mots cachés : https://le-radar.ca/revue/AAAA-MM-JJ-soir/

(« du matin » pour le créneau de 7 h 45). Si la page n’existe pas, rien n’est ajouté. Instagram (légende sans lien
cliquable, encore désactivé) n’a pas cette ligne. Si le texte dépasse encore la limite du réseau après les autres
réductions, on retire la ligne plutôt que de couper l’accroche ou les auteurs. Les stories restent désactivées
(`formats.une.story.publish`). `tests/revue-une-isolation.mjs` et `tests/social-une.mjs` le garantissent.

## Lecture et impression

- À l’**écran**, la revue se lit en colonne d’environ 70 caractères. Les photos sont bornées (16:9, hauteur max. 360 px) ; une image de banque n’apparaît qu’en vignette, ou pas du tout. Météo et jeux sont visibles. En tête, un bouton « Télécharger le PDF » propose Lettre, Légal, Tabloïd, A4 et A3 (`lettre.pdf` … et le nom parlant `le-radar-revue-AAAA-MM-JJ-soir-tabloid.pdf`, via l’attribut `download` ; les anciennes URL restent. Générés à la publication par `scripts/revue/revue-pdfs.mjs`). Le bouton se traduit (« Download PDF »). Ces règles d’écran ne changent pas le CSS d’impression ni les PDF déjà produits.
- L’article s’ouvre sur une **amorce** de deux ou trois phrases (articles marquants, puis sport ou radio), sans aucun
  décompte. IA vérifiée (`ledeReject` : médias nommés, aucune formule générique, aucun chiffre ni nom inventé) ou repli
  déterministe rédigé.
- La mention « Revue préparée automatiquement par Le Radar à partir des sources citées… » est une phrase discrète en
  pied d’article.
- Établissement : **sigle seul**, comme dans La une (« UdeS », « ULaval », « Concordia », « Bishop’s ») ; nom français
  seulement s’il n’a pas de sigle (« Cégep de Jonquière »). Jamais « Nom complet (SIGLE) » (`institutionDisplay`, et
  au rendu pour les revues déjà générées). Le **nom du média** prend la couleur de l’établissement (`brand-colors.json`,
  `institution-color-lib.js`, foncée jusqu’à 4,6:1 sur blanc pour rester lisible imprimée) ; le sigle reste en couleur
  normale. Même règle sur les cartes de l’accueil (forme courte : « Université Bishop’s » → « Bishop’s »).
- Impression de la revue : **un vrai journal**. Manchette (logo du Radar à gauche de LE‑RADAR.ca, devise, filet
  double, ligne de folio : édition, date, heure de publication ; dans l’oreille gauche, accent typographique sur « Étudiante »), article **à la une** (surtitre, grand titre, tous les
  auteurs, photo, résumé) avec l’amorce « Dans cette édition », puis les rubriques en **colonnes séparées par des
  filets** : 2 colonnes en Lettre et A4, 3 en Légal, 4 en Tabloïd et A3, où la une
  gagne un **encadré « En bref »** (résultats ou prochains matchs, une régate si l’édition en a une, émissions de
  radio). Texte à empattements justifié avec césure française, grilles de radio en agate, aucun lien « Lire… », aucun
  élément d’interface ; page nommée `@page revue`, mises en page choisies par `@media print` selon la
  largeur et la hauteur de la page (`revue.css`). La mention automatique reste une phrase discrète en pied.
- **Résultats sportifs en agate** (15 déc. 2026, à l’écran comme sur papier, `sportHtml`) : un intertitre par ligue en
  toutes lettres (« Hockey universitaire féminin D1 », plus « Hockey (F) ») ; dessous, le gagnant en premier et en gras,
  « Stingers (Concordia) 3, Rouge et Or (ULaval) 0 » ; la date dans l’intertitre si toute la ligue a joué le même jour,
  sinon en tête de ligne, et nulle part si la rubrique tient en un jour ; plus de « Final » ni de ligue répétés sur
  chaque ligne. Prochains matchs et encadré « En bref » nomment aussi la discipline en toutes lettres.
- **Calibrage aéré** (`revue-pdfs.mjs`) : aussi pour une édition d’une seule page qui garde plus de 15 % de blanc en
  bas ; la photo de une grandit (8 puis 11 cm de haut au moins, 11 puis 15 cm en Tabloïd et A3).
- Imprimé seulement, en plus :
  - **aucun émoji** sur papier depuis le 14 déc. 2026 (avis d’imprimeur : un pictogramme en couleur au milieu d’un
    titre de rubrique fait journal de démonstration). La police `assets/revue/noto-color-emoji-revue.woff2` reste
    pour l’écran (`scripts/revue/subset-revue-emoji-font.py --check`) ;
  - **secrétariat de rédaction et prépresse** (14 déc. 2026, fin de `revue.css`) : texte en noir pur (plus de gris
    #111 à #666, qui bave et pâlit sur papier journal), légendes de photo à 6,5 pt au moins, un code QR par rubrique
    (sport, radio) et celui de l’édition, plus un par article ; aucun module vide (« Aucun nouveau résultat… », rubrique
    sans résultat ni match, radio sans émission : classes `revue-empty`, `revue-sub--empty`, `revue-section--empty`) ;
  - **photos** des autres articles (images du Radar seulement, crédit discret) : comme dans un journal, sur toute la
    largeur de la colonne, au-dessus du surtitre et du titre (15 déc. 2026 ; les vignettes de 3 cm flottées à droite
    écrasaient le titre en Tabloïd, « Sherbro / oke »). Paysage recadré en 2:1 en Lettre et A4 (colonnes de 9 cm), en
    16:9 en Légal, Tabloïd et A3 (colonnes de 6 cm), plus aplati au calibrage serré ; photo verticale ou presque carrée
    (affiche, couverture, logo : `is-tall`, marquée par `revue-pdfs.mjs`) entière et centrée, 4 à 5 cm de haut. Un
    article avec photo peut continuer dans la colonne suivante ; photo, surtitre, titre et signature restent ensemble.
    Une suite d’article qui réduit un trou de mise en page est gardée même si la page n’est pas encore parfaite ;
  - **titres cliquables** dans le PDF (vrais `<a href>` vers l’article d’origine, URL jamais affichée) ;
  - **météo** : prévisions publiques d’Environnement et Changement climatique Canada (Datamart MSC, fichiers
    « citypage » XML), lues **au moment de produire l’édition** (`scripts/revue/revue-weather.mjs`, stockées dans le
    modèle `weather`). Petite ligne dans la manchette (Québec et Montréal). Grand bloc en fin d’édition : villes
    universitaires (Québec, Montréal, Sherbrooke, Trois-Rivières, Rimouski, Saguenay, Gatineau, Rouyn-Noranda),
    les 14 villages du Nunavik (Kangiqsualujjuaq, Kuujjuaq, Tasiujaq, Aupaluk, Kangirsuk, Quaqtaq, Kangiqsujuaq,
    Salluit, Ivujivik, Akulivik, Puvirnituq, Inukjuak, Umiujaq, Kuujjuarapik) et Waskaganish (Eeyou Istchee), sous
    leur nom officiel. Codes de site vérifiés dans `site_list_fr.csv` et contrôlés dans chaque fichier. ECCC ne
    publie rien sous Lennoxville, Wendake, Kahnawake, Mashteuiatsh, Uashat mak Mani-utenam, ni sous les autres
    communautés d’Eeyou Istchee (Chisasibi, Wemindji, Eastmain, Nemaska, Waswanipi, Mistissini, Oujé-Bougoumou,
    Whapmagoostui) : absentes plutôt que remplacées par une ville voisine. Aucune donnée → aucun bloc
    (`--sans-meteo` ou `REVUE_WEATHER=0` pour s’en passer) ;
  - **jeux** : sudoku (solution unique) et mots cachés tirés des titres de l’édition, générés de façon déterministe à
    partir de la date et de l’édition (`scripts/revue/revue-games.js`). **Solutions** : celles de l’édition,
    repliées à l’écran ; sur papier, en petit **à l’envers** sous les grilles, comme dans un journal (SVG tourné de
    l’intérieur, `solutionsSvg` ; la rotation est rétablie dans `revue.css` contre le `transform: none` global de
    `style-chrome.css` ; une rotation CSS de la boîte entière se dessinait au mauvais endroit dans les colonnes). Renvoyées à l’édition suivante comme dans un quotidien
    (14 déc. 2026), elles manquaient dans un PDF imprimé seul ; la revue de la semaine du 12 déc. n’en avait aucune ;
  - **colophon** sobre, une seule fois à la fin : logo, « Le Réseau Académique de Découverte et d’Agrégation de
    Ressources », mention d’indépendance, nous joindre (azdak-qc@proton.me), code libre sous GNU AGPLv3, lien
    cliquable et **code QR** vers l’édition (Nayuki QR Code generator, MIT, compatible AGPLv3, déjà dans
    `scripts/vendor/`), le-radar.ca/revue, phrase sur la préparation automatique, « Conçu avec ♡ par Azdak en 2026 ».
  - Remplissage : météo, jeux, solutions et colophon ferment le flux des colonnes et occupent la fin de la dernière
    page. Le format de papier est choisi à l’impression, donc aucune bibliothèque de pagination ne peut garantir une
    dernière page pleine : elle dépend de la quantité de contenu de l’édition.
- Impression (revue, accueil, fiches d’article) : LE‑RADAR.ca et son logo au pied de chaque feuille, intertitres jamais
  seuls en bas de page ou de colonne, cartes et lignes jamais coupées, images bornées dans la page.
  `tests/print-formats.spec.mjs` produit un PDF par format et le vérifie (débordement, pages presque vides, intertitres
  orphelins, pied de page, titres présents, lus colonne par colonne).
- **Mots superposés** (`scripts/revue/revue-pdf-check.mjs`) : le calibrage de `revue-pdfs.mjs` refuse toute version où
  des mots s’impriment les uns sur les autres (boîtes de `pdftotext -bbox`, même hauteur, recouvrement de plus de 60 %
  en hauteur et 30 % en largeur) et l’avertit sinon. Du 12 au 14 déc. 2026, la règle fit-2 du Tabloïd et de l’A3
  mettait la météo en 4 colonnes et superposait les lignes des villes (56 à 118 mots par PDF) ; règle retirée.
  Sans `pdftotext`, aucun contrôle, jamais un blocage.
- **Typographie française** (`scripts/revue/revue-typo.js`, 15 déc. 2026, relecture des PDF) : dans le texte de la
  page, des PDF, des carrousels et de la vidéo, une espace déjà présente devant « : ; ? ! » et « » », après « « »,
  entre un nombre et « % », « h » ou « $ », dans « 10 h 30 » et entre une équipe et son score devient insécable (plus
  de « % » ni de score seul en tête de ligne). On n'ajoute aucune espace : les titres anglais restent tels quels.
  Crédits « Photo: » → « Photo : » ; dans un extrait, guillemets droits → “ ” et guillemet resté ouvert refermé.
  « Étudiante » du bandeau en 700 : aucune graisse absente des polices du site. Le bandeau, première ligne de la
  page, a un interligne de 1,5 et 2 pt d'air au-dessus : Chrome rogne ce qui dépasse en haut de la zone imprimable,
  et l'accent du « É » était coupé.
- **Livret à plier de la revue de la semaine** (`livret.pdf`, bouton « Livret à plier (11 × 17, recto verso) »,
  `scripts/revue/revue-livret.mjs`) : toute l’édition, météo et radio comprises, en pages Lettre imposées deux par
  deux sur 11 × 17 po à l’italienne, dans l’ordre d’un cahier plié (8 pages : recto [8 | 1] et verso [2 | 7], puis
  [6 | 3] et [4 | 5]). Les lecteurs l’impriment recto verso et le plient, sans rien régler ; à l’écran, l’ordre des
  pages est donc celui de l’imprimeur. Chaque face porte, discrètement dans la marge du haut (5 pt gris clair), sa
  consigne (« Livret 1/2 verso · feuille 2 dans la feuille 1, plier au pointillé, agrafer ») et de fins repères de
  pli en pointillé ; le menu PDF de la page répète ce mode d’emploi en une ligne. Le **PDF Lettre** reste la version dans l’ordre, pour qui n’aime pas les
  livrets (15 déc. 2026). Un cahier compte un multiple de 4 pages : `revue-pdfs.mjs` part de la version la plus
  aérée (photos et texte plus grands, suites des articles) vers la plus serrée et garde la première qui tombe juste,
  pages pleines ; sinon la plus courte, complétée de pages blanches à la fin. Imposition vectorielle sans dépendance
  (chaque page devient un XObject de formulaire, mise à jour incrémentale du PDF de Chromium). Un échec laisse les
  autres PDF et la page en ligne, avec un avertissement.

## Garde-fous (jamais de revue vide ni inventée)

1. Chaque lien, titre, média et auteur vient des données ; `validateReview` refuse la revue sinon (auteurs égaux à
   ceux du fil, extraits présents dans la source, émissions présentes dans la grille, résultats recalculés depuis le
   bandeau sportif).
2. Texte IA (résumé, chapeau) : deux ou trois phrases finies, tirées du chapô. Une sortie coupée est ramenée au
   dernier point. Rejeté sans point final, s’il pose une question ou commente, s’il n’a aucun fait du chapô absent
   du titre, s’il est trop court, trop proche du titre (Dice, seuil 0,55), ou s’il contient un chiffre ou un nom
   propre absent de la source. La comparaison ignore la casse et les accents, traite « 11 » et « 11e » comme le
   même nombre, accepte une flexion légère et une courte table de traductions (Fine Arts = Beaux-Arts, Tehran =
   Téhéran). Elle n’exige pas que tous les chiffres du chapô soient recopiés. Repli : extrait fidèle du chapô.
   Un article anglais dont le modèle a produit un français valide le garde ; sinon il reste une citation.
   Rejeté aussi s’il se répète (`redundantSentence` : une phrase dont 75 % des mots pleins sont déjà dans les
   précédentes, réglé sur les 185 résumés publiés au 14 déc. 2026) ou s’il ne dit rien (« semblables ou différentes »).
3. **Cascade d’IA gratuites** (15 déc. 2026, `revue-ai.mjs`) : des modèles à poids ouverts, sur des forfaits
   gratuits seulement, du meilleur au repli. Un fournisseur ne sert que si son secret est posé dans le dépôt :
   - **Groq, GPT-OSS 120B** (OpenAI, Apache 2.0) — secret `GROQ_API_KEY` (compte gratuit sur console.groq.com, sans
     carte). 100 requêtes et 200 000 jetons par jour, 10 requêtes et 8 000 jetons par minute : 20 s entre deux appels
     (`REVUE_GROQ_GAP_MS`). Une édition fait de 3 à 7 appels.
   - **Google AI Studio, Gemma 4 31B** (poids ouverts) — secret `GEMINI_API_KEY` (aistudio.google.com, sans carte).
     Quota par projet, affiché dans AI Studio. Au forfait gratuit, Google peut se servir des requêtes pour ses
     produits : ce sont des extraits d’articles déjà publiés.
   - **Cloudflare Workers AI, GPT-OSS 120B** (raisonnement léger) — secrets `CLOUDFLARE_AI_TOKEN` et
     `CLOUDFLARE_ACCOUNT_ID`, comme avant. Banc d’essai du 15 déc. 2026 : 9 résumés retenus sur 11, contre 7 pour
     Llama 3.3 70B (l’ancien défaut) et 6 pour Mistral Small 3.1, en 20 s et ~550 neurones. Un passage s’arrête à
     1 800 neurones estimés (10 000 par jour). `REVUE_WORKERS_MODEL` peut nommer un autre modèle ; Llama 3.3 70B
     garde la route native de Cloudflare.

   Quota (429), forfait (402/403) ou deux échecs : fournisseur suivant pour le reste du passage. Un résumé refusé
   par les garde-fous est redemandé une fois au fournisseur suivant. Tous en échec : chapô, comme avant. Le modèle
   qui a écrit le plus de résumés signe l’édition (`generator`, ours : « IA ouverte (GPT-OSS 120B et Llama 3.3
   70B) »). `REVUE_AI_PROVIDERS=groq,workers` restreint ou réordonne ; `REVUE_AI=off` coupe tout.
4. **Relecture du français** (`revue-langue.mjs`) : LanguageTool (libre, LGPL), en service Docker des workflows qui
   appellent l’IA (image épinglée par empreinte), relit chaque résumé et l’amorce sur le runner ; aucun texte ne sort.
   Une faute de grammaire en minuscules avec une seule correction proposée est corrigée. Un mot inconnu en
   minuscules qui n’est pas repris d’une source française (« championnats nationals », traduction ratée) fait
   refuser le résumé, redemandé au fournisseur suivant. Noms propres, style et typographie ne sont jamais touchés.
   Serveur injoignable : pas de relecture, rien de bloqué.
5. **Banc d’essai** (*Revue — aperçu des huit textes*, sur toute PR qui touche l’IA) : les mêmes articles de
   référence résumés par chaque modèle disponible, en lots de 4, côte à côte en commentaire de PR, avec les refus
   et les corrections. Pour choisir l’ordre de la cascade sur pièces.
6. Avant écriture : tout lien de la page qui ne vient pas du modèle fait échouer l’écriture.

## Activer la publication (décision de Charles)

1. `"publish": true` est en vigueur depuis le 17 novembre 2026. Le menu du site (Accueil, Revue, Médias, …)
   pointe vers `/revue/` en français et « Review » en anglais.
2. Le flux « Revue — matin et soir » écrit `revue/AAAA-MM-JJ-matin|soir/`, l’index
   `revue/`, `sitemap-news.xml`, ajoute la ligne `Sitemap: …/sitemap-news.xml` à `robots.txt`, et les revues entrent
   dans `sitemap.xml`, `feed.xml` (contenu complet, image, catégories) et `llms.txt`. Pages se redéploie seul
   (`pages-deploy.yml` écoute ce flux). Lancement manuel possible : *Actions → Revue — matin et soir → Run workflow*.
3. Vérifier la première page publiée (Rich Results Test pour le JSON-LD, validateur RSS).
4. **Google Search Console** (propriété `le-radar.ca`) : *Sitemaps* → soumettre `https://le-radar.ca/sitemap-news.xml`
   (le `sitemap.xml` est déjà connu) ; *Inspection d’URL* sur une revue pour demander l’indexation si souhaité.
5. **Google News / Publisher Center** : il n’est plus possible d’ajouter une source manuellement ; l’inclusion
   dans Google News est algorithmique (contenu original, dates claires, auteurs, page de politique éditoriale,
   coordonnées). Publisher Center reste facultatif pour gérer l’apparence de la publication (nom, logo, sections) une
   fois que Google la reconnaît. Respecter les règles de contenu de Google News : la mention « préparée
   automatiquement par Le Radar à partir des sources citées » figure en pied de chaque revue.

Désactiver : repasser `"publish": false`. Les pages déjà publiées restent ; `sitemap-news.xml` se vide (48 h).

## Vidéo muette (X, Bluesky, Mastodon)

La vidéo n'est générée et publiée que si la revue compte **au moins 2 articles**. Avec 0 ou 1 article, `revue.mp4` n'est pas produit : X, Bluesky et Mastodon reçoivent les images fixes du carrousel, pour que les horaires de matchs et une édition courte restent lisibles et zoomables. Instagram, TikTok, LinkedIn et Facebook gardent leurs carrousels dans tous les cas.

À partir de 2 articles, `scripts/revue/revue-pdfs.mjs` écrit `revues/<id>/revue.mp4` et `revue-video.json` : carré 1080×1080, H.264 High (`avc1`), `yuv420p`, `+faststart`, 30 im/s, **sans piste audio**, en principe 1 à 2 Mo. Couverture 2,2 s, jusqu'à 6 articles 2,4 s, carton final 2,4 s. La barre du haut a un segment par diapositive ; le segment actif se remplit pendant la diapositive.

La marque (icône `/assets/icon-512.png` + `LE-RADAR.ca`) est sur chaque diapositive : plus grande sur la couverture, en tête des articles et du carton.

Couverture sans article : la ligne de décompte ne dit jamais « 0 article ». Elle nomme ce que l'édition contient (horaire des prochains matchs, radios étudiantes, résultats, ou la combinaison présente). Le texte du post et le texte alternatif de la couverture disent la même chose.

Publication (`scripts/social/revue-post.mjs`, flux « Social — La revue ») :

| Réseau | Envoi | Repli |
| --- | --- | --- |
| X (Buffer) | `assets: [{ video: { url } }]` — l'URL doit être publique, HTTPS, directe et **encore là à l'heure de publication** (`https://le-radar.ca/revues/<id>/revue.mp4`). Buffer ne reçoit pas le fichier. Pas de `thumbnailUrl` (l'API le refuse). | 4 images du carrousel si l'URL n'est pas encore servie après l'heure, ou si `createPost` échoue. Avant l'heure, on réessaie au passage suivant. |
| Bluesky | `com.atproto.server.getServiceAuth` (`aud` `did:web:video.bsky.app`, `lxm` `app.bsky.video.uploadVideo`), puis `POST https://video.bsky.app/xrpc/app.bsky.video.uploadVideo`, attente de `JOB_STATE_COMPLETED`, embed `app.bsky.embed.video` avec `aspectRatio: { width: 1080, height: 1080 }`. Les octets viennent du fichier du dépôt. | 4 images si le téléversement ou l'encodage est refusé. |
| Mastodon | `POST /api/v2/media` (vidéo), puis `GET /api/v1/media/:id` jusqu'à ce que `url` soit rempli (traitement asynchrone, ~1 min au plus). | 4 images si le média reste en traitement ou est refusé. |

`ffmpeg` est installé dans le flux « Revue — matin et soir » (les images Ubuntu récentes l'ont déjà). Sans ffmpeg, ou si l'encodage échoue, la revue est quand même publiée et les trois réseaux restent sur les images. Rien de tout cela ne dépend d'un agent externe.

```bash
node tests/revue-video.mjs
npx playwright test tests/revue-video.spec.mjs --project=main
```

## Commandes utiles

```bash
node scripts/revue/revue-run.mjs --gate --now 2026-11-17T07:02:00-05:00   # édition due ?
bash scripts/revue/revue-sample.sh /tmp/exemple-revue                       # exemples + captures (sans IA en local)
node scripts/revue/revue-run.mjs --sample --edition soir --day 2026-11-16 --at 19:15 --out /tmp/x
# Rattrapage réel (ne pas lancer sans décision) : matin d’abord, puis le soir.
# gh workflow run revue.yml --ref main -f edition=matin -f sample=false -f day=2026-11-20
# gh workflow run revue.yml --ref main -f edition=soir -f sample=false -f day=2026-11-20
npm run test:revue && npx playwright test tests/revue-render.spec.mjs tests/print-formats.spec.mjs --project=main
PRINT_OUT=/tmp/impression npx playwright test tests/print-formats.spec.mjs --project=main   # garde les PDF
```
