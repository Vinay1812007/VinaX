/* App Settings › Features — feature switches.
 * Stored shapes and who reads them: README.md (Owner console) → "Features". */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, st = VX.st;
  var obj = VX.obj;

  /* ---------------------------------------------------------- feature switches */

  /** Switches the app actually reads (features/flags). Add one here only with the app code that reads it. */
  var FLAGS = [
    { key: 'listenTogether', title: 'Listen Together', desc: 'Friends listen to the same song at the same time.' },
    { key: 'publicRooms', title: 'Public rooms', desc: 'A host can list their room for everyone. Off: every room needs its code, and the list is empty.' },
    { key: 'roomPhotos', title: 'Photos in rooms', desc: 'People can send photos in a room’s chat. Off: nobody can send one.' },
    { key: 'flow', title: 'Flow', desc: 'Music videos to swipe through, and the Videos page.' },
    { key: 'puzzle', title: 'Daily Puzzle', desc: 'Guess the song of the day.' },
    { key: 'karaoke', title: 'Karaoke', desc: 'Sing along with the lyrics on a full screen.' },
    { key: 'disco', title: 'Disco lights', desc: 'The full-screen light show.' }
  ];
  /** Who has a feature: everyone, a share of devices first, or nobody. */
  var SHARES = [{ value: '100', label: 'On for everyone' }, { value: '50', label: 'On for 50%' }, { value: '25', label: 'On for 25%' }, { value: '10', label: 'On for 10%' }, { value: '5', label: 'On for 5%' }, { value: '0', label: 'Off' }];
  function share(v) { return v === false ? 0 : typeof v === 'number' && v >= 1 && v <= 99 ? Math.round(v) : 100; }
  function shareText(n) { return n === 0 ? 'off' : n === 100 ? 'on for everyone' : 'on for ' + n + '%'; }

  var flagsSection = {
    key: 'flags', title: 'Feature Switches',
    desc: 'Turn parts of the app on or off, or give a new one to a few devices first and raise the share as it proves itself.',
    fromValue: function (v) { var o = obj(v); var m = { other: {} }; Object.keys(o).forEach(function (k) { m.other[k] = o[k]; }); FLAGS.forEach(function (f) { m[f.key] = share(o[f.key]); delete m.other[f.key]; }); return m; },
    toValue: function (m) {
      var o = st.clone(m.other);
      FLAGS.forEach(function (f) { if (m[f.key] === 0) o[f.key] = false; else if (m[f.key] < 100) o[f.key] = m[f.key]; });
      return Object.keys(o).length ? o : null;
    },
    describe: function (v) {
      var o = obj(v);
      var said = FLAGS.filter(function (f) { return share(o[f.key]) < 100; }).map(function (f) { return f.title + ' ' + shareText(share(o[f.key])); });
      return said.length ? said.join(', ') : 'Every feature on for everyone';
    },
    render: function (m, set) {
      return h('div', FLAGS.map(function (f) {
        var options = SHARES.some(function (s) { return Number(s.value) === m[f.key]; }) ? SHARES : SHARES.concat([{ value: String(m[f.key]), label: 'On for ' + m[f.key] + '%' }]);
        var sel = ui.select(options, String(m[f.key]));
        sel.addEventListener('change', function () { m[f.key] = Number(sel.value); set(m); });
        return ui.field(f.title, sel, f.desc);
      }), h('p.muted.small', 'A share picks devices, and a device keeps its place: raising the share only adds more. App versions before this page had shares show a shared feature to everyone.'));
    },
    preview: function (m) {
      var off = FLAGS.filter(function (f) { return m[f.key] === 0; });
      return ui.phone([
        h('div.pv-title', 'In the app'),
        h('ul.pv-menu', FLAGS.filter(function (f) { return m[f.key] > 0; }).map(function (f) { return h('li.on', f.title + (m[f.key] < 100 ? ' · ' + m[f.key] + '%' : '')); })),
        off.length ? h('p.pv-muted', 'Hidden: ' + off.map(function (f) { return f.title; }).join(', ')) : null
      ], { small: true, label: 'Preview of the app’s features' });
    }
  };

  VX.settingsPage({
    id: 'app-settings/features', title: 'Features', icon: 'spark', order: 2,
    desc: 'Switch parts of the app on or off, or give them to a share of people first.',
    sections: [flagsSection]
  });
})();
