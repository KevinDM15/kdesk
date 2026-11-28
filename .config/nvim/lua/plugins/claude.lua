return {
  "akinsho/toggleterm.nvim",
  version = "*",
  keys = {
    { "<leader>cc", desc = "Claude Code" },
  },
  opts = {
    direction = "float",
    float_opts = {
      border = "curved",
    },
  },
  config = function(_, opts)
    require("toggleterm").setup(opts)

    local Terminal = require("toggleterm.terminal").Terminal
    local claude = Terminal:new({
      cmd = "claude",
      hidden = true,
      direction = "float",
    })

    vim.keymap.set("n", "<leader>cc", function()
      claude:toggle()
    end, { desc = "Claude Code" })

    -- salir del terminal sin cerrarlo
    vim.keymap.set("t", "<Esc><Esc>", [[<C-\><C-n>]], { desc = "Salir del terminal" })
  end,
}
