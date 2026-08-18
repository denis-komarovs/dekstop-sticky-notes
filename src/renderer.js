const params = new URLSearchParams(window.location.search);
const noteId = params.get("noteId");

/* =========================
   ELEMENTS
========================= */

const checklist = document.querySelector("#checklist");
const titleInput = document.querySelector("#note-title");

const newNoteButton = document.querySelector("#new-note");
const minimizeButton = document.querySelector("#minimize");
const closeButton = document.querySelector("#close");
const deleteNoteButton = document.querySelector("#delete-note");
const desktopModeButton = document.querySelector("#desktop-mode");

const notesMenuButton = document.querySelector("#notes-menu-button");
const notesPanel = document.querySelector("#notes-panel");
const closeNotesPanelButton = document.querySelector("#close-notes-panel");
const notesList = document.querySelector("#notes-list");

const themeMenuButton = document.querySelector("#theme-menu-button");
const themeMenu = document.querySelector("#theme-menu");
const themeChoices = document.querySelectorAll(".theme-choice");

const sizeMenuButton = document.querySelector("#size-menu-button");
const sizeMenu = document.querySelector("#size-menu");
const sizeChoices = document.querySelectorAll("[data-size]");

/* =========================
   STATE
========================= */

let title = "Untitled";
let items = [];
let theme = "black";
let mode = "edit";

/* =========================
   IDS
========================= */

function createId() {
  return crypto.randomUUID();
}

/* =========================
   MODE
========================= */

function applyMode(newMode) {
  mode = newMode;
  document.body.dataset.mode = mode;

  if (mode === "desktop") {
    notesPanel.classList.remove("open");
    closePopupMenus();
  }
}

window.electronAPI.onModeChanged((newMode) => applyMode(newMode));

/* =========================
   SAVE
========================= */

function save() {
  window.electronAPI.saveNote(noteId, {
    title,
    items,
    theme,
  });
}

/* =========================
   THEME
========================= */

function applyTheme(newTheme, shouldSave = true) {
  const allowedThemes = ["black", "grey", "white"];

  if (!allowedThemes.includes(newTheme)) newTheme = "black";

  theme = newTheme;
  document.body.dataset.theme = theme;

  themeChoices.forEach((button) => {
    button.classList.toggle("active", button.dataset.theme === theme);
  });

  if (shouldSave) save();
}

/* =========================
   ADD ITEM
========================= */

function addItem(afterId = null) {
  const item = {
    id: createId(),
    text: "",
    completed: false,
  };

  if (!afterId) {
    items.push(item);
  } else {
    const index = items.findIndex((existing) => existing.id === afterId);
    items.splice(index + 1, 0, item);
  }

  render();
  save();

  requestAnimationFrame(() => {
    checklist.querySelector(`[data-item-id="${item.id}"]`)?.focus();
  });
}

/* =========================
   DELETE ITEM
========================= */

function deleteItem(id) {
  const index = items.findIndex((item) => item.id === id);

  items = items.filter((item) => item.id !== id);

  if (items.length === 0) {
    items.push({
      id: createId(),
      text: "",
      completed: false,
    });
  }

  render();
  save();

  requestAnimationFrame(() => {
    const inputs = checklist.querySelectorAll(".task-input");
    const target = inputs[Math.max(0, index - 1)];

    target?.focus();
  });
}

/* =========================
   TOGGLE ITEM
========================= */

function toggleItem(id) {
  const item = items.find((item) => item.id === id);

  if (!item) return;

  item.completed = !item.completed;

  render();
  save();
}

/* =========================
   UPDATE ITEM
========================= */

function updateItem(id, text) {
  const item = items.find((item) => item.id === id);

  if (!item) return;

  item.text = text;
  save();
}

/* =========================
   RENDER CHECKLIST
========================= */

