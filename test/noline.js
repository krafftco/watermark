// (11 Dec, Will: "the description of the image needs to come off, it doesn't work") Wander laid a line of the guide over a
// picture once a person had stayed with it. For a photograph that line described what was already in view, and it sat on
// the plate. Wander's script makes no such line any more, however long a person stays.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'), path = require('path');
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'stroll.js'), 'utf8');
assert(!/className\s*=\s*'st-line'/.test(js), 'Wander makes no line over the picture');
assert(!/createElement\('p'\)[^;]*;[^;]*st-line/.test(js), 'nor by another road');
console.log('no description over the picture: ok');
