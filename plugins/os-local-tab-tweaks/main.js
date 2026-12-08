"use strict";
const { Plugin, Workspace, WorkspaceLeaf } = require("obsidian");

// Every file gets its own tab, and only one. Opening a file puts it in a new tab next to the
// active one, unless it's already open in that tab group, in which case that tab is used.
// Ctrl and middle click still open tabs in the background, following Obsidian's own
// "focusNewTab" setting.
class TabTweaks extends Plugin {
  onload() {
    const plugin = this;
    // Tabs handed out by getLeaf that are about to have a file opened in them, mapped to
    // whether they should come to the front. Plain clicks do, Ctrl and middle clicks don't.
    const newTabs = new WeakMap();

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
        if (!newTabs.has(this)) return original.call(this, file, openState, ...rest);
        const focus = newTabs.get(this);
        newTabs.delete(this);

        const existing = plugin.findOpenTab(this, file);
        if (!existing) {
          if (focus) plugin.app.workspace.setActiveLeaf(this);
          return original.call(this, file, openState, ...rest);
        }

        // Close the new tab before Obsidian draws it, so the tab bar doesn't jump. This has
        // to happen before anything is awaited, because awaiting lets Obsidian draw a frame.
        if (this.view.getViewType() === "empty" && this.parent?.children.length > 1) this.detach();
        // Open the file in the existing tab instead, so links to headings still scroll there.
        return original.call(existing, file, { ...openState, active: openState.active || focus }, ...rest);
      }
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
