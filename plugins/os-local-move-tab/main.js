"use strict";
const { Plugin } = require("obsidian");

// Mirrors moveEditorLeftInGroup and moveEditorRightInGroup in VS Code. The active tab
// moves one step within its tab group and stops at the ends instead of wrapping around.
class MoveTab extends Plugin {
  onload() {
    this.addMoveCommand("move-tab-left", "Move tab left", -1, "PageUp");
    this.addMoveCommand("move-tab-right", "Move tab right", 1, "PageDown");
  }

  addMoveCommand(id, name, offset, key) {
    this.addCommand({
      id,
      name,
      // Holding the hotkey keeps moving the tab at the key repeat rate, like VS Code.
      repeatable: true,
      // The VS Code defaults are Ctrl+Shift+PageUp and Ctrl+Shift+PageDown.
      hotkeys: [{ modifiers: ["Ctrl", "Shift"], key }],
      checkCallback: (checking) => {
        // Like VS Code, this moves the tab in the main area even while a sidebar has focus.
        const leaf = this.app.workspace.getMostRecentLeaf();
        if (!leaf?.parent?.children) return false;
        if (!checking) this.move(leaf, offset);
        return true;
      }
    });
  }

  // The tab group methods used here aren't in Obsidian's typings. This is the same sequence
  // Obsidian runs when you drag a tab to a new spot in its group.
  move(leaf, offset) {
    const group = leaf.parent;
    const from = group.children.indexOf(leaf);
    const to = Math.min(Math.max(from + offset, 0), group.children.length - 1);
    if (from === to) return;

    // Moving the tab takes it out of the page for a moment, which drops focus and can reset
    // the scroll position. Both are put back afterwards.
    const hadFocus = leaf.containerEl.contains(leaf.containerEl.doc.activeElement);
    const state = leaf.getEphemeralState();

    group.removeChild(leaf);
    leaf.setDimension(null);
    group.insertChild(to, leaf);
    group.selectTabIndex(to);

    leaf.setEphemeralState(state);
    if (hadFocus) this.app.workspace.setActiveLeaf(leaf, { focus: true });
    this.app.workspace.requestResize();
  }
}

module.exports = { default: MoveTab };
