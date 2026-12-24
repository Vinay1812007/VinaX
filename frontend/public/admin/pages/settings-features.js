/* App Settings › Features — feature switches.
 * Stored shapes and who reads them: README.md (Owner console) → "Features". */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, fmt = VX.fmt, st = VX.st;
  var arr = VX.arr, obj = VX.obj;

  /* ---------------------------------------------------------- feature switches */

  /** Flags the app actually reads (useAppConfig flagOn). Add one here only with the app code that reads it. */
  var FLAGS = [
    { key: 'listenTogether', title: 'Listen Together', desc: 'Lets friends listen to the same song at the same time. Off hides it in the app.' }
  ];
  var flagsSection = {
    key: 'flags', title: 'Feature Switches',
    desc: 'Turn parts of the app on or off for everyone. Changes reach people within 1 minute.',
    fromValue: function (v) { var o = obj(v); var m = { other: {} }; Object.keys(o).forEach(function (k) { m.other[k] = o[k]; }); FLAGS.forEach(function (f) { m[f.key] = o[f.key] !== false; delete m.other[f.key]; }); return m; },
    toValue: function (m) {
      var o = st.clone(m.other);
      FLAGS.forEach(function (f) { if (!m[f.key]) o[f.key] = false; });
      return Object.keys(o).length ? o : null;
    },
    describe: function (v) {
      var o = obj(v);
      var off = FLAGS.filter(function (f) { return o[f.key] === false; }).map(function (f) { return f.title; });
      return off.length ? 'Off: ' + off.join(', ') : 'Every feature on';
    },
    render: function (m, set) {
      return h('div', FLAGS.map(function (f) { return st.toggle(m, f.key, set, f.title, f.desc); }));
    },
    preview: function (m) {
      return ui.phone([
        h('div.pv-title', 'More'),
        h('ul.pv-menu', h('li', 'Library'), h('li', 'Radio'), FLAGS.filter(function (f) { return m[f.key]; }).map(function (f) { return h('li.on', f.title); }), h('li', 'Settings')),
        FLAGS.some(function (f) { return !m[f.key]; }) ? h('p.pv-muted', 'Hidden: ' + FLAGS.filter(function (f) { return !m[f.key]; }).map(function (f) { return f.title; }).join(', ')) : null
      ], { small: true, label: 'Preview of the app’s menu' });
    }
  };

  VX.settingsPage({
    id: 'app-settings/features', title: 'Features', icon: 'spark', order: 2,
    desc: 'Switch parts of the app on or off for everyone.',
    sections: [flagsSection]
  });
})();
