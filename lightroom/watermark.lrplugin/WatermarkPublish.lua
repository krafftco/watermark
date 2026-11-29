-- The Publish Service: a collection in Lightroom is a set of works in your Watermark vault. Since 1.1 the same door is in
-- File > Export (Export To: Watermark): select photographs, press Export, and they go to the vault without a collection.
local LrView = import 'LrView'
local LrDialogs = import 'LrDialogs'
local LrTasks = import 'LrTasks'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrHttp = import 'LrHttp'
local A = require 'WatermarkAPI'

local P = {}
P.supportsIncrementalPublish = true
P.titleForPublishedCollection = 'Watermark collection'
P.allowFileFormats = { 'JPEG', 'TIFF' }
P.hideSections = { 'exportLocation', 'video' } -- the maker's own file naming stays: the name rides in with the file
P.hidePrintResolution = true
P.canExportVideo = false
P.exportPresetFields = {
  { key = 'house', default = A.DEFAULT },
  { key = 'who', default = '' },
  { key = 'placeFrom', default = 'city' }, -- city | sublocation | none
  { key = 'keep', default = false },       -- also leave the full-size file in a folder of the maker's
  { key = 'keepIn', default = '' },
  { key = 'houseSettings', default = true }, -- the settings the house recommends, unless the maker unticks it
}
-- The master, never an export for the web. Always: full size, every word of metadata, no sharpening for screen, nothing
-- laid over the picture. With "the house's settings" on (the default): JPEG at 100 in Display P3 (the widest colour the
-- house shows; an sRGB master can never get it back), or a TIFF at 16 bits, ZIP-packed, in the maker's own colour space.
function P.updateExportSettings(e)
  if e.LR_format ~= 'TIFF' then e.LR_format = 'JPEG'; e.LR_jpeg_quality = 1 end
  if e.houseSettings ~= false then
    if e.LR_format == 'TIFF' then e.LR_export_bitDepth = 16; e.LR_tiff_compressionMethod = 'compressionMethod_ZIP'
    else e.LR_export_colorSpace = 'DisplayP3'; e.LR_jpeg_useLimitSize = false end
  end
  e.LR_useWatermark = false
  e.LR_size_doConstrain = false
  e.LR_outputSharpeningOn = false
  e.LR_embeddedMetadataOption = 'all'
  e.LR_minimizeEmbeddedMetadata = false
end

local function status(props)
  if A.key(props) then props.who = props.who ~= '' and props.who or 'Signed in'; props.signedIn = true
  else props.who = 'Not signed in'; props.signedIn = false end
end

function P.startDialog(props) status(props) end

function P.sectionsForTopOfDialog(f, props)
  local bind = LrView.bind
  return { {
    title = 'Watermark',
    synopsis = bind 'who',
    f:row { f:static_text { title = 'Your vault at', width = 120 }, f:edit_field { value = bind 'house', width_in_chars = 32 } },
    f:row { f:static_text { title = bind 'who', fill_horizontal = 1 },
      f:push_button { title = 'Sign in', enabled = LrView.bind { key = 'signedIn', transform = function(v) return not v end }, action = function()
        LrTasks.startAsyncTask(function()
          local m, err = A.login(props, 'Lightroom Classic', function(t) props.who = t end)
          if m then props.who = 'Signed in as ' .. (m.name or 'you'); props.signedIn = true else props.who = 'Not signed in'; LrDialogs.message('Watermark', err or 'Not signed in.') end
        end)
      end },
      f:push_button { title = 'Sign out', enabled = bind 'signedIn', action = function() A.forget(props); status(props) end } },
    f:row { f:static_text { title = 'The place', width = 120 }, f:popup_menu { value = bind 'placeFrom', items = {
      { title = 'City (with the sublocation)', value = 'city' }, { title = 'Sublocation only', value = 'sublocation' }, { title = 'Leave it to the file', value = 'none' } } } },
    f:row { f:checkbox { title = 'Keep a full-size copy in', value = bind 'keep', width = 180 },
      f:edit_field { value = bind 'keepIn', width_in_chars = 28, enabled = bind 'keep' },
      f:push_button { title = 'Choose…', enabled = bind 'keep', action = function()
        local got = LrDialogs.runOpenPanel { title = 'Where the full-size copies go', canChooseFiles = false, canChooseDirectories = true, canCreateDirectories = true, allowsMultipleSelection = false }
        if got and got[1] then props.keepIn = got[1] end
      end } },
    f:row { f:checkbox { title = 'Send it the way Watermark recommends', value = bind 'houseSettings' } },
    f:static_text { title = 'Recommended: JPEG at 100 in Display P3 (or a 16-bit TIFF in your own colour space), at full size, with all metadata. Never sharpened for screen, and nothing laid over the picture. Untick to choose the colour space yourself below.', width_in_chars = 60, height_in_lines = 3 },
    f:static_text { title = 'Each photograph goes in at full size, private until you publish it on Watermark. Re-publish an edited photograph and it becomes the new master of the same work.', width_in_chars = 60, height_in_lines = 3 },
  } }
