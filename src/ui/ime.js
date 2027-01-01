'use strict';
/*
 * 中文/日文输入法组合态判断。
 * 选字时浏览器会发出 Enter，但 keyCode 可能是 229、key 可能是 Process；
 * 必须同时看 isComposing 和 229，不能只看其中一个。
 */
function isImeEvent(e) {
  return !!e && (e.isComposing === true || e.keyCode === 229 || e.which === 229 || e.key === 'Process');
}
function isImeEnter(e) {
  return !!e && e.key === 'Enter' && isImeEvent(e);
}
module.exports = { isImeEvent, isImeEnter };
