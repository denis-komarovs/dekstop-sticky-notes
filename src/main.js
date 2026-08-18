const { app, BrowserWindow, ipcMain, screen } = require("electron");

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

let notes = {};
const noteWindows = new Map();

let isLayingOut = false;
let editMode = false;

const NOTE_WIDTH = 310;

/* =========================
   SIZE PRESETS
========================= */

const SIZE_PRESETS = {
  small: { width: NOTE_WIDTH, height: 260 },
  standard: { width: NOTE_WIDTH, height: 400 },
  long: { width: NOTE_WIDTH, height: 650 },
  extraLong: { width: NOTE_WIDTH, height: 820 },
};

/* =========================
   DESKTOP LAYOUT
========================= */

const DESKTOP_LAYOUT = {
  rightGap: 18,
  topGap: 18,
  bottomGap: 18,
  noteGap: 14,
  columnGap: 14,
};

/* =========================
   SINGLE INSTANCE
========================= */

/*
 * Only allow one real instance.
 *
 * If the application is already running and it is launched again,
 * Electron sends the new command-line arguments to the existing instance.
 */

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (_, commandLine) => {
    const wantsDesktop = commandLine.includes("--desktop");

    if (wantsDesktop) {
      enterDesktopMode();
    } else {
      enterEditMode();
    }
  });
}

/* =========================
   STORAGE
========================= */

function getNotesPath() {
  return path.join(app.getPath("userData"), "notes.json");
}

function loadNotes() {
  const file = getNotesPath();

  if (!fs.existsSync(file)) return;

  try {
    notes = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    console.error("Failed to load notes:", error);
    notes = {};
  }
}

function saveNotes() {
  try {
    fs.writeFileSync(getNotesPath(), JSON.stringify(notes, null, 2), "utf8");
  } catch (error) {
    console.error("Failed to save notes:", error);
  }
}

/* =========================
   NOTE SIZE
========================= */

function getNoteSize(note) {
  const preset = SIZE_PRESETS[note.sizePreset] ?? SIZE_PRESETS.standard;

  return {
    width: NOTE_WIDTH,
    height: note.bounds?.height ?? preset.height,
  };
}

/* =========================
   SORT NOTES
========================= */

function sortNoteIds(noteIds) {
  return [...noteIds].sort((a, b) => {
    const noteA = notes[a];
    const noteB = notes[b];

    return (
      new Date(noteA?.createdAt ?? 0).getTime() -
      new Date(noteB?.createdAt ?? 0).getTime()
    );
  });
}

/* =========================
   GET OPEN NOTES
========================= */

function getOpenNoteIds() {
  return Array.from(noteWindows.entries())
    .filter(([, win]) => win && !win.isDestroyed())
    .map(([noteId]) => noteId);
}

/* =========================
   CALCULATE DESKTOP STACK
========================= */

function calculateDockLayout(noteIds) {
  const { workArea } = screen.getPrimaryDisplay();
  const sortedIds = sortNoteIds(noteIds);
  const positions = new Map();

  const rightEdge = workArea.x + workArea.width - DESKTOP_LAYOUT.rightGap;
  const top = workArea.y + DESKTOP_LAYOUT.topGap;
  const bottom = workArea.y + workArea.height - DESKTOP_LAYOUT.bottomGap;

  let currentRight = rightEdge;
  let currentY = top;

  sortedIds.forEach((noteId) => {
    const note = notes[noteId];

    if (!note) return;

    const { width, height } = getNoteSize(note);
    const wouldOverflow = currentY + height > bottom;

    if (wouldOverflow && currentY !== top) {
      currentRight -= NOTE_WIDTH + DESKTOP_LAYOUT.columnGap;
      currentY = top;
    }

    const x = currentRight - width;
    const y = currentY;

    positions.set(noteId, { x, y, width, height });
    currentY += height + DESKTOP_LAYOUT.noteGap;
  });

  return positions;
}

/* =========================
   APPLY DESKTOP STACK
========================= */

