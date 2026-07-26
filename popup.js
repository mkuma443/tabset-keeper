import {
  cleanName,
  findSetByName,
  makeRestorePlan,
  removeTabsAtIndexes,
  sameName,
  uniqueCopyName
} from "./core.mjs";

const STORAGE_KEY = "tabSets";

const elements = {
  count: document.querySelector("#tab-count"),
  select: document.querySelector("#set-select"),
  summary: document.querySelector("#set-summary"),
  open: document.querySelector("#open-button"),
  manageTabs: document.querySelector("#manage-tabs-button"),
  rename: document.querySelector("#rename-button"),
  duplicate: document.querySelector("#duplicate-button"),
  delete: document.querySelector("#delete-button"),
  saveName: document.querySelector("#save-name"),
  nameList: document.querySelector("#set-name-list"),
  save: document.querySelector("#save-button"),
  status: document.querySelector("#status"),
  dialog: document.querySelector("#name-dialog"),
  dialogTitle: document.querySelector("#dialog-title"),
  dialogName: document.querySelector("#dialog-name"),
  dialogError: document.querySelector("#dialog-error"),
  dialogConfirm: document.querySelector("#dialog-confirm"),
  tabDialog: document.querySelector("#tab-dialog"),
  tabDialogTitle: document.querySelector("#tab-dialog-title"),
  tabList: document.querySelector("#saved-tab-list"),
  tabDialogError: document.querySelector("#tab-dialog-error"),
  selectAllTabs: document.querySelector("#select-all-tabs"),
  clearTabSelection: document.querySelector("#clear-tab-selection"),
  removeTabs: document.querySelector("#remove-tabs-button")
};

let tabSets = [];
let selectedId = null;
let dialogAction = null;

function selectedSet() {
  return tabSets.find((tabSet) => tabSet.id === selectedId) ?? null;
}

function setStatus(message, type = "") {
  elements.status.textContent = message;
  elements.status.className = `status ${type}`.trim();
}

function setBusy(busy) {
  for (const button of [
    elements.open,
    elements.manageTabs,
    elements.rename,
    elements.duplicate,
    elements.delete,
    elements.save
  ]) {
    button.disabled = busy || (button !== elements.save && !selectedSet());
  }
}

async function loadSets() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  tabSets = Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
  tabSets.sort((a, b) => a.name.localeCompare(b.name, "ja"));
  selectedId = tabSets.some((tabSet) => tabSet.id === selectedId)
    ? selectedId
    : tabSets[0]?.id ?? null;
  render();
}

async function persistSets() {
  await chrome.storage.local.set({ [STORAGE_KEY]: tabSets });
  await loadSets();
}

function render() {
  elements.select.replaceChildren();
  elements.nameList.replaceChildren();
  elements.count.textContent = String(tabSets.length);

  if (tabSets.length === 0) {
    const option = new Option("まだ保存されていません", "");
    elements.select.add(option);
  } else {
    for (const tabSet of tabSets) {
      const option = new Option(tabSet.name, tabSet.id);
      option.selected = tabSet.id === selectedId;
      elements.select.add(option);

      const suggestion = document.createElement("option");
      suggestion.value = tabSet.name;
      elements.nameList.append(suggestion);
    }
  }

  const current = selectedSet();
  elements.select.disabled = !current;
  elements.open.disabled = !current;
  elements.manageTabs.disabled = !current;
  elements.rename.disabled = !current;
  elements.duplicate.disabled = !current;
  elements.delete.disabled = !current;

  if (!current) {
    elements.summary.textContent = "現在のウィンドウを保存して始めます。";
    return;
  }

  const pinnedCount = current.tabs.filter((tab) => tab.pinned).length;
  elements.summary.textContent =
    `${current.tabs.length}タブ・ピン留め${pinnedCount}件・` +
    `${formatDate(current.updatedAt)}更新`;
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

async function saveCurrentWindow() {
  const name = cleanName(elements.saveName.value);
  if (!name) {
    setStatus("タブセット名を入力してください。", "error");
    elements.saveName.focus();
    return;
  }

  setBusy(true);
  setStatus("現在のウィンドウを読み取っています…");

  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const savableTabs = tabs
      .filter((tab) => typeof tab.url === "string" && tab.url.length > 0)
      .sort((a, b) => a.index - b.index)
      .map((tab) => ({
        url: tab.url,
        title: tab.title ?? tab.url,
        pinned: Boolean(tab.pinned),
        active: Boolean(tab.active)
      }));

    if (savableTabs.length === 0) {
      throw new Error("保存できるタブがありません。");
    }

    const now = new Date().toISOString();
    const existing = findSetByName(tabSets, name);

    if (existing) {
      existing.name = name;
      existing.tabs = savableTabs;
      existing.updatedAt = now;
      selectedId = existing.id;
    } else {
      const created = {
        id: crypto.randomUUID(),
        name,
        tabs: savableTabs,
        createdAt: now,
        updatedAt: now
      };
      tabSets.push(created);
      selectedId = created.id;
    }

    await persistSets();
    elements.saveName.value = "";
    setStatus(
      existing
        ? `「${name}」を上書きしました。`
        : `「${name}」を保存しました。`,
      "success"
    );
  } catch (error) {
    setStatus(error.message || "保存に失敗しました。", "error");
  } finally {
    setBusy(false);
  }
}

