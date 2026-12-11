'use strict';
const object = require('./object');
function render(root, ctx) { return object.render(root, ctx, { type: 'Task' }); }
module.exports = { render };
