"use strict";
const { Plugin, WorkspaceLeaf } = require("obsidian");

// Files reopen where you left them, like workbench.editor.restoreViewState in VS Code.
// The scroll position and cursor are saved when a file's tab closes or moves on to another
// file. They're kept in this device's local storage, so Sync doesn't copy them.
const VIEW_STATES_KEY = "os-local-remember-position";
const MAX_VIEW_STATES = 500;
// If the opener asks for one of these, like a link to a heading or a search result, it wins
// over the saved position.
const POSITION_KEYS = ["subpath", "line", "cursor", "scroll", "match", "rename"];

class RememberPosition extends Plugin {
  onload() {
    const plugin = this;
    // Saved positions by file path, oldest first.
    this.viewStates = this.app.loadLocalStorage(VIEW_STATES_KEY) ?? {};

    this.patch(WorkspaceLeaf.prototype, "openFile", (original) =>
      function (file, openState = {}, ...rest) {
        // Moving this tab on to another file counts as closing the one it had.
        plugin.rememberViewState(this, file);
        return original.call(this, file, plugin.withViewState(this, file, openState), ...rest);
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

  // Adds the saved position to a file being opened. It's left out when the opener asked for a
  // position itself, or when the file is already open in a tab, since that tab's position is
  // newer. The second check also keeps this working with Tab Tweaks, which may send the file
  // to an existing tab after this has run.
  withViewState(leaf, file, openState) {
    const saved = this.viewStates[file.path];
    if (!saved || leaf.view?.file === file || this.isOpen(file)) return openState;
    if (POSITION_KEYS.some((key) => openState.eState?.[key] !== undefined)) return openState;
    return { ...openState, eState: { ...saved, ...openState.eState } };
  }

  // Whether any tab has this file open in its usual view. getViewState works for tabs that
  // haven't loaded yet, unlike reading the view directly.
  isOpen(file) {
    const type = this.app.viewRegistry.getTypeByExtension(file.extension);
    let open = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      const { type: leafType, state } = leaf.getViewState();
      if (leafType === type && state?.file === file.path) open = true;
    });
    return open;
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

module.exports = { default: RememberPosition };
