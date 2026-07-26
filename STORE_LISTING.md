# Chrome Web Store Listing Draft

This document contains copy-ready text for the Chrome Web Store Developer
Dashboard. English is the default locale, with Japanese provided as a localized
listing.

## Product details

### Name

Tab Set Keeper

### Category

Productivity

### Summary — English

Save and restore named tab sets, including tab order and pinned state, in the current window.

### 概要 — 日本語

現在のウィンドウを、並び順とピン留め状態を含む名前付きタブセットとして保存・復元します。

## Detailed description — English

Save the tabs in your current window as a named set, then restore that setup
whenever you need it.

Tab Set Keeper remembers each tab's URL, order, pinned state, and active state.
When you open a saved set, matching tabs already in the current window are
reused and only missing tabs are created. Tabs outside the set are kept safely
at the end of the window instead of being closed.

Key features:

- Save the current window as a named tab set
- Preserve tab order, pinned tabs, and the active tab
- Overwrite an existing set by saving with the same name
- Reuse matching open tabs and create only missing tabs
- Rename, duplicate, and delete saved sets
- Remove selected tabs from a saved set
- Store all saved data locally in your browser
- English and Japanese interface

No account is required. Tab Set Keeper does not use analytics, advertising,
tracking, or external servers.

## 詳細説明 — 日本語

現在のウィンドウで開いているタブを名前付きのセットとして保存し、必要なとき
に同じ構成へ復元できます。

Tab Set Keeperは各タブのURL、並び順、ピン留め状態、選択状態を記憶します。
保存済みセットを開くと、現在のウィンドウにある同一URLのタブを再利用し、
不足しているタブだけを追加します。セット外のタブは閉じず、安全にウィンドウ
末尾へ残します。

主な機能:

- 現在のウィンドウを名前付きタブセットとして保存
- タブの並び順、ピン留め状態、選択中タブを維持
- 既存名で保存してタブセットを上書き
- 開いている同一タブを再利用し、不足分だけを追加
- 保存済みセットの名前変更、複製、削除
- 保存済みセットから選択したタブを削除
- すべての保存データをブラウザ内にローカル保存
- 日本語・英語インターフェース

アカウント登録は不要です。アクセス解析、広告、トラッキング、外部サーバーは
使用していません。

## Privacy tab

### Single purpose — English

Tab Set Keeper's single purpose is to save and restore user-named sets of tabs
in the current browser window, including their order, pinned state, and active
state, while reusing matching tabs that are already open.

### 単一目的 — 日本語参考訳

Tab Set Keeperの唯一の目的は、現在のブラウザウィンドウにあるタブを、並び順、
ピン留め状態、選択状態を含む名前付きセットとして保存・復元し、すでに開いて
いる同一タブを再利用することです。

### Permission justification: `tabs`

Required to read the current window's tab URLs, titles, order, pinned state, and
active state when the user saves a set. It is also required to create missing
tabs, reuse and activate matching tabs, and restore tab order and pinned state
when the user opens a saved set.

### Permission justification: `storage`

Required to store the user's named tab sets locally in the browser using
`chrome.storage.local`, and to load, overwrite, rename, duplicate, edit, or
delete those sets at the user's request.

### Remote code

No. The extension does not load or execute remote code.

### Data usage disclosure

- Web history: Yes. The extension handles the URLs and page titles of tabs in
  the current window when the user explicitly saves or restores a tab set.
- Personally identifiable information: No.
- Health information: No.
- Financial and payment information: No.
- Authentication information: No.
- Personal communications: No.
- Location: No.
- User activity such as clicks, mouse position, or keystrokes: No.
- Website content: No. The extension does not read page bodies, form entries,
  cookies, or other page content.

The disclosed tab information is used only for the extension's tab-set
functionality. It is stored locally, is not transmitted to the developer or any
external server, and is not sold or shared with third parties.

### Required certifications

The implementation is consistent with the following certifications:

- Data is not sold to third parties.
- Data is not used or transferred for purposes unrelated to the extension's
  single purpose.
- Data is not used or transferred to determine creditworthiness or for lending
  purposes.
- Human access to user data is not provided.

Review the wording shown in the Developer Dashboard before checking each box,
because Google may update the certification text.

### Privacy policy URL

https://github.com/mkuma443/tabset-keeper/blob/main/PRIVACY.md

## Additional URLs

### Homepage URL

https://github.com/mkuma443/tabset-keeper

### Support URL

https://github.com/mkuma443/tabset-keeper/issues

## Distribution

- Visibility: Public
- Regions: All regions
- Pricing: Free
- Mature content: No

## Test instructions

No account, credentials, payment, or special environment is required.

1. Open several ordinary web pages in one browser window.
2. Pin one or more tabs and arrange the tabs in a recognizable order.
3. Open Tab Set Keeper, enter a name, and save the current window.
4. Close one saved tab or change the order and pinned state.
5. Select the saved set and choose "Open in current window."
6. Confirm that missing tabs are restored, matching tabs are reused, and saved
   order and pinned state are restored.
7. Use Rename, Duplicate, Manage tabs, and Delete set to verify management
   actions.

Browser-internal pages such as `chrome://` cannot always be restored because
the browser restricts extensions from opening them.

## Graphic assets

- Store icon: 128 x 128 px — already available as `icons/icon-128.png`
- Localized screenshots: `store-assets/screenshots/`
- Small promo tile: `store-assets/promo-tile-440x280.png`
- Marquee promo tile: 1400 x 560 px — optional