async function restoreSelectedSet() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  setBusy(true);
  setStatus(`「${tabSet.name}」を復元しています…`);

  try {
    const currentTabs = (await chrome.tabs.query({ currentWindow: true }))
      .filter((tab) => Number.isInteger(tab.id))
      .sort((a, b) => a.index - b.index);
    const windowId = currentTabs[0]?.windowId;
    const plan = makeRestorePlan(tabSet.tabs, currentTabs);
    const restored = [];
    const failures = [];

    for (const match of plan.matches) {
      if (match.currentTab) {
        restored.push({
          tabId: match.currentTab.id,
          savedIndex: match.savedIndex,
          savedTab: match.savedTab
        });
        continue;
      }

      try {
        const created = await chrome.tabs.create({
          windowId,
          url: match.savedTab.url,
          active: false,
          pinned: false
        });
        restored.push({
          tabId: created.id,
          savedIndex: match.savedIndex,
          savedTab: match.savedTab
        });
      } catch {
        failures.push(match.savedTab.title || match.savedTab.url);
      }
    }

    const targetIds = restored
      .sort((a, b) => a.savedIndex - b.savedIndex)
      .map((entry) => entry.tabId);
    const targetIdSet = new Set(targetIds);
    const latestTabs = await chrome.tabs.query({ currentWindow: true });
    const extraIds = latestTabs
      .filter((tab) => Number.isInteger(tab.id) && !targetIdSet.has(tab.id))
      .sort((a, b) => a.index - b.index)
      .map((tab) => tab.id);

    await Promise.all(
      [...targetIds, ...extraIds].map((tabId) =>
        chrome.tabs.update(tabId, { pinned: false })
      )
    );

    if (targetIds.length > 0) {
      await chrome.tabs.move(targetIds, { index: 0 });
    }
    if (extraIds.length > 0) {
      await chrome.tabs.move(extraIds, { index: targetIds.length });
    }

    for (const entry of restored.sort((a, b) => a.savedIndex - b.savedIndex)) {
      if (entry.savedTab.pinned) {
        await chrome.tabs.update(entry.tabId, { pinned: true });
      }
    }

    const activeEntry =
      restored.find((entry) => entry.savedTab.active) ?? restored[0];
    if (activeEntry) {
      await chrome.tabs.update(activeEntry.tabId, { active: true });
    }

    if (failures.length > 0) {
      setStatus(
        `${targetIds.length}タブを復元しました。` +
          `${failures.length}件はブラウザ内部ページなどのため開けませんでした。`,
        "error"
      );
    } else {
      setStatus(
        `「${tabSet.name}」を復元しました。余分なタブは後ろに残しています。`,
        "success"
      );
    }
  } catch (error) {
    setStatus(error.message || "復元に失敗しました。", "error");
  } finally {
    setBusy(false);
  }
}

function openNameDialog(title, initialValue, action) {
  dialogAction = action;
  elements.dialogTitle.textContent = title;
  elements.dialogName.value = initialValue;
  elements.dialogError.textContent = "";
  elements.dialog.showModal();
  elements.dialogName.select();
}

async function confirmDialog() {
  const name = cleanName(elements.dialogName.value);
  if (!name) {
    elements.dialogError.textContent = "名前を入力してください。";
    return;
  }

  const conflict = tabSets.find(
    (tabSet) => sameName(tabSet.name, name) && tabSet.id !== selectedId
  );
  if (conflict) {
    elements.dialogError.textContent = "同じ名前のタブセットがあります。";
    return;
  }

  await dialogAction?.(name);
  elements.dialog.close();
  dialogAction = null;
}

async function renameSelected() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  openNameDialog("タブセット名を変更", tabSet.name, async (name) => {
    tabSet.name = name;
    tabSet.updatedAt = new Date().toISOString();
    await persistSets();
    setStatus(`「${name}」に変更しました。`, "success");
  });
}

