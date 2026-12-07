"use strict";
const { Platform, Plugin, PluginSettingTab } = require("obsidian");

const DEFAULT_SETTINGS = { fastScrollSensitivity: 5 };

// Mirrors the Alt case of ScrollableElement._onMouseWheel in VS Code.
// Without Alt the event is left alone so Obsidian keeps its native scrolling.
class AltScrollSpeed extends Plugin {
  settings = { ...DEFAULT_SETTINGS };

  async onload() {
    Object.assign(this.settings, await this.loadData());
    this.addSettingTab(new SettingsTab(this.app, this));
    this.listen(window);
    this.registerEvent(this.app.workspace.on("window-open", ({ win }) => this.listen(win)));
  }

  listen(win) {
    this.registerDomEvent(win, "wheel", this.onWheel, { passive: false, capture: true });
  }

  onWheel = (event) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) return;

    // Like VS Code, Shift turns vertical scrolling sideways, except on macOS where the OS already does.
    const mostlyX = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const horizontal = mostlyX || (event.shiftKey && !Platform.isMacOS);
    const delta = mostlyX ? event.deltaX : event.deltaY;
    if (!delta) return;

    // Scroll the nearest element under the pointer that can still move in this direction.
    let target = event.target;
    while (target && !canScroll(target, horizontal, delta)) target = target.parentElement;
    if (!target) return;

    const pageSize = horizontal ? target.clientWidth : target.clientHeight;
    const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? delta * pageSize : delta;
    const distance = pixels * this.settings.fastScrollSensitivity;
    event.preventDefault();
    target.scrollBy({
      left: horizontal ? distance : 0,
      top: horizontal ? 0 : distance,
      behavior: "instant"
    });
  };
}

function canScroll(el, horizontal, delta) {
  const overflow = el.win.getComputedStyle(el)[horizontal ? "overflowX" : "overflowY"];
  if (overflow !== "auto" && overflow !== "scroll") return false;
  const position = horizontal ? el.scrollLeft : el.scrollTop;
  const max = horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
  return delta < 0 ? position > 0 : Math.ceil(position) < max;
}

class SettingsTab extends PluginSettingTab {
  getSettingDefinitions() {
    return [
      {
        name: "Fast scroll sensitivity",
        desc: "Scrolling speed multiplier when pressing Alt.",
        control: {
          type: "number",
          key: "fastScrollSensitivity",
          defaultValue: DEFAULT_SETTINGS.fastScrollSensitivity,
          step: "any",
          validate: (value) => (value > 0 ? undefined : "Must be greater than 0.")
        }
      }
    ];
  }
}

module.exports = { default: AltScrollSpeed };
