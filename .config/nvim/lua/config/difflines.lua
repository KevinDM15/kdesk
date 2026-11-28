-- Lines changed against git get a soft background in the colour of their sign (green added, blue changed), so they
-- stand out while reading; deleted lines keep only their sign. The changes come from mini.diff (plugins/diff.lua).
-- <leader>uG (LazyVim's "Mini Diff Signs") turns the signs and these colours off and on together.
local M = {}
local ns = vim.api.nvim_create_namespace("user_diff_lines")

-- `amount` of `fg` mixed into `bg`: a background that keeps the text readable.
local function mix(fg, bg, amount)
  local out = 0
  for shift = 16, 0, -8 do
    local a, b = bit.band(bit.rshift(fg, shift), 255), bit.band(bit.rshift(bg, shift), 255)
    out = out + bit.lshift(math.floor(b + (a - b) * amount + 0.5), shift)
  end
  return out
end

local ready = false
local function colors()
  ready = true
  local bg = vim.api.nvim_get_hl(0, { name = "Normal", link = false }).bg or 0
  for kind, sign in pairs({ Add = "MiniDiffSignAdd", Change = "MiniDiffSignChange" }) do
    local fg = vim.api.nvim_get_hl(0, { name = sign, link = false }).fg
    if fg then vim.api.nvim_set_hl(0, "UserDiffLine" .. kind, { bg = mix(fg, bg, 0.16) }) end
  end
end

local function paint(buf)
  if not vim.api.nvim_buf_is_valid(buf) then return end
  if not ready then colors() end -- mini.diff defines its sign colours on setup, after this module starts
  vim.api.nvim_buf_clear_namespace(buf, ns, 0, -1)
  local data = vim.g.minidiff_disable ~= true and require("mini.diff").get_buf_data(buf)
  for _, hunk in ipairs(data and data.hunks or {}) do
    local group = hunk.type == "add" and "UserDiffLineAdd" or "UserDiffLineChange"
    for line = hunk.buf_start, hunk.buf_start + hunk.buf_count - 1 do
      pcall(vim.api.nvim_buf_set_extmark, buf, ns, line - 1, 0, { line_hl_group = group, priority = 5 })
    end
  end
end

function M.setup()
  local group = vim.api.nvim_create_augroup("UserDiffLines", { clear = true })
  vim.api.nvim_create_autocmd("ColorScheme", { group = group, callback = function() ready = false end })
  -- mini.diff fires this inside the buffer whose diff changed.
  vim.api.nvim_create_autocmd("User", { group = group, pattern = "MiniDiffUpdated", callback = function() paint(vim.api.nvim_get_current_buf()) end })
end

M.paint = paint -- for tests
return M
