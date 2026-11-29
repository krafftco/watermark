package.path = os.getenv('LR_PLUGIN') .. '/?.lua;' .. package.path
dofile(os.getenv('LR_STUBS'))
local A = require 'WatermarkAPI'
local s = { house = os.getenv('LR_HOUSE') }
local m, err = A.login(s, 'Lightroom Classic', function(t) io.stderr:write(t .. '\n') end)
assert(m, err); print('signed in ' .. tostring(m.name))
local slug, e1, o1 = A.send(s, arg[1], { title = 'From Lightroom', place = 'Philadelphia' }); assert(slug, e1); print('first ' .. slug .. ' ' .. tostring(o1))
local s2, e2, o2 = A.send(s, arg[1], { replaces = slug }); print('again ' .. tostring(s2) .. ' ' .. tostring(o2))
local s3, e3, o3 = A.send(s, arg[2], { replaces = slug }); assert(s3, e3); print('edit ' .. s3 .. ' ' .. tostring(o3))
-- (1.2) An export sends without waiting, then asks after all of them together.
local batch, bhref = A.begin(s, 'JOE_TEST'); assert(batch and bhref, 'an import is opened')
local s4, e4, o4, id = A.send(s, arg[3], { title = 'Sent, asked after', import_id = batch }, true); assert(id and not s4, 'later gives an id: ' .. tostring(e4))
local got = {}
local all = A.settle(s, { id }, function(i, sl, er, oc) got[#got + 1] = { i = i, slug = sl, err = er, oc = oc } end)
assert(all and #got == 1 and got[1].i == id and got[1].slug, 'settled once with its work: ' .. tostring(got[1] and got[1].err))
print('later ' .. got[1].slug .. ' ' .. tostring(got[1].oc))
local fin = A.finish(s, batch); assert(fin == bhref, 'the import is closed and gives its page'); print('batch ' .. tostring(batch) .. ' ' .. fin)