end

local function placeOf(photo, how)
  if how == 'none' then return '' end
  local city = photo:getFormattedMetadata('city') or ''
  local sub = photo:getFormattedMetadata('location') or ''
  if how == 'sublocation' then return sub ~= '' and sub or city end
  if city ~= '' and sub ~= '' and sub ~= city then return sub .. ', ' .. city end
  return city ~= '' and city or sub
end

function P.processRenderedPhotos(ctx, exportContext)
  local s = exportContext.propertyTable
  if not A.key(s) then LrDialogs.message('Watermark', 'Sign in first: open the publish service’s settings and press Sign in.'); return end
  local session = exportContext.exportSession
  local n = session:countRenditions()
  local progress = exportContext:configureProgress { title = n == 1 and 'Publishing one photograph to Watermark' or ('Publishing ' .. n .. ' photographs to Watermark') }
  local fails, sent, kept = {}, 0, 0
  local waiting, names = {}, {} -- an export sends every file, then asks after them together
  -- The send's name at the house: the collection when publishing, else the maker's own file-name text, else the day.
  local label = nil
  if publishing then local ok, info = pcall(function() return exportContext.publishedCollectionInfo end); if ok and info and info.name then label = info.name end end
  if not label and s.LR_renamingTokensOn and s.LR_tokenCustomString and s.LR_tokenCustomString ~= '' then label = s.LR_tokenCustomString end
  if not label then label = 'From Lightroom, ' .. os.date('%d %B %Y') end
  local batch = A.begin(s, label)
  local publishing = exportContext.publishService ~= nil
  local keepIn = (s.keep and s.keepIn and s.keepIn ~= '') and s.keepIn or nil
  if keepIn then LrFileUtils.createAllDirectories(keepIn) end
  for i, rendition in exportContext:renditions { stopIfCanceled = true } do
    progress:setPortionComplete((i - 1) / n)
    local photo = rendition.photo
    local ok, path = rendition:waitForRender()
    if ok then
      local slug, err, outcome, id = A.send(s, path, { title = photo:getFormattedMetadata('title') or '', place = placeOf(photo, s.placeFrom), replaces = rendition.publishedPhotoId, import_id = batch }, not publishing)
      if id then waiting[#waiting + 1] = id; names[id] = photo:getFormattedMetadata('fileName') or '?'
      elseif slug then sent = sent + 1
        if publishing then rendition:recordPublishedPhotoId(slug); rendition:recordPublishedPhotoUrl(A.house(s) .. '/w/' .. slug) end
      else rendition:uploadFailed(err or 'Not sent'); fails[#fails + 1] = (photo:getFormattedMetadata('fileName') or '?') .. ': ' .. (err or '') end
      -- The copy is kept whether or not the house took it: the maker's file is never lost to a failed send.
      if keepIn then
        local dest = LrFileUtils.chooseUniqueFileName(LrPathUtils.child(keepIn, LrPathUtils.leafName(path)))
        if LrFileUtils.copy(path, dest) then kept = kept + 1 else fails[#fails + 1] = LrPathUtils.leafName(path) .. ': the copy was not written to ' .. keepIn end
      end
      LrFileUtils.delete(path)
    else rendition:uploadFailed(path); fails[#fails + 1] = path end
  end
  if #waiting > 0 then
    progress:setCaption('The house is reading them')
    A.settle(s, waiting, function(id, slug, err) if slug then sent = sent + 1 else fails[#fails + 1] = (names[id] or '?') .. ': ' .. (err or '') end end,
      function(done, total) progress:setPortionComplete(done / total) end)
  end
  local href = A.finish(s, batch)
  progress:done()
  if #fails > 0 then LrDialogs.message('Watermark', #fails .. ' not sent', table.concat(fails, '\n'))
  elseif not publishing then
    local said = sent .. (sent == 1 and ' photograph is' or ' photographs are') .. ' in your vault, private until you publish.' .. (keepIn and ('\n' .. kept .. ' full-size ' .. (kept == 1 and 'copy' or 'copies') .. ' in ' .. keepIn) or '')
    if href then if LrDialogs.confirm('Watermark', said, 'See them', 'Done') == 'ok' then LrHttp.openUrlInBrowser(A.house(s) .. href) end
    else LrDialogs.message('Watermark', said) end
  end
end

-- Removing from a collection never removes a work from your vault: the house keeps what it was given.
function P.deletePhotosFromPublishedCollection(s, ids, deletedCallback)
  for _, id in ipairs(ids) do deletedCallback(id) end
end
function P.metadataThatTriggersRepublish() return { default = false, title = true, caption = true, keywords = true, rating = true, location = true, city = true, stateProvince = true, country = true } end
function P.goToPublishedPhoto(s, info) if info.publishedPhoto then LrHttp.openUrlInBrowser(info.publishedPhoto:getRemoteUrl()) end end
function P.goToPublishedCollection(s) LrHttp.openUrlInBrowser(A.house(s) .. '/account/table') end

return P
