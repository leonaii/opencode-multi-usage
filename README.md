# OpenCode Multi Usage

A Paseo plugin that shows the OpenCode Go quota of several API Keys as separate accounts in Paseo's Usage view and sidebar summary. Each account has Rolling, Weekly and Monthly windows. The plugin adds an accounts settings page and an illustrated guide, both available in English and Simplified Chinese.

The plugin manages only the API Keys you add to its settings. It does not import local OpenCode logins as accounts.

![Accounts settings in English](assets/screenshot-accounts-light.png)

## Requirements

- Paseo 0.22.4 or newer (daemon and app)
- An OpenCode Go API Key (or several)
- Windows, macOS or Linux daemon host

## Setup

1. Open Settings → Plugins → OpenCode Multi Usage.
2. On **Accounts**, select **Add account**, give it a name and paste an OpenCode Go API Key. Repeat for each Key.
3. Open Usage or the sidebar usage summary. Each Key appears under **OpenCode Go Keys** as its own account card.
4. Open the **Guide** tab for the in-app illustrated walkthrough.

Changes save immediately and apply without restarting Paseo or reloading the plugin. Select **Refresh** in Usage (or run `paseo usage ls --refresh`) to fetch a new account right away.

![Quick start guide in English](assets/screenshot-guide-quickstart-light.png)

### Built-in OpenCode Go card

Paseo has its own built-in **OpenCode Go** usage source that displays the current local OpenCode login. A plugin cannot remove that built-in card.

**Do not read local OpenCode accounts** is on by default. While on, the plugin never reads local OpenCode storage, and every configured API Key is authoritative and shown under **OpenCode Go Keys**. Duplicate API Keys cannot be added in settings; if duplicates already exist in the settings file, the first entry is used and duplicated entries are ignored without hiding every account.

Turning the switch off makes the plugin read only the single local credential that Paseo's built-in OpenCode Go card currently displays, to compare it with the configured Keys. On OpenCode 1 that is the `opencode-go` key in `auth.json`; on OpenCode 2 it is the `opencode` login when present, falling back to `opencode-go` only when the `opencode` login is missing or expired. A configured Key matching that displayed credential is hidden here and represented only by the built-in OpenCode Go card; configured Keys are no longer authoritative in that mode. Other local credentials are not hidden. If local OpenCode storage cannot be read, every configured Key is listed without error.

Paseo's built-in OpenCode Go card is a separate built-in source and cannot be removed by a plugin. If it still appears in Usage, open the Usage options gear menu and hide its card. When Paseo's OpenCode provider is disabled, Paseo hides the built-in card by default. Refreshing Usage picks up the current visibility.

Matching compares exact credentials. A local Console OAuth login and a separate API Key for the same Console workspace cannot be recognized as the same account, so both cards may appear.

![Dedupe behavior in the guide](assets/screenshot-guide-dedupe-light.png)

## Refresh behavior

- Paseo's client polls usage about every five minutes while the sidebar summary is visible.
- The plugin caches each upstream result for one minute.
- **Refresh** in Usage and `paseo usage ls --refresh` force a request immediately.
- A manual refresh that still shows older values is usually upstream opencode.ai statistics lagging.

## Data and permissions

- API Keys are stored in the host's plugin settings JSON (`$PASEO_HOME/plugin-settings/opencode-multi-usage/accounts.json`, otherwise `~/.paseo/...`). They are masked in the UI and are not put into usage report inputs or logs. Report inputs contain only the account ID and a 12-character SHA-256 fingerprint of the Key.
- The plugin sends the Key as a Bearer token to `https://opencode.ai/console/api/go/status` (3 second budget, preferred for exact meters) and falls back to `https://opencode.ai/zen/go/v1/usage` (15 second timeout).
- A Key whose Console workspace has no active OpenCode Go subscription is reported as no quota, not as a rejected Key.
- With **Do not read local OpenCode accounts** off, it runs `opencode --version` to choose the login store (OpenCode 1 keeps logins in `$XDG_DATA_HOME/opencode/auth.json`, or `~/.local/share/opencode/auth.json`; OpenCode 2 lists them with `opencode auth export --standalone`, 10 second timeout, and falls back to `auth.json` for the `opencode-go` key). It uses the single displayed credential only in memory for comparison and never logs or stores it. With the switch on (default), this code path is skipped.
- License: the plugin is MIT; the portions adapted from Paseo's built-in `opencode-go-usage-source` (`server/console.ts`, `server/usage.ts`, `server/local.ts`) are Apache-2.0. See [NOTICE](NOTICE) and [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0).
- The plugin has no build step or runtime dependency installation.

## Development

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

Load the local plugin folder:

```sh
paseo plugin install /absolute/path/to/opencode-multi-usage
paseo plugin reload opencode-multi-usage
```

## Publishing

This folder is the plugin's standalone repository (`https://github.com/leonaii/opencode-multi-usage`). Screenshots are captured from the running Paseo desktop app in English with demo accounts.

For a registry submission, paste a pinned commit URL of this repository into the submission form at `https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml`. Registry Git updates are manual: open a new submission or propose a new commit when a release changes the reviewed code.

The manifest includes English and Simplified Chinese names/descriptions and four English screenshots.

## License

MIT for this plugin's own code: see [LICENSE](LICENSE). Copyright 2026 leonai.

Portions adapted from Paseo's built-in `opencode-go-usage-source` plugin (`server/console.ts`, `server/usage.ts`, `server/local.ts`) are licensed under the Apache License, Version 2.0: see [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0) and [NOTICE](NOTICE).
