// nvim opens in a tab (tab.js). launch.js is the modal launcher the lazygit and claude copies use; here only its
// shell-quoting helper is reused.
import { tabLauncher } from "./tab.js";
export default tabLauncher("nvim");
