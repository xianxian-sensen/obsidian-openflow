'use strict';
// 离线测试台用的 moment 极简替身：只实现插件实际用到的 token 与链式方法。
const WD = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const pad2 = (n) => String(n).padStart(2, '0');

function makeDate(input, fmt) {
  if (input === undefined || input === null) return new Date();
  if (input instanceof Date) return new Date(input.getTime());
  if (typeof input === 'number') return new Date(input);
  const s = String(input);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(s);
}

class MockMoment {
  constructor(input, fmt) {
    this._d = makeDate(input, fmt);
  }
  valueOf() { return this._d.getTime(); }
  toDate() { return new Date(this._d.getTime()); }
  clone() { return new MockMoment(this._d.getTime()); }
  hour() { return this._d.getHours(); }
  minute() { return this._d.getMinutes(); }
  date() { return this._d.getDate(); }
  day() { return this._d.getDay(); }
  month() { return this._d.getMonth(); }
  year() { return this._d.getFullYear(); }
  startOf(unit) {
    const d = this._d;
    if (unit === 'day') d.setHours(0, 0, 0, 0);
    else if (unit === 'week') { d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); }
    else if (unit === 'month') { d.setHours(0, 0, 0, 0); d.setDate(1); }
    else if (unit === 'year') { d.setHours(0, 0, 0, 0); d.setMonth(0, 1); }
    return this;
  }
  endOf(unit) {
    const d = this._d;
    if (unit === 'day') d.setHours(23, 59, 59, 999);
    else if (unit === 'week') { this.startOf('week'); d.setDate(d.getDate() + 6); d.setHours(23, 59, 59, 999); }
    else if (unit === 'month') { this.startOf('month'); d.setMonth(d.getMonth() + 1, 0); d.setHours(23, 59, 59, 999); }
    else if (unit === 'year') { this.startOf('year'); d.setFullYear(d.getFullYear() + 1, 0, 0); d.setHours(23, 59, 59, 999); }
    return this;
  }
  format(token) {
    const d = this._d;
    return String(token)
      .replace(/YYYY/g, String(d.getFullYear()))
      .replace(/MMMM/g, String(d.getMonth() + 1) + '月')
      .replace(/MM/g, pad2(d.getMonth() + 1))
      .replace(/(^|[^M])M(?![M])/g, (_, p) => p + (d.getMonth() + 1))
      .replace(/DD/g, pad2(d.getDate()))
      .replace(/(^|[^D])D(?![D])/g, (_, p) => p + d.getDate())
      .replace(/dddd/g, WD[d.getDay()])
      .replace(/dd/g, WD[d.getDay()])
      .replace(/HH/g, pad2(d.getHours()))
      .replace(/(^|[^H])H(?![H])/g, (_, p) => p + d.getHours())
      .replace(/mm/g, pad2(d.getMinutes()))
      .replace(/ss/g, pad2(d.getSeconds()));
  }
}

function moment(input, fmt) { return new MockMoment(input, fmt); }
moment.locale = () => 'zh-cn';

module.exports = moment;