function render() {
  checklist.innerHTML = "";

  items.forEach((item, index) => {
    const row = document.createElement("div");

    row.className = "checklist-item";

    if (item.completed) row.classList.add("completed");

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.className = "checkbox";
    checkbox.checked = item.completed;
    checkbox.addEventListener("change", () => toggleItem(item.id));

    const input = document.createElement("input");

    input.type = "text";
    input.className = "task-input";
    input.dataset.itemId = item.id;
    input.placeholder = index === 0 ? "Write something..." : "";
    input.value = item.text;

    input.addEventListener("input", (event) => {
      updateItem(item.id, event.target.value);
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addItem(item.id);
        return;
      }

      if (event.key === "Backspace" && input.value === "" && items.length > 1) {
        event.preventDefault();
        deleteItem(item.id);
      }
    });

    const remove = document.createElement("button");

    remove.className = "remove-item edit-control";
    remove.textContent = "×";
    remove.title = "Remove item";
    remove.addEventListener("click", () => deleteItem(item.id));

    row.append(checkbox, input, remove);
    checklist.appendChild(row);
  });
}

/* =========================
   TITLE
========================= */

titleInput.addEventListener("input", () => {
  title = titleInput.value;
  save();
});

titleInput.addEventListener("blur", () => {
  if (title.trim()) return;

  title = "Untitled";
  titleInput.value = title;
  save();
});

/* =========================
   NOTES LIST
========================= */

async function renderNotesList() {
  const notes = await window.electronAPI.getNotes();

  notesList.innerHTML = "";

  notes.forEach((note) => {
    const button = document.createElement("button");

    button.className = "note-list-item";

    if (note.id === noteId) button.classList.add("active");

    const titleElement = document.createElement("span");

    titleElement.className = "note-list-title";
    titleElement.textContent = note.title || "Untitled";

    const count = document.createElement("span");

    count.className = "note-list-count";
    count.textContent = `${note.completedCount}/${note.itemCount} completed`;

    button.append(titleElement, count);

    button.addEventListener("click", () => {
      window.electronAPI.focusNote(note.id);
      notesPanel.classList.remove("open");
    });

    notesList.appendChild(button);
  });
}

/* =========================
   MENUS
========================= */

function closePopupMenus() {
  themeMenu.classList.remove("open");
  sizeMenu.classList.remove("open");
}

notesMenuButton.addEventListener("click", async () => {
  closePopupMenus();
  await renderNotesList();
  notesPanel.classList.toggle("open");
});

closeNotesPanelButton.addEventListener("click", () => {
  notesPanel.classList.remove("open");
});

themeMenuButton.addEventListener("click", (event) => {
  event.stopPropagation();
  sizeMenu.classList.remove("open");
  themeMenu.classList.toggle("open");
});

sizeMenuButton.addEventListener("click", (event) => {
  event.stopPropagation();
  themeMenu.classList.remove("open");
  sizeMenu.classList.toggle("open");
});

/* =========================
   THEMES
========================= */

themeChoices.forEach((button) => {
  button.addEventListener("click", () => {
    applyTheme(button.dataset.theme);
    themeMenu.classList.remove("open");
  });
});

/* =========================
   SIZES
========================= */

sizeChoices.forEach((button) => {
  button.addEventListener("click", () => {
    window.electronAPI.setNoteSize(noteId, button.dataset.size);
    sizeMenu.classList.remove("open");
  });
});

/* =========================
   BUTTONS
========================= */

newNoteButton.addEventListener("click", async () => {
  await window.electronAPI.createNote();
});

desktopModeButton.addEventListener("click", () => window.electronAPI.desktopMode());
minimizeButton.addEventListener("click", () => window.electronAPI.minimizeNote());
closeButton.addEventListener("click", () => window.electronAPI.closeNote());
deleteNoteButton.addEventListener("click", () => window.electronAPI.deleteNote(noteId));

document.addEventListener("click", (event) => {
  if (!event.target.closest(".tool-menu")) closePopupMenus();
});

/* =========================
   INITIALIZE
========================= */

async function initialize() {
  const note = await window.electronAPI.getNote(noteId);

  if (!note) return;

  title = note.title ?? "Untitled";
  items = note.items ?? [];
  theme = note.theme ?? "black";

  titleInput.value = title;

  applyTheme(theme, false);

  if (items.length === 0) {
    items.push({
      id: createId(),
      text: "",
      completed: false,
    });

    save();
  }

  render();

  const currentMode = await window.electronAPI.getMode();
  applyMode(currentMode);
}

initialize();