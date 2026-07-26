import {
  cleanName,
  findSetByName,
  makeRestorePlan,
  removeTabsAtIndexes,
  resolveSelectedSetId,
  sameName,
  uniqueCopyName,
  uniqueNumberedName
} from "./core.mjs";

const STORAGE_KEY = "tabSets";
const SELECTED_SET_KEY = "selectedSetId";
const UI_LANGUAGE = chrome.i18n.getUILanguage() || "en";

function t(key, substitutions) {
  const normalizedSubstitutions = Array.isArray(substitutions)
    ? substitutions.map(String)
    : substitutions == null
      ? undefined
      : String(substitutions);
  return chrome.i18n.getMessage(key, normalizedSubstitutions) || key;
}

function localizeStaticUi() {
  document.documentElement.lang = UI_LANGUAGE;

  for (const element of document.querySelectorAll("[data-i18n]")) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll("[data-i18n-placeholder]")) {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  }
  for (const element of document.querySelectorAll("[data-i18n-aria-label]")) {
    element.setAttribute("aria-label", t(element.dataset.i18nAriaLabel));
  }
}

const elements = {
  count: document.querySelector("#tab-count"),
  select: document.querySelector("#set-select"),
  summary: document.querySelector("#set-summary"),
  open: document.querySelector("#open-button"),
  manageTabs: document.querySelector("#manage-tabs-button"),
  overwrite: document.querySelector("#overwrite-button"),
  rename: document.querySelector("#rename-button"),
  duplicate: document.querySelector("#duplicate-button"),
  delete: document.querySelector("#delete-button"),
  saveName: document.querySelector("#save-name"),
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

function nextDefaultSaveName() {
  return uniqueNumberedName(
    tabSets,
    (number) => t("defaultSetName", number)
  );
}

function fillDefaultSaveName() {
  if (!cleanName(elements.saveName.value)) {
    elements.saveName.value = nextDefaultSaveName();
  }
}

function setStatus(message, type = "") {
  elements.status.textContent = message;
  elements.status.className = `status ${type}`.trim();
}

function setBusy(busy) {
  for (const button of [
    elements.open,
    elements.manageTabs,
    elements.overwrite,
    elements.rename,
    elements.duplicate,
    elements.delete,
    elements.save
  ]) {
    button.disabled = busy || (button !== elements.save && !selectedSet());
  }
}

async function loadSets() {
  const result = await chrome.storage.local.get([
    STORAGE_KEY,
    SELECTED_SET_KEY
  ]);
  tabSets = Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
  tabSets.sort((a, b) => a.name.localeCompare(b.name, UI_LANGUAGE));
  selectedId = resolveSelectedSetId(tabSets, result[SELECTED_SET_KEY]);
  if (selectedId !== result[SELECTED_SET_KEY]) {
    await persistSelectedSet();
  }
  render();
  fillDefaultSaveName();
}

async function persistSets() {
  await chrome.storage.local.set({
    [STORAGE_KEY]: tabSets,
    [SELECTED_SET_KEY]: selectedId
  });
  await loadSets();
}

async function persistSelectedSet() {
  await chrome.storage.local.set({ [SELECTED_SET_KEY]: selectedId });
}

function render() {
  elements.select.replaceChildren();
  elements.count.textContent = String(tabSets.length);

  if (tabSets.length === 0) {
    const option = new Option(t("noSavedSets"), "");
    elements.select.add(option);
  } else {
    for (const tabSet of tabSets) {
      const option = new Option(tabSet.name, tabSet.id);
      option.selected = tabSet.id === selectedId;
      elements.select.add(option);
    }
  }

  const current = selectedSet();
  elements.select.disabled = !current;
  elements.open.disabled = !current;
  elements.manageTabs.disabled = !current;
  elements.overwrite.disabled = !current;
  elements.rename.disabled = !current;
  elements.duplicate.disabled = !current;
  elements.delete.disabled = !current;

  if (!current) {
    elements.summary.textContent = t("startBySaving");
    return;
  }

  const pinnedCount = current.tabs.filter((tab) => tab.pinned).length;
  elements.summary.textContent = t("setSummary", [
    current.tabs.length,
    pinnedCount,
    formatDate(current.updatedAt)
  ]);
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return new Intl.DateTimeFormat(UI_LANGUAGE, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

async function saveCurrentWindow() {
  const name = cleanName(elements.saveName.value);
  if (!name) {
    setStatus(t("tabSetNameRequired"), "error");
    elements.saveName.focus();
    return;
  }

  const existing = findSetByName(tabSets, name);
  if (existing) {
    selectedId = existing.id;
    render();
    try {
      await persistSelectedSet();
    } catch (error) {
      setStatus(error.message || t("saveFailed"), "error");
      return;
    }
    setStatus(t("useOverwriteForExistingName", name), "error");
    return;
  }

  setBusy(true);
  setStatus(t("readingCurrentWindow"));

  try {
    const savableTabs = await readCurrentWindowTabs();

    const now = new Date().toISOString();
    const created = {
      id: crypto.randomUUID(),
      name,
      tabs: savableTabs,
      createdAt: now,
      updatedAt: now
    };
    tabSets.push(created);
    selectedId = created.id;

    await persistSets();
    elements.saveName.value = nextDefaultSaveName();
    setStatus(t("setSaved", name), "success");
  } catch (error) {
    setStatus(error.message || t("saveFailed"), "error");
  } finally {
    setBusy(false);
  }
}

async function readCurrentWindowTabs() {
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
    throw new Error(t("noSavableTabs"));
  }
  return savableTabs;
}

async function overwriteSelectedSet() {
  const tabSet = selectedSet();
  if (!tabSet || !window.confirm(t("overwriteConfirm", tabSet.name))) {
    return;
  }

  setBusy(true);
  setStatus(t("readingCurrentWindow"));

  try {
    tabSet.tabs = await readCurrentWindowTabs();
    tabSet.updatedAt = new Date().toISOString();
    await persistSets();
    setStatus(t("setOverwritten", tabSet.name), "success");
  } catch (error) {
    setStatus(error.message || t("saveFailed"), "error");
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
  setStatus(t("restoringSet", tabSet.name));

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
        t("restorePartial", [targetIds.length, failures.length]),
        "error"
      );
    } else {
      setStatus(
        t("restoreSuccess", tabSet.name),
        "success"
      );
    }
  } catch (error) {
    setStatus(error.message || t("restoreFailed"), "error");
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
    elements.dialogError.textContent = t("nameRequired");
    return;
  }

  const conflict = tabSets.find(
    (tabSet) => sameName(tabSet.name, name) && tabSet.id !== selectedId
  );
  if (conflict) {
    elements.dialogError.textContent = t("duplicateName");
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

  openNameDialog(t("renameTitle"), tabSet.name, async (name) => {
    tabSet.name = name;
    tabSet.updatedAt = new Date().toISOString();
    await persistSets();
    setStatus(t("renamed", name), "success");
  });
}

async function duplicateSelected() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  openNameDialog(
    t("duplicateTitle"),
    uniqueCopyName(tabSets, tabSet.name, t("copyLabel")),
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
      setStatus(t("setCreated", name), "success");
    }
  );
}

