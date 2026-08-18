const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  getNote: (noteId) => ipcRenderer.invoke("get-note", noteId),
  getNotes: () => ipcRenderer.invoke("get-notes"),
  getMode: () => ipcRenderer.invoke("get-mode"),

  saveNote: (noteId, data) => ipcRenderer.send("save-note", noteId, data),
  createNote: () => ipcRenderer.invoke("create-note"),
  focusNote: (noteId) => ipcRenderer.send("focus-note", noteId),
  setNoteSize: (noteId, preset) => ipcRenderer.send("set-note-size", noteId, preset),
  deleteNote: (noteId) => ipcRenderer.send("delete-note", noteId),

  desktopMode: () => ipcRenderer.send("desktop-mode"),
  editMode: () => ipcRenderer.send("edit-mode"),
  minimizeNote: () => ipcRenderer.send("minimize-note"),
  closeNote: () => ipcRenderer.send("close-note"),

  onModeChanged: (callback) => {
    ipcRenderer.on("mode-changed", (_, mode) => callback(mode));
  },
});