async function duplicateSelected() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  openNameDialog(
    "タブセットを複製",
    uniqueCopyName(tabSets, tabSet.name),
    async (name) => {
      const now = new Date().toISOString();
      const duplicate = {
        ...structuredClone(tabSet),
        id: crypto.randomUUID(),
        name,
        createdAt: now,
        updatedAt: now
      };
      tabSets.push(duplicate);
      selectedId = duplicate.id;
      await persistSets();
      setStatus(`「${name}」を作成しました。`, "success");
    }
  );
}

async function deleteSelected() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  const confirmed = window.confirm(`「${tabSet.name}」を削除しますか？`);
  if (!confirmed) {
    return;
  }

  tabSets = tabSets.filter((item) => item.id !== tabSet.id);
  selectedId = tabSets[0]?.id ?? null;
  await persistSets();
  setStatus(`「${tabSet.name}」を削除しました。`, "success");
}

function selectedTabIndexes() {
  return [...elements.tabList.querySelectorAll("input[type='checkbox']:checked")]
    .map((checkbox) => Number(checkbox.dataset.index))
    .filter(Number.isInteger);
}

function updateRemoveTabsButton() {
  const count = selectedTabIndexes().length;
  elements.removeTabs.disabled = count === 0;
  elements.removeTabs.textContent =
    count === 0 ? "選択したタブを削除" : `${count}件のタブを削除`;
  elements.tabDialogError.textContent = "";
}

function tabDisplayUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname || parsed.protocol;
  } catch {
    return url;
  }
}

function openTabManager() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  elements.tabDialogTitle.textContent = `「${tabSet.name}」のタブを整理`;
  elements.tabDialogError.textContent = "";
  elements.tabList.replaceChildren();

  tabSet.tabs.forEach((savedTab, index) => {
    const row = document.createElement("label");
    row.className = "saved-tab-row";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.index = String(index);
    checkbox.addEventListener("change", updateRemoveTabsButton);

    const text = document.createElement("span");
    text.className = "saved-tab-text";

    const title = document.createElement("span");
    title.className = "saved-tab-title";
    title.textContent =
      `${savedTab.pinned ? "📌 " : ""}${savedTab.title || savedTab.url}`;
    title.title = savedTab.title || savedTab.url;

    const url = document.createElement("span");
    url.className = "saved-tab-url";
    url.textContent = tabDisplayUrl(savedTab.url);
    url.title = savedTab.url;

    text.append(title, url);
    row.append(checkbox, text);
    elements.tabList.append(row);
  });

  updateRemoveTabsButton();
  elements.tabDialog.showModal();
}

function setAllTabSelections(checked) {
  for (const checkbox of elements.tabList.querySelectorAll(
    "input[type='checkbox']"
  )) {
    checkbox.checked = checked;
  }
  updateRemoveTabsButton();
}

async function removeSelectedTabs() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  const indexes = selectedTabIndexes();
  if (indexes.length === 0) {
    return;
  }
  if (indexes.length >= tabSet.tabs.length) {
    elements.tabDialogError.textContent =
      "全タブは削除できません。セット自体を削除してください。";
    return;
  }

  const removedCount = indexes.length;
  tabSet.tabs = removeTabsAtIndexes(tabSet.tabs, indexes);
  tabSet.updatedAt = new Date().toISOString();
  await persistSets();
  elements.tabDialog.close();
  setStatus(
    `「${tabSet.name}」から${removedCount}件のタブを削除しました。`,
    "success"
  );
}

elements.select.addEventListener("change", () => {
  selectedId = elements.select.value;
  render();
});
elements.open.addEventListener("click", restoreSelectedSet);
elements.manageTabs.addEventListener("click", openTabManager);
elements.rename.addEventListener("click", renameSelected);
elements.duplicate.addEventListener("click", duplicateSelected);
elements.delete.addEventListener("click", deleteSelected);
elements.save.addEventListener("click", saveCurrentWindow);
elements.saveName.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    saveCurrentWindow();
  }
});
elements.dialogConfirm.addEventListener("click", confirmDialog);
elements.dialogName.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    confirmDialog();
  }
});
elements.dialog.addEventListener("close", () => {
  dialogAction = null;
});
elements.selectAllTabs.addEventListener("click", () => {
  setAllTabSelections(true);
});
elements.clearTabSelection.addEventListener("click", () => {
  setAllTabSelections(false);
});
elements.removeTabs.addEventListener("click", removeSelectedTabs);

loadSets().catch((error) => {
  setStatus(error.message || "保存データを読み込めませんでした。", "error");
});
