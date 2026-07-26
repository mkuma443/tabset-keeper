export function cleanName(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function sameName(left, right) {
  return cleanName(left).localeCompare(cleanName(right), undefined, {
    sensitivity: "accent"
  }) === 0;
}

export function findSetByName(tabSets, name) {
  return tabSets.find((tabSet) => sameName(tabSet.name, name));
}

export function uniqueCopyName(tabSets, sourceName, copyLabel = "copy") {
  const base = `${cleanName(sourceName)} ${cleanName(copyLabel)}`;
  if (!findSetByName(tabSets, base)) {
    return base;
  }

  let number = 2;
  while (findSetByName(tabSets, `${base} ${number}`)) {
    number += 1;
  }
  return `${base} ${number}`;
}

export function uniqueNumberedName(tabSets, nameForNumber) {
  let number = 1;
  while (findSetByName(tabSets, nameForNumber(number))) {
    number += 1;
  }
  return nameForNumber(number);
}

export function resolveSelectedSetId(tabSets, preferredId) {
  return tabSets.some((tabSet) => tabSet.id === preferredId)
    ? preferredId
    : tabSets[0]?.id ?? null;
}

export function makeRestorePlan(savedTabs, currentTabs) {
  const availableByUrl = new Map();

  for (const tab of currentTabs) {
    const pool = availableByUrl.get(tab.url) ?? [];
    pool.push(tab);
    availableByUrl.set(tab.url, pool);
  }

  const matches = savedTabs.map((savedTab, savedIndex) => {
    const pool = availableByUrl.get(savedTab.url) ?? [];
    const currentTab = pool.shift() ?? null;
    return {
      savedIndex,
      savedTab,
      currentTab
    };
  });

  const usedIds = new Set(
    matches
      .map((match) => match.currentTab?.id)
      .filter((tabId) => Number.isInteger(tabId))
  );

  return {
    matches,
    extraTabs: currentTabs.filter((tab) => !usedIds.has(tab.id))
  };
}

export function removeTabsAtIndexes(tabs, indexes) {
  const removedIndexes = new Set(
    [...indexes].filter((index) => Number.isInteger(index) && index >= 0)
  );
  return tabs.filter((_, index) => !removedIndexes.has(index));
}
