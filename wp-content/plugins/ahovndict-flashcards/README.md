# AhoVNdict Flashcards

A WordPress plugin that lets visitors save Japanese vocabulary as two-sided SRS
flashcards directly from the AhoVNdict dictionary popup.

## Features

| Feature | Detail |
|---------|--------|
| **Two-sided cards** | Front: kanji / selected text. Back: reading + Vietnamese meaning + example sentence |
| **Floating button** | Fixed middle-right, works on mobile and desktop |
| **SRS review** | 5 boxes; Easy → box up, Hard → reset to box 1 |
| **Guest mode** | Cards stored in `localStorage`; Export/Import JSON |
| **Logged-in mode** | Cards synced to WordPress DB via REST API |
| **Import from device** | One-click push of local cards to logged-in account |

## Requirements

- WordPress 5.6+
- PHP 7.4+
- MySQL / MariaDB (for logged-in users)

## Installation

1. Copy (or symlink) `ahovndict-flashcards/` into `wp-content/plugins/`.
2. In **WordPress Admin → Plugins**, activate **AhoVNdict Flashcards**.
3. The activation hook creates the custom table `{prefix}ahovndict_cards`.

## REST API

Base URL: `/wp-json/ahovndict/v1`

All endpoints require the user to be **logged in** and use the `X-WP-Nonce` header
(nonce value is injected into the page automatically via `wp_localize_script`).

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/cards` | List all cards for current user |
| `POST` | `/cards` | Create a new card |
| `PUT` | `/cards/{id}` | Update a card |
| `DELETE` | `/cards/{id}` | Delete a card |
| `POST` | `/cards/{id}/review` | Submit review result (`easy` or `hard`) |

### Create / update card body

```json
{
  "front":   "食べる",
  "reading": "たべる",
  "meaning": "ăn (ăn uống)",
  "example": "ご飯を食べる。"
}
```

### Review body

```json
{ "result": "easy" }
```

## SRS Schedule

| Box | Interval (Easy) |
|-----|-----------------|
| 1   | 1 day           |
| 2   | 3 days          |
| 3   | 7 days          |
| 4   | 14 days         |
| 5   | 30 days         |

Hard review resets the card to **box 1** and sets the due time to **6 hours** from
now (configurable via `hardHours` in `AhoVNDictFC`).

## Integration – calling `addCard` from the existing popup

The plugin exposes a global hook on `window.AhoVNDict.addCard(payload)`.
Call it from your existing footer snippet or dictionary popup JavaScript:

```js
// Example: save card when user clicks "Save" in the dictionary popup
window.AhoVNDict.addCard({
  front:   selectedKanji,       // required
  reading: hiraganaReading,     // optional
  meaning: vietnameseMeaning,   // optional
  example: exampleSentence      // optional
});
```

If the user is **logged in**, the card is saved to the server via REST API.  
If the user is a **guest**, the card is stored in `localStorage`.

The plugin file `assets/flashcards.js` is loaded on every front-end page.
Make sure the `window.AhoVNDict.addCard` call happens **after** the plugin script
has loaded (it is enqueued with `in_footer: true`).

## Guest Export / Import

Guests see **Export JSON** and **Import JSON** buttons in the drawer.

- **Export** downloads `ahovndict-flashcards.json`.
- **Import** reads a previously exported file and replaces the local card list.

## Logged-in: Import from Device

When a logged-in user also has cards in `localStorage` (e.g. saved while browsing
as a guest), the drawer shows an **Import from device** button that bulk-uploads
those cards to the server and clears local storage.

## Database Table

```sql
CREATE TABLE {prefix}ahovndict_cards (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NOT NULL,
  front       TEXT NOT NULL,
  reading     TEXT NOT NULL DEFAULT '',
  meaning     TEXT NOT NULL DEFAULT '',
  example     TEXT NOT NULL DEFAULT '',
  box         TINYINT UNSIGNED NOT NULL DEFAULT 1,
  due_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_review DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY (user_id),
  KEY (due_at)
);
```

## Security Notes

- All write endpoints require `is_user_logged_in()`.
- The `owns_card` permission callback verifies the `user_id` column before any
  update, delete, or review action.
- All user input is sanitized with `sanitize_text_field` / `sanitize_textarea_field`
  and inserted via `$wpdb->prepare` / parameterised helpers.
- The REST nonce is verified automatically by WordPress via the `X-WP-Nonce` header.
- No server storage for anonymous users – guests use `localStorage` only.
