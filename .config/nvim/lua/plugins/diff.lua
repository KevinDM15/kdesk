-- Plugin: mini.diff (LazyVim extra "editor.mini-diff")
-- Description: shows which lines changed against git. A thick bar beside the line number (green added, blue changed,
-- red mark where lines were deleted) and a soft background on the changed lines (config/difflines.lua).
-- <leader>go shows the old text inline (overlay); <leader>uG turns it all off and on; ]h / [h jump between changes.
return {
  "nvim-mini/mini.diff",
  opts = {
    view = { signs = { add = "┃", change = "┃", delete = "▁" } },
  },
  init = function()
    require("config.difflines").setup()
  end,
}
