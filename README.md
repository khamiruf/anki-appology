# Anki Appology

A mobile flashcard app that imports Anki `.apkg` decks and uses the FSRS spaced repetition algorithm for scheduling reviews.

Built with Expo (React Native) for iOS, Android, and web.

## Features

- **Import .apkg files** — reads Anki's SQLite-based deck format, extracts notes with intelligent front/back field mapping
- **FSRS scheduling** — uses ts-fsrs for optimal review intervals (Again / Hard / Good / Easy ratings)
- **Multi-language support** — Cyrillic-aware typography, CJK detection, script-adaptive line heights
- **Gesture-based review** — swipe and flip cards with haptic feedback
- **Light & dark themes** — system-driven or manual override via Settings
- **Offline-first** — all data stored locally in SQLite via expo-sqlite

## Tech Stack

| Layer | Tool |
|-------|------|
| Framework | Expo SDK 54 / React Native |
| Routing | expo-router (file-based) |
| Database | expo-sqlite (native) / sql.js (web) |
| Spaced Repetition | ts-fsrs |
| State | Zustand |
| .apkg Parsing | JSZip + SQLite |
| Fonts | Literata (display) + Rubik (body) |
| Gestures | react-native-gesture-handler |
| Haptics | expo-haptics |

## Getting Started

```bash
# Install dependencies
npm install

# Start dev server
npm start

# Platform-specific
npm run ios
npm run android
npm run web
```

## Project Structure

```
app/
  _layout.tsx          # Root layout, font loading, seed import
  (tabs)/
    index.tsx          # Today screen (due cards summary)
    decks.tsx          # Deck list
    import.tsx         # Import .apkg files
    settings.tsx       # Theme toggle
  review/
    [deckId].tsx       # Card review session

src/
  lib/
    apkg.ts            # .apkg import logic + field mapping
    seed.ts            # Seed deck auto-import
  stores/
    deckStore.ts       # Deck/card state
    reviewStore.ts     # Review session state
    themeStore.ts      # Theme preference persistence
  theme.ts             # Color palette, typography, spacing
  db/
    migrations.ts      # SQLite schema

seed/                  # Bundled .apkg decks for first-run
```

## Importing Decks

The app parses Anki's model definitions to determine which fields go on the front (target language) vs back (translation/explanation). It handles:

- Standard Front/Back models
- Multi-field models with semantic detection (russian_accented, english, sentences, etc.)
- Jlab-style Japanese decks (Tae Kim, anime sentence mining)
- Phonetics decks (Pinyin/Zhuyin/IPA)
- Template syntax including `{{furigana:Field}}` and `{{type:Field}}`

## Design

Warm forest & cream palette designed for daily language study:
- Light mode: cream backgrounds, forest green (#2D6A4F) primary
- Dark mode: warm charcoal, soft sage (#52B788) primary
- Amber accents for attention without anxiety

See `.impeccable.md` for full design context and principles.

## License

Private project.
