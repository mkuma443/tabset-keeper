import {
  cleanName,
  findSetByName,
  makeRestorePlan,
  sameName,
  uniqueCopyName
} from "./core.mjs";

const STORAGE_KEY = "tabSets";

const elements = {
  count: document.querySelector("#tab-count"),
  select: document.querySelector("#set-select"),
  summary: document.querySelector("#set-summary"),
  open: document.querySelector("#open-button"),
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
  dialogConfirm: document.querySelector("#dialog-confirm")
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

elements.select.addEventListener("change", () => {
  selectedId = elements.select.value;
  render();
});
elements.open.addEventListener("click", restoreSelectedSet);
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

loadSets().catch((error) => {
  setStatus(error.message || "保存データを読み込めませんでした。", "error");
});
