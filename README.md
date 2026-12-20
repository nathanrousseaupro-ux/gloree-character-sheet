# 📜 Glorée — Créateur de Fiche de Personnage

Interface web de création de fiche de personnage pour l'univers de fantasy original **Glorée**.
Les règles suivent la page Notion « Création de fiche de Personnage Glorée » et les pages de lore liées (races, religion, nations, monnaie).

---

## 🌟 Fonctionnalités

- **Formulaire complet** basé sur la fiche officielle de Glorée
- **Dés lancés par le joueur** : 6 dés de stats et 2 dés de santé, une seule relance chacun
- **Assignation sans doublon** : une valeur par stat, un dé repris revient dans la réserve
- **Calcul automatique** des Saves, des PV, des compétences et des emplacements d'équipement
- **Religion fidèle au lore** : branche déduite de la main dominante, statut Reconnu / Toléré / Rejeté
- **Villes du Notion** proposées selon la nation
- **Points à valider par le MJ** listés sur le formulaire et sur la fiche
- **Feuille jouable** : PV et santé mentale actuels, annotations en jeu, gains et pertes de chaque session
- **Sauvegarde / chargement JSON** (compatible avec les anciennes fiches)
- **Copie automatique** dans le navigateur, avec reprise de la dernière fiche ouverte
- **Fiche générée en 3 pages**, plus une 4e page « Carnet de jeu » si des notes ou des sessions existent

---

## 📁 Structure du Projet

```
gloree-character-sheet/
├── index.html              ← Application principale (formulaire)
├── assets/
│   ├── css/
│   │   └── style.css       ← Styles
│   └── js/
│       ├── main.js         ← Règles, dés, calculs, sauvegarde
│       └── generator.js    ← Génération de la fiche en 3 pages
└── README.md
```

---

## 🚀 Utilisation

### Option 1 — GitHub Pages
Site en ligne : https://nathanrousseaupro-ux.github.io/gloree-character-sheet/

### Option 2 — En local
```bash
git clone https://github.com/nathanrousseaupro-ux/gloree-character-sheet.git
cd gloree-character-sheet
python3 -m http.server 8000
# Puis ouvrir http://localhost:8000
```

---

## 🎲 Système de Règles

### Dés
- **Statistiques** : le joueur lance 6 dés de 20 et place chaque valeur sur une stat (une valeur par stat).
- **Aléatoire contrôlé** : un lancer où les 6 dés sont sous 10 est refait automatiquement. Rien d'autre n'est filtré.
- **Santé** : le joueur lance 2 dés de 20.
- **Relances** : on garde les dés ou on relance tout le jet, 6 lancers au maximum par jet (`MAX_THROWS` dans main.js). Le numéro du lancer gardé est inscrit sur la fiche.
- **Retour en arrière** : une seule fois par jet (stats, santé), on peut reprendre le lancer juste avant.
- **Validation** : le bouton 🔒 fige les stats et les dés de santé. Obligatoire pour générer la fiche.

### Bornes
Stats de 1 à 20, Save de −5 à +5. Les compétences vont de −5 à +5 avant bonus, +7 au maximum avec le bonus de +2.

### Conversion Stat → Save
| Stat | 1 | 2–3 | 4–5 | 6–7 | 8–9 | 10–11 | 12–13 | 14–15 | 16–17 | 18–19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Save | −5 | −4 | −3 | −2 | −1 | 0 | +1 | +2 | +3 | +4 | +5 |

La table vit dans `SAVE_TABLE` (main.js). La modifier met à jour les calculs et la table affichée.

### Compétences
- Une stat : Save de la stat.
- Deux stats (Endurance, Tromperie, Énergies, Intuition, Survivaliste, Dressage) : **moyenne des deux stats**, arrondie à l'inférieur, puis conversion en Save.
- 3 compétences bonus à +2, une seule fois par compétence.

### Santé
```
PV = max(15 ; Dé1 + Dé2 + CON × 3)
```

### Santé mentale
| Santé mentale | État | Effet |
|---|---|---|
| 90 à 100% | Apogée | +1 sur toutes les stats |
| 41 à 89% | Stable | aucun |
| 10 à 40% | Ébranlé | −1 sur toutes les stats |
| moins de 10% | Brisé | −2 sur toutes les stats |

Un nouveau personnage commence à 70%. Le modificateur s'ajoute à tous les Saves, donc à toutes les compétences. La fiche imprimée garde les valeurs de base et indique l'état.

### Blessures et malus
- **Blessures** à cocher : tête, cou, torse, dos, bras droit, bras gauche, jambe droite, jambe gauche.
- **Malus** : un seul dé de 4 de défavorisation, actif ou non. Le bouton le lance, le résultat est retiré du jet concerné.

### Emplacements d'équipement lourd
```
Emplacements = 3 + max(0, Save CON) + 3 par sac classique
```
Chaque objet lourd occupe 1 emplacement (2 dagues jumelles = 1). Le sac occupe 1 emplacement et en ajoute 3.

### Races
| Race | Taille | Âge adulte | Note |
|---|---|---|---|
| Humain | 150–210 cm | 18–59 ans | Race de base |
| Orphérique | 1,90–2,50 m | 36–119 ans | Tranches humaines × 2, longévité 100–180 ans |
| Géant | 5,5–6,3 m | 70–299 ans | Extrêmement rare, validation MJ |

