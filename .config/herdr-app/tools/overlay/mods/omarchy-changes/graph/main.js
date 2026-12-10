import { View } from "gpui-kit";
import { props } from "herdr";
import { Graph } from "./graph.js";
import { Menu } from "./menu.js";
import { Dialog } from "./dialog.js";
import { Update } from "./update.js";
import { Settings } from "./settings.js";
import { MergeDialog } from "../merge.js";

// One mod, several roles: the graph (a panel or a pane), and over the window the
// right-click menu, the dialogs its actions ask first, the update window and
// the Manygit settings, and the Changes panel's Merge and sign-in dialogs (props.role).
export default class GitGraph extends View {
  init(_props, cx) {
    const role = props()?.role;
    this.part = role === "menu" ? new Menu() : role === "dialog" ? new Dialog() : role === "update" ? new Update() : role === "settings" ? new Settings() : role === "merge" || role === "auth" ? new MergeDialog() : new Graph();
    this.part.init(cx);
  }

  render(cx) { return this.part.render(cx); }
}