function layoutNoteWindows() {
  const openNoteIds = getOpenNoteIds();

  if (openNoteIds.length === 0) return;

  const layout = calculateDockLayout(openNoteIds);
  isLayingOut = true;

  for (const [noteId, bounds] of layout) {
    const win = noteWindows.get(noteId);
    const note = notes[noteId];

    if (!win || win.isDestroyed() || !note) continue;

    win.setBounds(bounds, false);

    note.bounds = {
      width: NOTE_WIDTH,
      height: bounds.height,
    };
  }

  saveNotes();

  setTimeout(() => {
    isLayingOut = false;
  }, 50);
}

/* =========================
   DESKTOP MODE
========================= */

function enterDesktopMode() {
  editMode = false;

  for (const win of noteWindows.values()) {
    if (!win || win.isDestroyed()) continue;

    win.setAlwaysOnTop(false);
    win.setIgnoreMouseEvents(true);
    win.webContents.send("mode-changed", "desktop");
    win.showInactive();
  }

  layoutNoteWindows();
}

/* =========================
   EDIT MODE
========================= */

function enterEditMode() {
  editMode = true;

  for (const win of noteWindows.values()) {
    if (!win || win.isDestroyed()) continue;

    win.setIgnoreMouseEvents(false);
    win.setAlwaysOnTop(true);
    win.webContents.send("mode-changed", "edit");

    if (win.isMinimized()) win.restore();

    win.show();
  }

  layoutNoteWindows();

  const firstWindow = noteWindows.values().next().value;
  firstWindow?.focus();
}

/* =========================
   CREATE NOTE DATA
========================= */

function createNoteData() {
  const noteId = crypto.randomUUID();

  notes[noteId] = {
    id: noteId,
    title: "Untitled",
    theme: "black",
    sizePreset: "standard",
    items: [
      {
        id: crypto.randomUUID(),
        text: "",
        completed: false,
      },
    ],
    bounds: {
      width: NOTE_WIDTH,
      height: SIZE_PRESETS.standard.height,
    },
    createdAt: new Date().toISOString(),
  };

  saveNotes();

  return noteId;
}

/* =========================
   CREATE WINDOW
========================= */