### Religion
- **Foi de Glorée** : la branche découle de la main dominante (Droitier → Culte DeJour, Gaucher → Culte DeNuit, Ambidextre → L'Ascension de l'Élu). Appartenance possible au Saint Ordre des Jumeaux.
- **Culte des Demi-Grâces** : Reconnu pour un demi-dieu officiel vénéré en fidèle hiérarchique, Toléré sinon.
- **Culte des Énergies Gardiennes** : Toléré.
- **Culte d'Emar** : Rejeté.
- **Autres cultes** : déviant ou local extrême (Tolérés), fanatique, d'abnégation ou de fragmentation (Rejetés).

### Validation MJ
Race Géant, main ambidextre, statut d'Élu, classe Légende, classe secondaire.

### Classes
`Guerrier` · `Assassin` · `Ingénieur` · `Érudit` · `Prêtre` · `Tacticien` · `Maître des Bêtes` · `Alchimiste` · `Chasseur` · `Légende` *(MJ requis)*

### Monnaie
Sou Cuivré (C) · Denier de Fer (F) · Florin d'Argent (A) · Couronne Dorée (O) · Sceau Royal (R) · Pièce de Pique (P, sans valeur définie)

---

## 🎭 Jouer avec sa fiche

1. Charger sa fiche **.json** en début de partie
2. Tenir à jour les **PV actuels** et la **santé mentale** (section Statistiques)
3. Noter tout ce qui compte dans **Annotations en jeu**
4. En fin de session, remplir une entrée **Gains & Pertes**, puis reporter les changements dans l'équipement, la monnaie et la santé
5. **Sauvegarder la fiche** en .json

La page garde une copie automatique dans le navigateur et propose de reprendre la dernière fiche ouverte. Cette copie dépend du navigateur (elle disparaît si on vide ses données) : le fichier .json reste la vraie sauvegarde. Le navigateur prévient avant de fermer une fiche modifiée et non sauvegardée.

---

## 💾 Export PDF

1. Remplir le formulaire (dés lancés et placés, race, main dominante, classe principale)
2. Cliquer sur **« Générer ma Fiche de Personnage »**
3. Dans la nouvelle fenêtre : `Ctrl + P` (Windows/Linux) ou `⌘ + P` (macOS)
4. Choisir **Enregistrer en PDF**, orientation **Portrait**, marges **Minimes**

---

## ⚖️ Droits

Cet outil est créé pour l'usage personnel dans le cadre du jeu de rôle **Glorée**.

> © 2020–2026 Glorée — L'univers de Glorée, ses créations originales sont protégés par les lois sur le droit d'auteur. Toute reproduction ou utilisation commerciale non autorisée est interdite.

Les images de personnage utilisées dans les fiches sont la responsabilité des joueurs. Elles sont destinées exclusivement au loisir personnel.

---

## 🛠️ Stack Technique

- HTML5, CSS3 pur, JavaScript Vanilla (ES6+)
- Google Fonts : Cinzel · Cinzel Decorative · EB Garamond
- Aucune dépendance · Aucun build requis

---

## 🗺️ Table de jeu (`/table/`)

Plateau partagé en temps réel entre le MJ et les joueurs : https://nathanrousseaupro-ux.github.io/gloree-character-sheet/table/

- **Le MJ** clique « Créer une partie » et obtient un code (ex. `K7XQ2`) et un lien à partager. Sa page héberge la partie : il la garde ouverte pendant la séance. La partie est gardée dans son navigateur, « Reprendre la partie » rouvre le même code après un rechargement.
- **Les joueurs** saisissent le nom de leur personnage et le code, ou ouvrent le lien. Chacun reçoit un pion et ne peut déplacer que le sien.
- **Carte** : le MJ importe une image (réduite à 3000 px de côté au plus). La grille se règle à la main ou avec « Régler la grille avec une porte » : on clique les deux bords d'un encadrement de porte, on indique sa largeur (1 m par défaut), et une case vaut 1 m.
- **Marqueurs** (tout le monde) : outil « ● Marquer », un clic sur une case pose un marqueur de couleur, un clic près d'une ligne trace un trait sur la ligne. Re-cliquer retire.
- **Cases grises** (MJ) : outil « ▦ Cases grises », clic ou glisser pour griser ou rouvrir. Les joueurs ne peuvent pas y entrer. « Tout griser » puis rouvrir les cases jouables permet de définir la zone jouable dès le début.
- **Mode planification** (📐) : le calque s'affiche pour tous. Marqueurs et flèches (outil « ➜ Flèche », glisser d'une case à une autre) y sont posés sans toucher au plateau. Hors planification, la case « Calque » permet de le revoir. Le MJ peut effacer le calque.
- **Objectifs** (MJ) : outil « ◆ Objectif », icônes colorées (trésor, carte, porte, bateau, sortie, clé, personne, danger, lieu) avec un intitulé. La liste est visible de tous, le MJ coche les objectifs atteints.
- **Ping** (tout le monde) : outil « 📍 Ping » ou double-clic sur la carte, un signal animé à la couleur du joueur apparaît chez tous pendant 3 secondes. Rien n'est enregistré.
- **MJ** : pions de PNJ, bascule mode visite / combat / planification, journal partagé.

### Technique
- Aucun serveur à soi : connexion directe entre navigateurs avec [PeerJS](https://peerjs.com/) (copie locale dans `table/vendor/`). Le serveur public de PeerJS sert seulement à mettre les navigateurs en relation.
- `?local=1` : test dans plusieurs onglets du même navigateur, sans réseau. `?peer=hote:port` : autre serveur de mise en relation.
- `table/js/game.js` : état de la partie et actions (déplacer, grille, mode…). Toute modification passe par une action nommée que le MJ valide puis diffuse. Les prochaines fonctions (fiche, jets de dés, ordre de passage) s'y ajoutent.