async function deleteSelected() {
  const tabSet = selectedSet();
  if (!tabSet) {
    return;
  }

  const confirmed = window.confirm(t("deleteConfirm", tabSet.name));
  if (!confirmed) {
    return;
  }

  tabSets = tabSets.filter((item) => item.id !== tabSet.id);
  selectedId = tabSets[0]?.id ?? null;
  await persistSets();
  setStatus(t("setDeleted", tabSet.name), "success");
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
    count === 0 ? t("removeSelectedTabs") : t("removeTabsCount", count);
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

  elements.tabDialogTitle.textContent = t("manageSetTabsTitle", tabSet.name);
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
    elements.tabDialogError.textContent = t("cannotRemoveAllTabs");
    return;
  }

  const removedCount = indexes.length;
  tabSet.tabs = removeTabsAtIndexes(tabSet.tabs, indexes);
  tabSet.updatedAt = new Date().toISOString();
  await persistSets();
  elements.tabDialog.close();
  setStatus(
    t("tabsRemoved", [removedCount, tabSet.name]),
    "success"
  );
}

elements.select.addEventListener("change", async () => {
  selectedId = elements.select.value;
  render();
  try {
    await persistSelectedSet();
  } catch (error) {
    setStatus(error.message || t("saveFailed"), "error");
  }
});
elements.open.addEventListener("click", restoreSelectedSet);
elements.manageTabs.addEventListener("click", openTabManager);
elements.overwrite.addEventListener("click", overwriteSelectedSet);
elements.rename.addEventListener("click", renameSelected);
elements.duplicate.addEventListener("click", duplicateSelected);
elements.delete.addEventListener("click", deleteSelected);
elements.save.addEventListener("click", saveCurrentWindow);
elements.saveName.addEventListener("focus", () => {
  requestAnimationFrame(() => elements.saveName.select());
});
elements.saveName.addEventListener("blur", fillDefaultSaveName);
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

localizeStaticUi();
loadSets().catch((error) => {
  setStatus(error.message || t("loadFailed"), "error");
});
