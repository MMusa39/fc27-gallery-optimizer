// Wraps a method of one of the Web App's classes without breaking EA's this.superclass().
// EA's superclass() finds the parent method by looking for the calling function on the prototype chain,
// so simply replacing C.prototype[name] makes it fail (the transfer list went blank). Instead the original
// is moved onto a new prototype inserted just above C.prototype, where superclass() still finds it.
(function () {
  if (window.__gxWrap) return;
  window.__gxWrap = function (C, name, make) {
    const proto = C && C.prototype;
    if (!proto) return false;
    const orig = proto[name];
    if (typeof orig !== "function") return false;
    const own = Object.prototype.hasOwnProperty.call(proto, name);
    if (own) {
      const mid = Object.create(Object.getPrototypeOf(proto));
      Object.defineProperty(mid, name, { value: orig, writable: true, configurable: true });
      Object.defineProperty(mid, "constructor", { value: C, writable: true, configurable: true });
      Object.setPrototypeOf(proto, mid);
    }
    Object.defineProperty(proto, name, { value: make(orig), writable: true, configurable: true });
    return true;
  };
})();