function createNoteWindow(noteId) {
  const note = notes[noteId];

  if (!note) return;

  const existing = noteWindows.get(noteId);

  if (existing && !existing.isDestroyed()) {
    if (editMode) {
      existing.show();
      existing.focus();
    }

    return;
  }

  const { width, height } = getNoteSize(note);
  const futureIds = [...getOpenNoteIds(), noteId];
  const initialLayout = calculateDockLayout(futureIds);
  const initialBounds = initialLayout.get(noteId);

  const win = new BrowserWindow({
    width,
    height,
    x: initialBounds?.x,
    y: initialBounds?.y,
    minWidth: NOTE_WIDTH,
    maxWidth: NOTE_WIDTH,
    minHeight: 220,
    frame: false,
    backgroundColor: "#0a0a0a",
    alwaysOnTop: editMode,
    skipTaskbar: true,
    movable: true,
    resizable: true,

    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  noteWindows.set(noteId, win);

  win.loadFile(path.join(__dirname, "index.html"), {
    query: { noteId },
  });

  /* =========================
     WINDOW READY
  ========================= */

  win.once("ready-to-show", () => {
    layoutNoteWindows();

    if (editMode) {
      win.setIgnoreMouseEvents(false);
      win.setAlwaysOnTop(true);
      win.webContents.send("mode-changed", "edit");
      win.show();
    } else {
      win.setAlwaysOnTop(false);
      win.setIgnoreMouseEvents(true);
      win.webContents.send("mode-changed", "desktop");
      win.showInactive();
    }
  });

  /* =========================
     MANUAL HEIGHT RESIZE
  ========================= */

  win.on("resize", () => {
    if (isLayingOut || win.isDestroyed() || !notes[noteId]) return;

    const [, newHeight] = win.getSize();

    notes[noteId].bounds = {
      width: NOTE_WIDTH,
      height: newHeight,
    };

    notes[noteId].sizePreset = "custom";

    saveNotes();
    layoutNoteWindows();
  });

  /* =========================
     CLOSED
  ========================= */

  win.on("closed", () => {
    noteWindows.delete(noteId);
    layoutNoteWindows();
  });
}

/* =========================
   APP START
========================= */

app.whenReady().then(() => {
  const startInDesktopMode = process.argv.includes("--desktop");

  loadNotes();

  const noteIds = Object.keys(notes);

  /* =========================
     FIRST EVER NOTE
  ========================= */

  if (noteIds.length === 0) {
    const noteId = createNoteData();
    createNoteWindow(noteId);
  } else {
    /* =========================
       RESTORE SAVED NOTES
    ========================= */

    sortNoteIds(noteIds).forEach((noteId) => createNoteWindow(noteId));
  }

  /* =========================
     CHOOSE STARTUP MODE
  ========================= */

  setTimeout(() => {
    if (startInDesktopMode) {
      enterDesktopMode();
    } else {
      enterEditMode();
    }
  }, 150);

  /* =========================
     GET NOTE
  ========================= */

  ipcMain.handle("get-note", (_, noteId) => notes[noteId]);

  /* =========================
     GET ALL NOTES
  ========================= */

  ipcMain.handle("get-notes", () => {
    return Object.values(notes)
      .map((note) => ({
        id: note.id,
        title: note.title || "Untitled",
        theme: note.theme || "black",
        itemCount: note.items?.length ?? 0,
        completedCount: note.items?.filter((item) => item.completed).length ?? 0,
        createdAt: note.createdAt,
      }))
      .sort(
        (a, b) =>
          new Date(a.createdAt || 0).getTime() -
          new Date(b.createdAt || 0).getTime(),
      );
  });

  /* =========================
     GET MODE
  ========================= */

  ipcMain.handle("get-mode", () => (editMode ? "edit" : "desktop"));

  /* =========================
     SAVE NOTE
  ========================= */

  ipcMain.on("save-note", (_, noteId, data) => {
    const note = notes[noteId];

    if (!note) return;

    note.title = data.title ?? note.title ?? "Untitled";
    note.items = data.items ?? note.items;
    note.theme = data.theme ?? note.theme ?? "black";

    saveNotes();
  });

  /* =========================
     CREATE NOTE
  ========================= */

  ipcMain.handle("create-note", () => {
    if (!editMode) enterEditMode();

    const noteId = createNoteData();

    createNoteWindow(noteId);
    setTimeout(layoutNoteWindows, 50);

    return noteId;
  });

  /* =========================
     FOCUS NOTE
  ========================= */

  ipcMain.on("focus-note", (_, noteId) => {
    if (!notes[noteId]) return;

    enterEditMode();
    createNoteWindow(noteId);

    const win = noteWindows.get(noteId);

    if (!win) return;

    win.show();
    win.focus();
  });

  /* =========================
     CHANGE SIZE
  ========================= */

  ipcMain.on("set-note-size", (event, noteId, preset) => {
    const dimensions = SIZE_PRESETS[preset];
    const note = notes[noteId];
    const win = BrowserWindow.fromWebContents(event.sender);

    if (!dimensions || !note || !win) return;

    note.sizePreset = preset;
    note.bounds = {
      width: NOTE_WIDTH,
      height: dimensions.height,
    };

    saveNotes();
    layoutNoteWindows();
  });

  /* =========================
     DELETE NOTE
  ========================= */

  ipcMain.on("delete-note", (_, noteId) => {
    const win = noteWindows.get(noteId);

    delete notes[noteId];
    saveNotes();

    if (win && !win.isDestroyed()) win.close();

    if (Object.keys(notes).length === 0) {
      const newId = createNoteData();
      createNoteWindow(newId);
    }

    setTimeout(layoutNoteWindows, 50);
  });

  /* =========================
     DESKTOP MODE
  ========================= */

  ipcMain.on("desktop-mode", enterDesktopMode);

  /* =========================
     EDIT MODE
  ========================= */

  ipcMain.on("edit-mode", enterEditMode);

  /* =========================
     MINIMIZE
  ========================= */

  ipcMain.on("minimize-note", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });

  /* =========================
     CLOSE
  ========================= */

  ipcMain.on("close-note", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });
});

/* =========================
   EXIT
========================= */

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});