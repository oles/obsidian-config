"use strict";
const { Plugin, Workspace, WorkspaceLeaf } = require("obsidian");

// Every file gets its own tab, and only one. Opening a file puts it in a new tab next to the
// active one, unless it's already open in that tab group, in which case that tab is used.
// Ctrl and middle click still open tabs in the background, following Obsidian's own
// "focusNewTab" setting.
//
// Files also reopen where you left them, like workbench.editor.restoreViewState in VS Code.
// The scroll position and cursor are saved when a file's tab closes or moves on to another
// file. They're kept in this device's local storage, so Sync doesn't copy them.
const VIEW_STATES_KEY = "os-local-tab-tweaks-view-states";
const MAX_VIEW_STATES = 500;
// If the opener asks for one of these, like a link to a heading or a search result, it wins
// over the saved position.
const POSITION_KEYS = ["subpath", "line", "cursor", "scroll", "match", "rename"];

class TabTweaks extends Plugin {
  onload() {
    const plugin = this;
    // Tabs handed out by getLeaf that are about to have a file opened in them, mapped to
    // whether they should come to the front. Plain clicks do, Ctrl and middle clicks don't.
    const newTabs = new WeakMap();
    // Saved positions by file path, oldest first.
    this.viewStates = this.app.loadLocalStorage(VIEW_STATES_KEY) ?? {};

    this.patch(Workspace.prototype, "getLeaf", (original) =>
      function (mode, ...rest) {
        // Splits and windows keep Obsidian's own behavior.
        if (mode === "split" || mode === "window") return original.call(this, mode, ...rest);
        // A plain click normally reuses the current tab. Here it opens a new one instead.
        // Obsidian places it after the active tab, and reuses the active tab if it's empty.
        const leaf = original.call(this, "tab", ...rest);
        const focus = !mode;
        newTabs.set(leaf, focus);
        // openFile below brings the tab to the front once it knows the file isn't open already.
        // If something else is put in the tab instead of a file, bring it to the front here.
        if (focus) queueMicrotask(() => newTabs.has(leaf) && this.setActiveLeaf(leaf));
        return leaf;
      }
    );

    this.patch(WorkspaceLeaf.prototype, "openFile", (original) =>
      async function (file, openState = {}, ...rest) {
        // Moving this tab on to another file counts as closing the one it had.
        plugin.rememberViewState(this, file);

        if (!newTabs.has(this)) return original.call(this, file, plugin.withViewState(this, file, openState), ...rest);
        const focus = newTabs.get(this);
        newTabs.delete(this);

        const existing = plugin.findOpenTab(this, file);
        if (!existing) {
          if (focus) plugin.app.workspace.setActiveLeaf(this);
          return original.call(this, file, plugin.withViewState(this, file, openState), ...rest);
        }

        // Close the new tab before Obsidian draws it, so the tab bar doesn't jump. This has
        // to happen before anything is awaited, because awaiting lets Obsidian draw a frame.
        if (this.view.getViewType() === "empty" && this.parent?.children.length > 1) this.detach();
        // Open the file in the existing tab instead, so links to headings still scroll there.
        // The tab keeps its own position otherwise, so nothing saved is applied here.
        return original.call(existing, file, { ...openState, active: openState.active || focus }, ...rest);
      }
    );

    // Every way of closing a tab ends up here.
    this.patch(WorkspaceLeaf.prototype, "detach", (original) =>
      function (...args) {
        plugin.rememberViewState(this);
        return original.apply(this, args);
      }
    );

    // Saved positions follow their files when they're renamed or moved, and go when they're deleted.
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(oldPath in this.viewStates)) return;
        this.viewStates[file.path] = this.viewStates[oldPath];
        delete this.viewStates[oldPath];
        this.saveViewStates();
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (!(file.path in this.viewStates)) return;
        delete this.viewStates[file.path];
        this.saveViewStates();
      })
    );
  }

  // Finds another tab in the same tab group that has this file open in its usual view.
  // getViewState works for tabs that haven't loaded yet, unlike reading the view directly.
  findOpenTab(leaf, file) {
    const type = this.app.viewRegistry.getTypeByExtension(file.extension);
    return leaf.parent?.children.find((other) => {
      if (other === leaf) return false;
      const { type: otherType, state } = other.getViewState();
      return otherType === type && state?.file === file.path;
    });
  }

  // Saves the position of the file in this tab, unless the tab is staying on that file.
  // A tab that hasn't loaded yet has no real position, so it's skipped.
  rememberViewState(leaf, nextFile) {
    const file = leaf.view?.file;
    if (!file || file === nextFile || leaf.isDeferred) return;
    const state = leaf.getEphemeralState();
    if (!state || Object.keys(state).length === 0) return;
    // Re-adding the path moves it to the end, so the oldest positions are dropped first.
    delete this.viewStates[file.path];
    this.viewStates[file.path] = state;
    const paths = Object.keys(this.viewStates);
    for (const path of paths.slice(0, Math.max(0, paths.length - MAX_VIEW_STATES))) delete this.viewStates[path];
    this.saveViewStates();
  }

  // Adds the saved position to a file being opened, unless the opener asked for a position
  // itself or the tab already shows that file.
  withViewState(leaf, file, openState) {
    const saved = this.viewStates[file.path];
    if (!saved || leaf.view?.file === file) return openState;
    if (POSITION_KEYS.some((key) => openState.eState?.[key] !== undefined)) return openState;
    return { ...openState, eState: { ...saved, ...openState.eState } };
  }

  saveViewStates() {
    this.app.saveLocalStorage(VIEW_STATES_KEY, this.viewStates);
  }

  // Swaps out a method and puts the original back when the plugin is turned off.
  patch(target, name, wrap) {
    const original = target[name];
    target[name] = wrap(original);
    this.register(() => {
      target[name] = original;
    });
  }
}

module.exports = { default: TabTweaks };
