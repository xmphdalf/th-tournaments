// Loaded into the test server (node --import): "now" starts at TEST_NOW and keeps ticking, so the
// page shows the mock's evening (Mon 28 Dec 2026, 7:05 pm IST) whenever the tests run.
const start = process.env.TEST_NOW ? Date.parse(process.env.TEST_NOW) : NaN;
if (!Number.isNaN(start)) {
  const Real = Date;
  const shift = start - Real.now();
  // Next copies only what Date itself holds, so parse and UTC are given to it, not inherited.
  globalThis.Date = class Date extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(Real.now() + shift);
    }
    static parse = Real.parse;
    static UTC = Real.UTC;
    static now() {
      return Real.now() + shift;
    }
  };
}
