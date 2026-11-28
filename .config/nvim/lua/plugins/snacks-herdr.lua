-- Plugin: snacks.nvim (images inside Herdr)
-- Two things in Herdr stop snacks.image from drawing anything:
--  1. TIOCGWINSZ reports a 0x0 pixel window, so snacks divides by zero, sends
--     `c=nan` and the terminal ignores the placement. Herdr does answer CSI 16t
--     with 10x20 px cells, so that size is used when the ioctl gives no pixels.
--  2. Herdr does not read images from a file path (kitty `t=f`), which is what
--     snacks sends for a local terminal. Snacks' "ssh" environment sends the
--     image data itself, so it is also enabled for any Herdr terminal
--     (they all export HC_TERMINAL_ID).
return {
  "folke/snacks.nvim",
  opts = function(_, opts)
    local terminal = require("snacks.image.terminal")

    local size = terminal.size
    terminal.size = function()
      local dim = size()
      if dim.cell_width > 0 and dim.cell_height > 0 then
        return dim
      end

      dim.cell_width, dim.cell_height = 10, 20
      dim.width, dim.height = dim.columns * 10, dim.rows * 20
      dim.scale = 1.25
      return dim
    end

    for _, env in ipairs(terminal.envs()) do
      if env.name == "ssh" then
        env.env = vim.tbl_extend("force", env.env or {}, { HC_TERMINAL_ID = true })
      end
    end

    return opts
  end,
}
