'use strict';
const object = require('./object');
function render(root, ctx) { return object.render(root, ctx, { type: 'Info' }); }
module.exports = { render };
