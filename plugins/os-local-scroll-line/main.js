"use strict";
const { Platform, Plugin } = require("obsidian");

// Mirrors scrollLineUp and scrollLineDown in VS Code. The view moves by one line
// height and the cursor stays where it is, even if that takes it out of view.
class ScrollLine extends Plugin {
  async onload() {
    this.addScrollCommand("scroll-line-up", "Scroll line up", -1, "ArrowUp", "PageUp");
    this.addScrollCommand("scroll-line-down", "Scroll line down", 1, "ArrowDown", "PageDown");
  }

  addScrollCommand(id, name, direction, key, macKey) {
    this.addCommand({
      id,
      name,
      // Holding the hotkey keeps scrolling at the key repeat rate, like VS Code.
      repeatable: true,
      // The VS Code defaults are Ctrl+Up and Ctrl+Down, or Ctrl+PageUp and Ctrl+PageDown on macOS.
      hotkeys: [{ modifiers: ["Ctrl"], key: Platform.isMacOS ? macKey : key }],
      editorCheckCallback: (checking, editor) => {
        // VS Code only runs these while the editor has focus. Otherwise the key falls through.
        if (!editor.hasFocus()) return false;
        if (checking) return true;
        // editor.cm is the CodeMirror view. It isn't in Obsidian's typings, but it's stable.
        const view = editor.cm;
        view.scrollDOM.scrollBy({ top: direction * view.defaultLineHeight, behavior: "instant" });
        return true;
      }
    });
  }
}

module.exports = { default: ScrollLine };
