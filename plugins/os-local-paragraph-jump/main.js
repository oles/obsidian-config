"use strict";
const { Plugin } = require("obsidian");

// Mirrors cursorMove with "prevBlankLine" and "nextBlankLine" in VS Code, from
// MoveOperations.moveToPrevBlankLine and moveToNextBlankLine. Every cursor moves to the
// start of the nearest blank line in that direction, skipping past the blank lines it's on.
class ParagraphJump extends Plugin {
  onload() {
    this.addJumpCommand("cursor-prev-blank-line", "Move cursor to previous blank line", -1, false);
    this.addJumpCommand("cursor-next-blank-line", "Move cursor to next blank line", 1, false);
    this.addJumpCommand("select-prev-blank-line", "Select to previous blank line", -1, true);
    this.addJumpCommand("select-next-blank-line", "Select to next blank line", 1, true);
  }

  addJumpCommand(id, name, direction, select) {
    this.addCommand({
      id,
      name,
      // Holding the hotkey keeps jumping at the key repeat rate, like VS Code.
      repeatable: true,
      // Ctrl+Up and Ctrl+Down move the cursor. With Shift as well, they extend the selection.
      hotkeys: [{ modifiers: select ? ["Ctrl", "Shift"] : ["Ctrl"], key: direction < 0 ? "ArrowUp" : "ArrowDown" }],
      editorCheckCallback: (checking, editor) => {
        // VS Code only runs these while the editor has focus. Otherwise the key falls through.
        if (!editor.hasFocus()) return false;
        if (checking) return true;
        const selections = editor.listSelections().map(({ anchor, head }) => {
          const pos = { line: findBlankLine(editor, head.line, direction), ch: 0 };
          // When selecting, the start of the selection stays put and only the cursor moves.
          return { anchor: select ? anchor : pos, head: pos };
        });
        editor.setSelections(selections);
        // Scrolls only as far as needed to show the cursor, like VS Code.
        editor.scrollIntoView({ from: selections[0].head, to: selections[0].head });
        return true;
      }
    });
  }
}

function findBlankLine(editor, line, direction) {
  const last = editor.lineCount() - 1;
  const canMove = () => (direction < 0 ? line > 0 : line < last);
  // If the cursor is on a blank line, first move past the blank lines around it.
  while (canMove() && isBlank(editor, line)) line += direction;
  // Then stop at the next blank line, or at the first or last line of the note.
  while (canMove() && !isBlank(editor, line)) line += direction;
  return line;
}

// Like VS Code, a line with only spaces and tabs counts as blank.
function isBlank(editor, line) {
  return /^[ \t]*$/.test(editor.getLine(line));
}

module.exports = { default: ParagraphJump };
